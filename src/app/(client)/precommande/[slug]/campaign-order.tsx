"use client";

import Link from "next/link";
import { type ReactNode, useOptimistic, useState, useTransition } from "react";

import type { PublicCampaign } from "@/db/queries/preorders";
import { MAX_PAIRS_PER_ORDER } from "@/lib/rules/cart";
import { thumbnailUrl } from "@/lib/rules/catalog";
import { formatFcfa } from "@/lib/rules/money";
import { takenPercent } from "@/lib/rules/preorder";
import { formatSize } from "@/lib/rules/sizes";

import { addQuotaToCartAction } from "../../cart-actions";
import { useCartBump } from "../../_components/cart-count";
import { IconBag, IconCheck } from "../../_components/icons";
import { Star } from "../../_components/logo";
import { QuantityPicker } from "../../_components/quantity-picker";
import { TornPhoto } from "../../_components/torn";

type Model = PublicCampaign["models"][number];

const remainingOf = (m: Model) => m.sizes.reduce((n, s) => n + s.remaining, 0);
const quotaOf = (m: Model) => m.sizes.reduce((n, s) => n + s.quota, 0);
const leftText = (m: Model) => `${remainingOf(m)} paire${remainingOf(m) > 1 ? "s" : ""} restante${remainingOf(m) > 1 ? "s" : ""} sur ${quotaOf(m)}`;

function StepTitle({ step, children }: { step: number; children: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
        <Star size={9} color="#000" />
        Étape {step}
      </span>
      <h2 className="f-disp" style={{ fontSize: 22, lineHeight: 1.1 }}>{children}</h2>
    </div>
  );
}

function Bar({ percent, color }: { percent: number; color: string }) {
  return (
    <span aria-hidden="true" className="camp-bar">
      <span style={{ width: `${percent}%`, background: color }} />
    </span>
  );
}

/**
 * Parcours de la page de campagne (maquette « Torn », Précommande) : choisir un modèle, une pointure, accepter
 * les conditions, ajouter au panier. `children` : « Comment ça marche ». Les conditions sont redemandées à la
 * commande, où le serveur les exige.
 */
export function CampaignOrder({ models, open, closedLabel, allowPromo, children }: { models: Model[]; open: boolean; closedLabel: string; allowPromo: boolean; children: ReactNode }) {
  const first = models.find((m) => remainingOf(m) > 0) ?? models[0];
  const [modelId, setModelId] = useState(first?.productId);
  const [sizeByModel, setSizeByModel] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [accepted, setAccepted] = useState(false);
  const [pending, startTransition] = useTransition();
  const [saved, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // Confirmation affichée dès le clic ; si le serveur refuse, elle est remplacée par la raison du refus.
  const [message, announce] = useOptimistic(saved);
  const bump = useCartBump();

  const model = models.find((m) => m.productId === modelId) ?? first;
  if (!model) return null;
  const name = `${model.brand} ${model.name}`;
  // Une pointure devenue complète entre-temps n'est plus sélectionnée.
  const selected = model.sizes.find((s) => s.quotaId === sizeByModel[model.productId] && s.remaining > 0) ?? null;
  const max = selected ? Math.min(selected.remaining, MAX_PAIRS_PER_ORDER) : 1;
  const count = Math.min(quantity, max);

  function reset() {
    setQuantity(1);
    setMessage(null);
  }

  function add() {
    if (!selected || !accepted) return;
    setMessage(null);
    const added = { kind: "ok" as const, text: `Ajoutée au panier : ${name}, pointure ${formatSize(selected.sizeX10)}${count > 1 ? ` × ${count}` : ""}.` };
    startTransition(async () => {
      announce(added);
      bump(count);
      const r = await addQuotaToCartAction(selected.quotaId, count).catch(() => ({ ok: false as const, message: "Connexion impossible : vérifiez votre panier avant de réessayer." }));
      startTransition(() => setMessage(r.ok ? added : { kind: "error", text: r.message }));
    });
  }

  const cta = !open
    ? closedLabel
    : pending
      ? "Ajoutée ✓"
      : !accepted
        ? "Acceptez les conditions pour réserver"
        : !selected
          ? "Choisissez une pointure"
          : `Ajouter au panier · ${count > 1 ? `${count} × ` : ""}EU ${formatSize(selected.sizeX10)}`;

  return (
    <div className="wrap camp-grid">
      <div className="camp-steps">
        <section className="camp-card" aria-label="Choisissez un modèle">
          <StepTitle step={1}>Choisissez un modèle</StepTitle>
          <div role="group" aria-label="Modèles de la campagne" className="camp-models">
            {models.map((m, i) => {
              const on = m.productId === model.productId;
              const full = `${m.brand} ${m.name}`;
              return (
                <button key={m.productId} type="button" aria-pressed={on} className="camp-model" onClick={() => { setModelId(m.productId); reset(); }}>
                  <span className="camp-model-photo hide-m">
                    {m.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbnailUrl(m.imageUrl, 520)} alt="" loading="lazy" />
                    )}
                  </span>
                  <span className="hide-d" style={{ flex: "none" }}>
                    <TornPhoto src={m.imageUrl && thumbnailUrl(m.imageUrl, 240)} alt="" width={92} height={70} seed={81 + i * 7} rotate={i % 2 === 0 ? -3 : 2} padding={4} />
                  </span>
                  <span className="camp-model-body">
                    <span className="f-lab hide-m" style={{ fontSize: 9, color: "var(--text-2)", letterSpacing: ".2em" }}>{m.brand}</span>
                    <span className="hide-m" style={{ font: "700 16px var(--font-body)" }}>{m.name}</span>
                    <span className="hide-d" style={{ font: "700 15px var(--font-body)" }}>{full}</span>
                    <span style={{ display: "flex", gap: "2px 6px", alignItems: "baseline", flexWrap: "wrap" }}>
                      <span className="f-disp camp-model-price">{formatFcfa(m.priceFcfa)}</span>
                      {m.regularPriceFcfa > m.priceFcfa && <s style={{ fontSize: 12, color: "var(--text-2)" }}><span className="sr">au lieu de </span>{formatFcfa(m.regularPriceFcfa)}</s>}
                    </span>
                    <span className="hide-m"><Bar percent={takenPercent(quotaOf(m), remainingOf(m))} color="var(--primary)" /></span>
                    <span style={{ fontSize: 12.5, color: "var(--text-2)" }}>{leftText(m)}</span>
                  </span>
                  <span aria-hidden="true" className="camp-radio hide-d" />
                </button>
              );
            })}
          </div>
        </section>

        <section className="camp-card" aria-label="Choisissez la pointure">
          <StepTitle step={2}>Choisissez la pointure</StepTitle>
          <span style={{ font: "600 15px var(--font-body)" }}>{name}</span>
          <div role="group" aria-label={`Pointures de ${name}`} className="camp-sizes">
            {model.sizes.map((s) => {
              const label = formatSize(s.sizeX10);
              const full = s.remaining === 0;
              const on = s.quotaId === selected?.quotaId;
              return (
                <button
                  key={s.quotaId}
                  type="button"
                  className={`sz2 camp-size${on ? " sz2-on" : ""}${full ? " sz2-off" : ""}`}
                  disabled={full || !open}
                  aria-pressed={full || !open ? undefined : on}
                  aria-label={full ? `Pointure ${label}, complet` : `Pointure ${label}, ${s.remaining} restante${s.remaining > 1 ? "s" : ""} sur ${s.quota}`}
                  onClick={() => { setSizeByModel({ ...sizeByModel, [model.productId]: s.quotaId }); reset(); }}
                >
                  <span>EU {label}</span>
                  {full ? (
                    <span style={{ font: "600 11px var(--font-body)" }}>Complet</span>
                  ) : (
                    <>
                      <Bar percent={takenPercent(s.quota, s.remaining)} color="currentColor" />
                      <span style={{ font: "600 11px var(--font-body)", opacity: 0.8 }}>{s.remaining} / {s.quota} restantes</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <aside className="camp-aside">
        <h2 style={{ font: "700 15px var(--font-body)" }}>Votre sélection</h2>
        <div style={{ display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 16, background: "var(--bg)" }}>
          <span className="camp-thumb">
            {model.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbnailUrl(model.imageUrl, 160)} alt="" />
            )}
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ font: "700 14.5px var(--font-body)" }}>{name}</span>
            <span style={{ fontSize: 13, color: "var(--text-2)" }}>{selected ? `Pointure ${formatSize(selected.sizeX10)}` : "Pointure à choisir"} · {formatFcfa(model.priceFcfa)}</span>
          </span>
        </div>
        {open && selected && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <span style={{ font: "700 14.5px var(--font-body)" }}>Quantité</span>
            <QuantityPicker value={count} max={max} label={`${name}, pointure ${formatSize(selected.sizeX10)}`} busy={pending} onChange={(n) => { setQuantity(n); setMessage(null); }} />
          </div>
        )}

        <h3 style={{ marginTop: 6, font: "700 14.5px var(--font-body)" }}>Conditions de précommande</h3>
        <ul className="camp-terms">
          <li>Chaque modèle de la campagne est commandé au fournisseur au nombre exact des paires payées.</li>
          <li>Un échange de pointure à l’arrivage se règle au cas par cas avec l’équipe sur WhatsApp.</li>
          <li>{allowPromo ? "Un code promo peut s’appliquer aux paires de cette campagne." : "Codes promo non cumulables avec les prix de précommande."}</li>
          <li>{MAX_PAIRS_PER_ORDER} paires maximum par commande, tous modèles confondus.</li>
        </ul>
        {open && (
          <label style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: 14, borderRadius: 16, background: "var(--bg)", cursor: "pointer" }}>
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} style={{ width: 22, height: 22, flex: "none", margin: 0, accentColor: "var(--primary)" }} />
            <span style={{ font: "600 14px var(--font-body)", lineHeight: 1.4 }}>J’ai lu et j’accepte les conditions de précommande</span>
          </label>
        )}
        <button type="button" className="btn btn-ink camp-cta" disabled={!open || !accepted || !selected || pending} onClick={add}>
          <IconBag size={18} />
          {cta}
        </button>
        <div aria-live="polite">
          {message ? (
            <div className="note-in" role={message.kind === "error" ? "alert" : "status"} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "12px 16px", borderRadius: 16, background: message.kind === "ok" ? "var(--primary-soft)" : "var(--st-cancel-bg)", color: message.kind === "ok" ? "var(--primary)" : "var(--st-cancel-fg)", font: "600 14px var(--font-body)" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {message.kind === "ok" && <IconCheck size={18} />}
                {message.text}
              </span>
              {message.kind === "ok" && !pending && <Link href="/panier" className="ulink" style={{ minHeight: 32 }}>Voir le panier</Link>}
            </div>
          ) : (
            <p style={{ fontSize: 12.5, color: "var(--text-2)", textAlign: "center" }}>Plusieurs modèles de la campagne peuvent aller dans la même commande.</p>
          )}
        </div>
      </aside>

      <section className="camp-how" aria-label="Comment ça marche">
        {children}
      </section>
    </div>
  );
}
