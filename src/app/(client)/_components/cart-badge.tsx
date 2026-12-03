import { getCartCount } from "@/db/queries/cart";
import { readCartTokenHash } from "@/lib/client-cookies";

/** Pastille du nombre de paires. Lit le cookie : à placer sous <Suspense>. */
export async function CartBadge({ desktop = false }: { desktop?: boolean }) {
  const count = await getCartCount(await readCartTokenHash());
  if (count === 0) return null;
  return (
    <span className={`cart-badge${desktop ? " cart-badge-d" : ""}`} aria-hidden="true">
      {count}
    </span>
  );
}

/** Libellé accessible du lien panier. */
export async function cartLabel(): Promise<string> {
  const count = await getCartCount(await readCartTokenHash());
  return count === 0 ? "Panier" : `Panier, ${count} ${count > 1 ? "paires" : "paire"}`;
}
