"use client";

import { IconTrash } from "../_components/icons";

/** Retire une ligne du panier (ou son excédent). L'affichage réagit tout de suite : voir cart-view. */
export function RemoveButton({ label, onClick, withText = false, text = "Retirer" }: { label: string; onClick: () => void; withText?: boolean; text?: string }) {
  return (
    <button
      type="button"
      className={withText ? "btn btn-light" : undefined}
      aria-label={withText ? undefined : label}
      onClick={onClick}
      style={
        withText
          ? { minHeight: 52, flex: 1 }
          : { width: 44, height: 44, borderRadius: "50%", border: 0, background: "var(--bg)", display: "grid", placeItems: "center", cursor: "pointer", flex: "none" }
      }
    >
      {withText ? text : <IconTrash size={18} />}
    </button>
  );
}
