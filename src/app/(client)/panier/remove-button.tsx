"use client";

import { useTransition } from "react";

import { removeFromCartAction } from "../cart-actions";
import { IconTrash } from "../_components/icons";

export function RemoveButton({ itemId, label, withText = false }: { itemId: string; label: string; withText?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={withText ? "btn btn-light" : undefined}
      aria-label={withText ? undefined : label}
      disabled={pending}
      onClick={() => start(async () => void (await removeFromCartAction(itemId)))}
      style={
        withText
          ? { minHeight: 52, flex: 1 }
          : { width: 44, height: 44, borderRadius: "50%", border: 0, background: "var(--bg)", display: "grid", placeItems: "center", cursor: "pointer", flex: "none", opacity: pending ? 0.5 : 1 }
      }
    >
      {withText ? "Retirer" : <IconTrash size={18} />}
    </button>
  );
}
