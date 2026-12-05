import { getCartCount } from "@/db/queries/cart";
import { readCartTokenHash } from "@/lib/client-cookies";

import { CartBadgeView, CartLabelView } from "./cart-count";

/** Pastille du nombre de paires. Lit le cookie : à placer sous <Suspense>. */
export async function CartBadge({ desktop = false }: { desktop?: boolean }) {
  return <CartBadgeView count={await getCartCount(await readCartTokenHash())} desktop={desktop} />;
}

/** Libellé accessible du lien panier. Même contrainte : sous <Suspense>. */
export async function CartLabel() {
  return <CartLabelView count={await getCartCount(await readCartTokenHash())} />;
}
