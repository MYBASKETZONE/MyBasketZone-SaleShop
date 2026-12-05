"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";

import { addQuotaToCartAction } from "../../cart-actions";
import { useCartBump } from "../../_components/cart-count";
import { IconBag, IconCheck } from "../../_components/icons";
import { QuantityPicker } from "../../_components/quantity-picker";

import { MAX_PAIRS_PER_ORDER } from "@/lib/rules/cart";
import { formatSize } from "@/lib/rules/sizes";

type Size = { quotaId: string; sizeX10: number; remaining: number };

/** « Plus que N » quand il reste 1 ou 2 paires à réserver (même seuil visuel que le stock bas). */
const LOW = 2;

/** Choix de la pointure d'un modèle de campagne et ajout au panier. Une pointure complète n'est pas sélectionnable. */
export function PreorderBuy({ sizes, productName, open }: { sizes: Size[]; productName: string; open: boolean }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [pending, startTransition] = useTransition();
  const [saved, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // Confirmation affichée dès le clic ; si le serveur refuse, elle est remplacée par la raison du refus.
  const [message, announce] = useOptimistic(saved);
  const bump = useCartBump();
  const selected = sizes.find((s) => s.quotaId === selectedId) ?? null;
  const titleId = `sizes-${productName.replace(/\W+/g, "-")}`;

  function add() {
    if (!selected) return;
    setMessage(null);
    const added = { kind: "ok" as const, text: `Ajoutée au panier : ${productName}, pointure ${formatSize(selected.sizeX10)}${quantity > 1 ? ` × ${quantity}` : ""}.` };
    startTransition(async () => {
      announce(added);
      bump(quantity);
      const r = await addQuotaToCartAction(selected.quotaId, quantity).catch(() => ({ ok: false as const, message: "Connexion impossible : vérifiez votre panier avant de réessayer." }));
      startTransition(() => setMessage(r.ok ? added : { kind: "error", text: r.message }));
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <h3 id={titleId} style={{ font: "700 15px var(--font-body)" }}>Pointure (EU)</h3>
      <div role="group" aria-labelledby={titleId} className="size-grid">
        {sizes.map((s) => {
          const full = s.remaining === 0 || !open;
          const on = s.quotaId === selectedId;
          const low = !full && s.remaining <= LOW;
          const label = formatSize(s.sizeX10);
          return (
            <button
              key={s.quotaId}
              type="button"
              className={`sz2${on ? " sz2-on" : ""}${full ? " sz2-off" : ""}`}
              disabled={full}
              aria-pressed={full ? undefined : on}
              aria-label={full ? `Pointure ${label}, ${open ? "quota atteint" : "indisponible"}` : `Pointure ${label}${low ? `, plus que ${s.remaining}` : ""}`}
              onClick={() => { setSelectedId(on ? null : s.quotaId); setQuantity(1); setMessage(null); }}
            >
              <span>{label}</span>
              {full && open && <span style={{ fontSize: 10.5, fontWeight: 500 }}>Complet</span>}
              {low && (
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700 }}>
                  <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--urgency)" }} />
                  Plus que {s.remaining}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {open && selected && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span style={{ font: "700 15px var(--font-body)" }}>Quantité</span>
          <QuantityPicker value={quantity} max={Math.min(selected.remaining, MAX_PAIRS_PER_ORDER)} label={`${productName}, pointure ${formatSize(selected.sizeX10)}`} busy={pending} onChange={(n) => { setQuantity(n); setMessage(null); }} />
        </div>
      )}
      <button type="button" className="btn btn-ink" disabled={!open || !selected || pending} onClick={add} style={{ width: "100%", minHeight: 56 }}>
        <IconBag size={18} />
        {pending ? "Ajoutée ✓" : selected ? `Ajouter au panier · ${quantity > 1 ? `${quantity} × ` : ""}Pointure ${formatSize(selected.sizeX10)}` : "Ajouter au panier"}
      </button>
      <div aria-live="polite">
        {message && (
          <div className="note-in" role={message.kind === "error" ? "alert" : "status"} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "12px 16px", borderRadius: 16, background: message.kind === "ok" ? "var(--primary-soft)" : "var(--st-cancel-bg)", color: message.kind === "ok" ? "var(--primary)" : "var(--st-cancel-fg)", font: "600 14px var(--font-body)" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {message.kind === "ok" && <IconCheck size={18} />}
              {message.text}
            </span>
            {message.kind === "ok" && !pending && <Link href="/panier" className="ulink" style={{ minHeight: 32 }}>Voir le panier</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
