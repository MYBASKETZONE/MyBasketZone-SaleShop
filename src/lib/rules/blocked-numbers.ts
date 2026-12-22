import { parseBeninPhone } from "./phone";

export const MAX_BLOCK_REASON = 200;

export type BlockCheck = { ok: true; e164: string; reason: string } | { ok: false; message: string };

/** Numéro béninois valide et motif obligatoire (blocage comme déblocage). */
export function validateBlock(phone: string, reason: string): BlockCheck {
  const parsed = parseBeninPhone(phone);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const r = validateReason(reason);
  return r.ok ? { ok: true, e164: parsed.e164, reason: r.reason } : r;
}

export function validateReason(reason: string): { ok: true; reason: string } | { ok: false; message: string } {
  const clean = reason.replace(/\s+/g, " ").trim();
  if (clean === "") return { ok: false, message: "Le motif est obligatoire." };
  if (clean.length > MAX_BLOCK_REASON) return { ok: false, message: `Le motif fait ${MAX_BLOCK_REASON} caractères au plus.` };
  return { ok: true, reason: clean };
}
