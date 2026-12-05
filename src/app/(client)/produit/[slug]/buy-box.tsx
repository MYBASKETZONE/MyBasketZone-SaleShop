"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";

import { addToCartAction } from "../../cart-actions";
import { useCartBump } from "../../_components/cart-count";
import { IconBag, IconCheck, IconWhatsApp } from "../../_components/icons";
import { QuantityPicker } from "../../_components/quantity-picker";

import { MAX_PAIRS_PER_ORDER } from "@/lib/rules/cart";
import type { SizeView } from "@/lib/rules/catalog";

type Props = {
  sizes: SizeView[];
  productName: string;
  whatsappHref: string | null;
};

/** Choix de la pointure et ajout au panier. Les pointures indisponibles ne sont pas sélectionnables. */
export function BuyBox({ sizes, productName, whatsappHref }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [pending, startTransition] = useTransition();
  const [saved, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // Confirmation affichée dès le clic ; si le serveur refuse, elle est remplacée par la raison du refus.
  const [message, announce] = useOptimistic(saved);
  const bump = useCartBump();
  const selected = sizes.find((s) => s.id === selectedId) ?? null;
  const hasReserving = sizes.some((s) => s.reserving);

  function add() {
    if (!selected) return;
    setMessage(null);
    const added = { kind: "ok" as const, text: `Ajoutée au panier : ${productName}, pointure ${selected.label}${quantity > 1 ? ` × ${quantity}` : ""}.` };
    startTransition(async () => {
      announce(added);
      bump(quantity);
      const r = await addToCartAction(selected.id, quantity).catch(() => ({ ok: false as const, message: "Connexion impossible : vérifiez votre panier avant de réessayer." }));
      startTransition(() => setMessage(r.ok ? added : { kind: "error", text: r.message }));
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 id="sizes-title" style={{ font: "700 16px var(--font-body)" }}>Pointure (EU)</h2>
      </div>
      {sizes.length === 0 ? (
        <p style={{ color: "var(--text-2)" }}>Aucune pointure n’est proposée pour le moment.</p>
      ) : (
        <div role="group" aria-labelledby="sizes-title" className="size-grid">
          {sizes.map((s) => {
            const unavailable = s.available === 0;
            const on = s.id === selectedId;
            return (
              <button
                key={s.id}
                type="button"
                className={`sz2${on ? " sz2-on" : ""}${unavailable ? " sz2-off" : ""}`}
                disabled={unavailable}
                aria-pressed={unavailable ? undefined : on}
                aria-label={
                  s.reserving
                    ? `Pointure ${s.label}, réservée, peut se libérer`
                    : unavailable
                      ? `Pointure ${s.label}, épuisée`
                      : `Pointure ${s.label}${s.low ? `, plus que ${s.available}` : ""}`
                }
                onClick={() => {
                  setSelectedId(on ? null : s.id);
                  setQuantity(1);
                  setMessage(null);
                }}
              >
                <span>{s.label}</span>
                {unavailable && <span style={{ fontSize: 10.5, fontWeight: 500 }}>{s.reserving ? "Réservée" : "Épuisée"}</span>}
                {s.low && (
                  <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700 }}>
                    <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--urgency)" }} />
                    Plus que {s.available}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <p aria-live="polite" style={{ fontSize: 14, color: "var(--text-2)", minHeight: 21 }}>
        {selected
          ? `Pointure ${selected.label} disponible.`
          : hasReserving
            ? "Une pointure « Réservée » est bloquée par un autre client : elle peut se libérer."
            : "Choisissez votre pointure."}
      </p>

      {selected && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span style={{ font: "700 15px var(--font-body)" }}>Quantité</span>
          <QuantityPicker value={quantity} max={Math.min(selected.available, MAX_PAIRS_PER_ORDER)} label={`${productName}, pointure ${selected.label}`} busy={pending} onChange={(n) => { setQuantity(n); setMessage(null); }} />
        </div>
      )}

      <button type="button" className="btn btn-ink" disabled={!selected || pending} onClick={add} style={{ width: "100%", minHeight: 56 }}>
        <IconBag size={18} />
        {pending ? "Ajoutée ✓" : selected ? `Ajouter au panier · ${quantity > 1 ? `${quantity} × ` : ""}Pointure ${selected.label}` : "Ajouter au panier"}
      </button>

      <div aria-live="polite">
        {message && (
          <div
            className="note-in"
            role={message.kind === "error" ? "alert" : "status"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
              padding: "12px 16px",
              borderRadius: 16,
              background: message.kind === "ok" ? "var(--primary-soft)" : "var(--st-cancel-bg)",
              color: message.kind === "ok" ? "var(--primary)" : "var(--st-cancel-fg)",
              font: "600 14px var(--font-body)",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {message.kind === "ok" && <IconCheck size={18} />}
              {message.text}
            </span>
            {message.kind === "ok" && !pending && (
              <Link href="/panier" className="ulink" style={{ minHeight: 32 }}>Voir le panier</Link>
            )}
          </div>
        )}
      </div>

      {whatsappHref && (
        <a href={whatsappHref} className="btn btn-light" style={{ width: "100%" }} target="_blank" rel="noopener">
          <IconWhatsApp size={18} />
          Une question ? WhatsApp
        </a>
      )}
    </div>
  );
}
