"use client";

import { useState, useTransition } from "react";

import { addQuotaToCartAction, addToCartAction, removeLinesAction } from "../cart-actions";
import { IconTrash } from "../_components/icons";
import { QuantityPicker } from "../_components/quantity-picker";

/** Retire toutes les paires d'une ligne du panier. */
export function RemoveButton({ itemIds, label, withText = false, text = "Retirer" }: { itemIds: string[]; label: string; withText?: boolean; text?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={withText ? "btn btn-light" : undefined}
      aria-label={withText ? undefined : label}
      disabled={pending}
      onClick={() => start(async () => void (await removeLinesAction(itemIds)))}
      style={
        withText
          ? { minHeight: 52, flex: 1 }
          : { width: 44, height: 44, borderRadius: "50%", border: 0, background: "var(--bg)", display: "grid", placeItems: "center", cursor: "pointer", flex: "none", opacity: pending ? 0.5 : 1 }
      }
    >
      {withText ? text : <IconTrash size={18} />}
    </button>
  );
}

/**
 * Quantité d'une ligne du panier. « + » ajoute une paire de la même pointure (le serveur revérifie le maximum de
 * 3 paires et le disponible), « − » retire la dernière. La corbeille retire toute la ligne.
 */
export function CartQuantity({ itemIds, sourceId, preorder, max, label }: { itemIds: string[]; sourceId: string; preorder: boolean; max: number; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const quantity = itemIds.length;
  function change(next: number) {
    setError(null);
    start(async () => {
      if (next < quantity) await removeLinesAction(itemIds.slice(next));
      else {
        const r = await (preorder ? addQuotaToCartAction(sourceId, next - quantity) : addToCartAction(sourceId, next - quantity));
        if (!r.ok) setError(r.message);
      }
    });
  }
  return (
    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, marginLeft: "auto" }}>
      <QuantityPicker value={quantity} max={max} label={label} busy={pending} onChange={change} />
      {error && <span role="alert" style={{ color: "var(--error)", font: "600 13px var(--font-body)", textAlign: "right" }}>{error}</span>}
    </span>
  );
}
