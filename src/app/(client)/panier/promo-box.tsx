"use client";

import { useState, useTransition } from "react";

import { applyPromoAction } from "../cart-actions";

export type PromoView = {
  code: string;
  /** « −10 % » ou « −5 000 FCFA ». */
  valueLabel: string;
  /** Motif de refus actuel (code expiré, aucune paire éligible…), sinon null. */
  problem: string | null;
  /** Paires sur lesquelles le code peut s'appliquer, avec la remise obtenue. */
  choices: { itemId: string; label: string; discountLabel: string; discountFcfa: number; selected: boolean }[];
};

/**
 * Code promo du panier (maquette V2Panier) : un seul code, une seule paire remisée par commande.
 * Pas de <form> : le panier desktop est déjà un formulaire de commande, un second formulaire imbriqué serait invalide.
 */
export function PromoBox({
  promo,
  onChoose,
  onRemove,
}: {
  promo: PromoView | null;
  /** Choix de la paire et retrait du code : l'affichage suit tout de suite (voir cart-view). */
  onChoose: (itemId: string) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function apply() {
    if (!text.trim()) return;
    setError(null);
    start(async () => {
      const r = await applyPromoAction(text);
      if (r.ok) setText("");
      else setError(r.message);
    });
  }

  return (
    <section aria-label="Code promo" style={{ background: "var(--surface)", borderRadius: 24, padding: "16px 16px 18px", display: "flex", flexDirection: "column", gap: 12, boxShadow: "0 1px 1px rgba(0,0,0,.06), 0 8px 20px rgba(0,0,0,.05)" }}>
      {!promo ? (
        <>
          <label htmlFor="promo-code" className="flabel">Code promo</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="promo-code"
              className="input2"
              value={text}
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={40}
              placeholder="Votre code"
              onChange={(e) => { setText(e.target.value.toUpperCase()); setError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "promo-error" : undefined}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button type="button" className="btn btn-ink" disabled={pending || !text.trim()} onClick={apply} style={{ minHeight: 52 }}>{pending ? "…" : "Appliquer"}</button>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <span style={{ font: "700 15px var(--font-body)", letterSpacing: ".04em" }}>{promo.code} · {promo.valueLabel}</span>
            <button type="button" className="ulink" onClick={onRemove} style={{ minHeight: 44 }}>Retirer</button>
          </div>
          {promo.problem ? (
            <p role="alert" style={{ color: "var(--error)", font: "600 13.5px var(--font-body)" }}>{promo.problem}</p>
          ) : (
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <legend style={{ fontSize: 13.5, color: "var(--text-2)", marginBottom: 6 }}>{promo.choices.length > 1 ? "Sur quelle paire ?" : "Appliqué sur"}</legend>
              {promo.choices.map((c) => (
                <label key={c.itemId} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 48, padding: "8px 14px", borderRadius: 16, boxShadow: c.selected ? "inset 0 0 0 2px var(--primary)" : "inset 0 0 0 1px rgba(0,0,0,.14)", cursor: "pointer" }}>
                  <input type="radio" name="promo-pair" checked={c.selected} onChange={() => onChoose(c.itemId)} style={{ width: 18, height: 18, accentColor: "var(--primary)", flex: "none" }} />
                  <span style={{ flex: 1, fontSize: 14 }}>{c.label}</span>
                  <span style={{ font: "700 14px var(--font-body)", whiteSpace: "nowrap" }}>{c.discountLabel}</span>
                </label>
              ))}
            </fieldset>
          )}
          <p style={{ fontSize: 12.5, color: "var(--text-2)" }}>Un seul code, une seule paire remisée par commande.</p>
        </>
      )}
      <div aria-live="polite">{error && <p id="promo-error" role="alert" style={{ color: "var(--error)", font: "600 13.5px var(--font-body)" }}>{error}</p>}</div>
    </section>
  );
}
