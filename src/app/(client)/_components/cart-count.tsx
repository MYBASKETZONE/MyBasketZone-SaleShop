"use client";

import { createContext, type ReactNode, useContext, useOptimistic } from "react";

const Ctx = createContext<{ delta: number; bump: (pairs: number) => void }>({ delta: 0, bump: () => {} });

/**
 * Nombre de paires de l'en-tête, en avance sur le serveur : un ajout ou un retrait s'y voit tout de suite.
 * `bump` s'appelle dans la transition de l'action ; à la fin de celle-ci, l'écart s'efface et le compte réel le remplace.
 */
export function CartCountProvider({ children }: { children: ReactNode }) {
  const [delta, bump] = useOptimistic(0, (current: number, pairs: number) => current + pairs);
  return <Ctx.Provider value={{ delta, bump }}>{children}</Ctx.Provider>;
}

export const useCartBump = () => useContext(Ctx).bump;

export function CartBadgeView({ count, desktop }: { count: number; desktop: boolean }) {
  const shown = Math.max(0, count + useContext(Ctx).delta);
  if (shown === 0) return null;
  return (
    <span className={`cart-badge${desktop ? " cart-badge-d" : ""}`} aria-hidden="true">
      {shown}
    </span>
  );
}

/** Libellé accessible du lien panier. */
export function CartLabelView({ count }: { count: number }) {
  const shown = Math.max(0, count + useContext(Ctx).delta);
  return <>{shown === 0 ? "Panier" : `Panier, ${shown} ${shown > 1 ? "paires" : "paire"}`}</>;
}
