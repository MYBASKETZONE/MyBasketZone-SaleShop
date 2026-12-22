/** Saisies hors plateforme, contre la base Neon de .env.local, dans des transactions ANNULÉES : rien n'est écrit. */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { listJournal, listSellableProducts, recordCorrectionInTx, recordOffplatformSaleInTx, voidOffplatformSaleInTx } from "@/db/queries/offplatform";
import { reserveOrderInTx } from "@/db/queries/reservations";
import { brands, categories, costLines, ledgerEntries, offplatformSaleFees, offplatformSaleVoids, productSizes, products } from "@/db/schema";

class Rollback extends Error {}
async function inRollback(fn: (tx: TxClient, actorId: string) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      const [u] = (await tx.execute<{ id: string }>(sql`SELECT id FROM "user" LIMIT 1`)).rows;
      await fn(tx, u.id);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

async function seedProduct(tx: TxClient, stock = 2) {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `M ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `C ${tag}` }).returning({ id: categories.id });
  const [p] = await tx.insert(products).values({ slug: `p-${tag}`, name: `Hors ${tag}`, brandId: brand.id, categoryId: category.id, salePriceFcfa: 65_000, purchasePriceFcfa: 40_000, isHidden: false }).returning({ id: products.id });
  await tx.insert(costLines).values({ productId: p.id, label: "Transport", amountFcfa: 2_500 });
  const [size] = await tx.insert(productSizes).values({ productId: p.id, sizeX10: 410, stock }).returning({ id: productSizes.id });
  return { productId: p.id, sizeId: size.id };
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const sale = (sizeId: string, over: Partial<Parameters<typeof recordOffplatformSaleInTx>[2]> = {}) => ({
  channel: "whatsapp" as const,
  productSizeId: sizeId,
  pricePaidFcfa: 65_000,
  phoneE164: phone(),
  fees: [],
  ...over,
});

describe("vente hors plateforme", () => {
  it("retire une paire du stock et inscrit CA et bénéfice (revient = achat + frais du produit)", async () => {
    await inRollback(async (tx, actorId) => {
      const { productId, sizeId } = await seedProduct(tx, 2);
      const r = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      expect(r).toMatchObject({ ok: true, revenueFcfa: 65_000, profitFcfa: 22_500, availableAfter: 1 });
      const [s] = await tx.select({ sold: productSizes.sold }).from(productSizes).where(eq(productSizes.id, sizeId));
      expect(s.sold).toBe(1);
      const [p] = await tx.select({ n: products.soldCount }).from(products).where(eq(products.id, productId));
      expect(p.n).toBe(1);
      const [entry] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.offplatformSaleId, (r as { id: string }).id));
      expect(entry).toMatchObject({ kind: "offplatform_sale", revenueDeltaFcfa: 65_000, profitDeltaFcfa: 22_500, actorId });
    });
  });

  it("les frais de la boutique ne réduisent que le bénéfice", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx);
      const r = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { fees: [{ label: "Livraison offerte", amountFcfa: 1_500 }, { label: "Emballage", amountFcfa: 500 }] }));
      expect(r).toMatchObject({ ok: true, revenueFcfa: 65_000, profitFcfa: 20_500 });
      const fees = await tx.select().from(offplatformSaleFees).where(eq(offplatformSaleFees.saleId, (r as { id: string }).id));
      expect(fees.map((f) => f.amountFcfa).sort((a, b) => a - b)).toEqual([500, 1_500]);
    });
  });

  it("refuse quand il n'y a plus de paire, et compte les réservations valides", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 1);
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(sizeId))).toMatchObject({ ok: true, availableAfter: 0 });
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(sizeId))).toEqual({ ok: false, reason: "out_of_stock" });
    });
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 1);
      const device = randomUUID();
      // Une commande réserve la seule paire : la saisie ne doit pas la prendre.
      const reserved = await reserveOrderInTx(tx, { phoneE164: phone(), firstName: "Afi", lastName: "K", deviceId: device, productSizeIds: [sizeId] });
      expect(reserved.ok).toBe(true);
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(sizeId))).toEqual({ ok: false, reason: "out_of_stock" });
    });
  });

  it("pointure inconnue", async () => {
    await inRollback(async (tx, actorId) => {
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(randomUUID()))).toEqual({ ok: false, reason: "unknown_size" });
    });
  });

  it("doublon probable : même numéro, même produit, même jour ; forcé, il passe", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 3);
      const number = phone();
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { phoneE164: number }))).toMatchObject({ ok: true });
      const dup = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { phoneE164: number }));
      expect(dup).toMatchObject({ ok: false, reason: "duplicate" });
      // Un autre numéro n'est pas un doublon.
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(sizeId))).toMatchObject({ ok: true });
      expect(await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { phoneE164: number, force: true }))).toMatchObject({ ok: true, availableAfter: 0 });
    });
  });

  it("signale le passage sous le seuil de stock bas", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 3);
      const r = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      expect(r).toMatchObject({ ok: true, availableAfter: 2 });
      const last = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      expect(last).toMatchObject({ ok: true, availableAfter: 1 });
    });
  });
});

describe("correction financière", () => {
  it("sans effet sur le stock ; bénéfice seulement laisse le CA intact ; le motif est obligatoire en base", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 2);
      const a = await recordCorrectionInTx(tx, actorId, { sign: "minus", scope: "profit", amountFcfa: 12_000, note: "Transport du lot 12 oublié" });
      expect(a).toMatchObject({ revenueFcfa: 0, profitFcfa: -12_000 });
      const b = await recordCorrectionInTx(tx, actorId, { sign: "minus", scope: "both", amountFcfa: 60_000, note: "Paiement en double, remboursé" });
      expect(b).toMatchObject({ revenueFcfa: -60_000, profitFcfa: -60_000 });
      const [s] = await tx.select({ sold: productSizes.sold }).from(productSizes).where(eq(productSizes.id, sizeId));
      expect(s.sold).toBe(0);
      await expect(tx.insert(ledgerEntries).values({ kind: "correction", revenueDeltaFcfa: 1, profitDeltaFcfa: 1, actorId, note: "  " })).rejects.toThrow();
    });
  });
});

describe("journal et produits vendables", () => {
  it("le journal garde l'auteur, mentionne les frais et compte ventes et corrections", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx);
      const before = await listJournal(tx, 500);
      const number = phone();
      await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { phoneE164: number, channel: "instagram", fees: [{ label: "Emballage", amountFcfa: 500 }] }));
      await recordCorrectionInTx(tx, actorId, { sign: "plus", scope: "both", amountFcfa: 3_000, note: "Régularisation" });
      const after = await listJournal(tx, 500);
      expect(after.sales).toBe(before.sales + 1);
      expect(after.corrections).toBe(before.corrections + 1);
      const [correction, venteRow] = after.rows;
      expect(correction).toMatchObject({ kind: "correction", detail: "Régularisation", amountFcfa: 3_000, scope: "both" });
      expect(venteRow).toMatchObject({ kind: "sale", channel: "instagram", phoneE164: number, feesFcfa: 500, amountFcfa: 65_000 });
      expect(venteRow.detail).toMatch(/ · EU 41$/);
    });
  });

  it("les produits vendables donnent le disponible en direct et le revient", async () => {
    await inRollback(async (tx, actorId) => {
      const { productId, sizeId } = await seedProduct(tx, 2);
      await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      const mine = (await listSellableProducts(tx)).find((p) => p.id === productId);
      expect(mine).toMatchObject({ salePriceFcfa: 65_000, unitCostFcfa: 42_500 });
      expect(mine?.sizes).toEqual([{ id: sizeId, sizeX10: 410, available: 1 }]);
    });
  });
});

describe("annulation d'une vente hors plateforme", () => {
  it("remet la paire en stock, ajoute l'écriture inverse exacte et garde la vente", async () => {
    await inRollback(async (tx, actorId) => {
      const { productId, sizeId } = await seedProduct(tx, 1);
      const sold = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { fees: [{ label: "Emballage", amountFcfa: 500 }] }));
      if (!sold.ok) throw new Error("vente attendue");
      const v = await voidOffplatformSaleInTx(tx, actorId, { saleId: sold.id, note: "Mauvaise pointure saisie" });
      expect(v).toMatchObject({ ok: true, revenueFcfa: -65_000, profitFcfa: -22_000, availableAfter: 1 });

      const [s] = await tx.select({ sold: productSizes.sold }).from(productSizes).where(eq(productSizes.id, sizeId));
      expect(s.sold).toBe(0);
      const [p] = await tx.select({ n: products.soldCount }).from(products).where(eq(products.id, productId));
      expect(p.n).toBe(0);

      const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.offplatformSaleId, sold.id));
      expect(entries.map((e) => e.kind).sort()).toEqual(["offplatform_sale", "offplatform_void"]);
      expect(entries.reduce((n, e) => n + e.revenueDeltaFcfa, 0)).toBe(0);
      expect(entries.reduce((n, e) => n + e.profitDeltaFcfa, 0)).toBe(0);
      expect(entries.find((e) => e.kind === "offplatform_void")).toMatchObject({ note: "Mauvaise pointure saisie", actorId });

      const voids = await tx.select().from(offplatformSaleVoids).where(eq(offplatformSaleVoids.saleId, sold.id));
      expect(voids).toHaveLength(1);
      // La paire peut être revendue (dernier exemplaire de nouveau disponible).
      const again = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      expect(again.ok).toBe(true);
    });
  });

  it("refuse une seconde annulation et une vente inconnue", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 2);
      const sold = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      if (!sold.ok) throw new Error("vente attendue");
      await voidOffplatformSaleInTx(tx, actorId, { saleId: sold.id, note: "Erreur" });
      expect(await voidOffplatformSaleInTx(tx, actorId, { saleId: sold.id, note: "Encore" })).toEqual({ ok: false, reason: "already_voided" });
      expect(await voidOffplatformSaleInTx(tx, actorId, { saleId: randomUUID(), note: "Erreur" })).toEqual({ ok: false, reason: "not_found" });
      const [s] = await tx.select({ sold: productSizes.sold }).from(productSizes).where(eq(productSizes.id, sizeId));
      expect(s.sold).toBe(0);
    });
  });

  it("le journal marque la vente annulée, ajoute la ligne d'annulation et n'alerte plus en doublon", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 3);
      const number = phone();
      const sold = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { phoneE164: number }));
      if (!sold.ok) throw new Error("vente attendue");
      const before = await listJournal(tx, 500);
      await voidOffplatformSaleInTx(tx, actorId, { saleId: sold.id, note: "Mauvais client" });
      const after = await listJournal(tx, 500);
      expect(after.corrections).toBe(before.corrections + 1);
      const [voidRow, saleRow] = after.rows;
      expect(voidRow).toMatchObject({ kind: "void", saleId: sold.id, note: "Mauvais client", amountFcfa: -65_000 });
      expect(saleRow).toMatchObject({ kind: "sale", id: expect.any(String), voided: true, amountFcfa: 65_000 });
      // Ressaisie correcte le même jour : pas de faux doublon.
      const retry = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId, { phoneE164: number }));
      expect(retry.ok).toBe(true);
    });
  });

  it("la ligne d'annulation est en ajout seul et exige un motif", async () => {
    await inRollback(async (tx, actorId) => {
      const { sizeId } = await seedProduct(tx, 2);
      const sold = await recordOffplatformSaleInTx(tx, actorId, sale(sizeId));
      if (!sold.ok) throw new Error("vente attendue");
      await expect(tx.insert(offplatformSaleVoids).values({ saleId: sold.id, note: "  ", voidedBy: actorId })).rejects.toThrow();
    });
  });
});
