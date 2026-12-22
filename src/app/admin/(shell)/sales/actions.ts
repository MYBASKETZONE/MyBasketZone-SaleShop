"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { withTransaction } from "@/db/client";
import { recordCorrectionInTx, recordOffplatformSaleInTx, voidOffplatformSaleInTx } from "@/db/queries/offplatform";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { type FeeInput, MAX_FEE_LINES, validateCorrection, validateSale, validateVoidNote } from "@/lib/rules/offplatform";
import { can } from "@/lib/rules/permissions";
import { notifyLowStock } from "@/lib/push";
import { requireStaff } from "@/lib/staff-session";

export type SaleActionResult =
  | { ok: true; revenueFcfa: number; profitFcfa: number; availableAfter: number }
  | { ok: false; message: string; duplicate?: { at: string; by: string } };
export type CorrectionActionResult = { ok: true } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BAD_INPUT = "Données invalides. Rechargez la page et réessayez.";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);

function readFees(v: unknown): FeeInput[] | null {
  if (!Array.isArray(v) || v.length > MAX_FEE_LINES + 1) return null;
  const fees: FeeInput[] = [];
  for (const f of v) {
    if (!isObject(f)) return null;
    const label = text(f.label, 120);
    const amountText = text(f.amountText, 20);
    if (label === null || amountText === null) return null;
    fees.push({ label, amountText });
  }
  return fees;
}

/** Vente conclue hors plateforme (droit revérifié ici : l'écran masque, il ne protège pas). */
export async function recordSaleAction(input: unknown): Promise<SaleActionResult> {
  const session = await requireStaff();
  if (!can(session.role, "sales.offplatform.create")) return { ok: false, message: "Vous n’avez pas le droit de saisir une vente." };
  if (!isObject(input)) return { ok: false, message: BAD_INPUT };
  const fees = readFees(input.fees);
  const priceText = text(input.priceText, 20);
  const phone = text(input.phone, 40);
  if (!fees || priceText === null || phone === null || typeof input.force !== "boolean") return { ok: false, message: BAD_INPUT };
  const checked = validateSale({ channel: input.channel, productSizeId: input.productSizeId, priceText, phone, fees });
  if (!checked.ok) return { ok: false, message: Object.values(checked.errors)[0] ?? BAD_INPUT };

  const result = await withTransaction((tx) => recordOffplatformSaleInTx(tx, session.user.id, { ...checked.values, force: input.force === true }));
  if (!result.ok) {
    if (result.reason === "duplicate") {
      return { ok: false, message: "Doublon probable : même numéro, même produit, aujourd’hui.", duplicate: { at: result.at, by: result.by } };
    }
    return { ok: false, message: result.reason === "out_of_stock" ? "Cette pointure n’est plus disponible (vendue ou réservée entre-temps)." : "Pointure introuvable. Rechargez la page." };
  }
  invalidateCatalog(); // la paire vendue change la disponibilité du catalogue (règle 9)
  after(() => notifyLowStock(result.stockAlerts));
  revalidatePath("/admin/sales");
  revalidatePath("/admin/stock");
  return { ok: true, revenueFcfa: result.revenueFcfa, profitFcfa: result.profitFcfa, availableAfter: result.availableAfter };
}

/** Correction financière : réservée à la Comptabilité et à l'Administrateur, motif obligatoire, aucun effet sur le stock. */
export async function recordCorrectionAction(input: unknown): Promise<CorrectionActionResult> {
  const session = await requireStaff();
  if (!can(session.role, "ledger.correction.create")) return { ok: false, message: "Vous n’avez pas le droit de saisir une correction." };
  if (!isObject(input)) return { ok: false, message: BAD_INPUT };
  const amountText = text(input.amountText, 20);
  const note = text(input.note, 1000);
  if (amountText === null || note === null) return { ok: false, message: BAD_INPUT };
  const checked = validateCorrection({ sign: input.sign, scope: input.scope, amountText, note });
  if (!checked.ok) return { ok: false, message: Object.values(checked.errors)[0] ?? BAD_INPUT };
  await withTransaction((tx) => recordCorrectionInTx(tx, session.user.id, checked.values));
  revalidatePath("/admin/sales");
  return { ok: true };
}

export type VoidActionResult = { ok: true; revenueFcfa: number; availableAfter: number } | { ok: false; message: string };

/**
 * Annulation d'une vente hors plateforme : Administrateur et Comptabilité seulement, motif obligatoire.
 * Rien n'est supprimé : la paire retourne en stock et une écriture inverse est ajoutée au journal.
 */
export async function voidSaleAction(input: unknown): Promise<VoidActionResult> {
  const session = await requireStaff();
  if (!can(session.role, "sales.offplatform.void")) return { ok: false, message: "Vous n’avez pas le droit d’annuler une vente." };
  if (!isObject(input)) return { ok: false, message: BAD_INPUT };
  const saleId = text(input.saleId, 36);
  const note = text(input.note, 1000);
  if (saleId === null || !UUID.test(saleId) || note === null) return { ok: false, message: BAD_INPUT };
  const checked = validateVoidNote(note);
  if (!checked.ok) return { ok: false, message: checked.message };
  const result = await withTransaction((tx) => voidOffplatformSaleInTx(tx, session.user.id, { saleId, note: checked.note }));
  if (!result.ok) {
    return { ok: false, message: result.reason === "already_voided" ? "Cette vente est déjà annulée." : "Vente introuvable. Rechargez la page." };
  }
  invalidateCatalog(); // la paire revient au catalogue (règle 9)
  revalidatePath("/admin/sales");
  revalidatePath("/admin/stock");
  return { ok: true, revenueFcfa: result.revenueFcfa, availableAfter: result.availableAfter };
}
