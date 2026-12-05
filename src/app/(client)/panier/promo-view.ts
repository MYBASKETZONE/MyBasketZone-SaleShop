import type { CartLine } from "@/db/queries/cart";
import { toPromoLines } from "@/db/queries/cart";
import { formatFcfa } from "@/lib/rules/money";
import { evaluatePromo, PROMO_MESSAGES, type PromoCode } from "@/lib/rules/promo";
import { formatSize } from "@/lib/rules/sizes";

import type { PromoView } from "./promo-box";

export type AppliedPromo = { view: PromoView | null; itemId: string | null; discountFcfa: number; label: string | undefined };

/** Ce que le panier et la page de commande affichent pour le code enregistré, sur ces lignes. */
export function promoForLines(cartPromo: { promo: PromoCode; wantedItemId: string | null } | null, lines: readonly CartLine[], now: Date): AppliedPromo {
  if (!cartPromo) return { view: null, itemId: null, discountFcfa: 0, label: undefined };
  const { promo, wantedItemId } = cartPromo;
  const e = evaluatePromo(promo, toPromoLines(lines), now, wantedItemId);
  const valueLabel = promo.type === "percent" ? `−${promo.value} %` : `−${formatFcfa(promo.value)}`;
  const view: PromoView = {
    code: promo.code,
    valueLabel,
    problem: e.ok ? null : PROMO_MESSAGES[e.reason],
    choices: e.ok
      ? e.choices.map((c) => {
          const line = lines.find((l) => l.itemId === c.key)!;
          return { itemId: c.key, label: `${line.name} · ${formatSize(line.sizeX10)}`, discountLabel: `−${formatFcfa(c.discountFcfa)}`, selected: c.key === e.targetKey };
        })
      : [],
  };
  return { view, itemId: e.ok ? e.targetKey : null, discountFcfa: e.ok ? e.discountFcfa : 0, label: e.ok ? `Remise ${promo.code}` : undefined };
}
