import Link from "next/link";
import type { ReactNode } from "react";

import { MAX_PAIRS_PER_ORDER } from "@/lib/rules/cart";
import { formatFcfa } from "@/lib/rules/money";
import { thumbnailUrl } from "@/lib/rules/catalog";
import { formatSize } from "@/lib/rules/sizes";

import { TornEdge, TornPhoto } from "./torn";

/** « 2 paires sur 3 maximum par commande » + trois pastilles. */
export function PairsCounter({ count, compact = false }: { count: number; compact?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: compact ? 0 : "12px 16px",
        background: compact ? "transparent" : "var(--surface)",
        borderRadius: 18,
        fontSize: 14,
      }}
    >
      <span>
        <b>{count} {count > 1 ? "paires" : "paire"}</b> sur {MAX_PAIRS_PER_ORDER} maximum par commande
      </span>
      <span aria-hidden="true" style={{ display: "flex", gap: 4 }}>
        {Array.from({ length: MAX_PAIRS_PER_ORDER }, (_, i) => (
          <span key={i} style={{ width: 12, height: 12, borderRadius: "50%", background: i < count ? "var(--primary)" : "transparent", border: "1.5px solid var(--primary)" }} />
        ))}
      </span>
    </div>
  );
}

/** Photo arrachée + nom + pointure + prix d'une paire (panier, récapitulatif, suivi). */
export function PairRow({
  imageUrl,
  brand,
  name,
  sizeX10,
  priceFcfa,
  seed,
  action,
  note,
  oldPriceFcfa,
  tag,
  quantity = 1,
  controls,
}: {
  imageUrl: string | null;
  brand: string | null;
  name: string;
  sizeX10: number;
  priceFcfa: number;
  seed: number;
  action?: ReactNode;
  note?: ReactNode;
  /** Précommande : prix du catalogue, barré à côté du prix spécial. */
  oldPriceFcfa?: number | null;
  /** Étiquette (« Précommande »). */
  tag?: string;
  /** Nombre de paires identiques réunies sur cette ligne ; `priceFcfa` est le prix d'UNE paire. */
  quantity?: number;
  /** Sélecteur de quantité (panier). */
  controls?: ReactNode;
}) {
  return (
    <li style={{ display: "flex", flexDirection: "column", gap: 10, padding: "14px 0", borderBottom: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{ flex: "none", padding: 4 }}>
          <TornPhoto src={imageUrl && thumbnailUrl(imageUrl, 240)} alt="" width={84} height={64} seed={seed} rotate={seed % 2 === 0 ? -3 : 2} />
        </div>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          {brand && <span className="f-lab" style={{ fontSize: 9, color: "var(--text-2)", letterSpacing: ".2em" }}>{brand}</span>}
          <span style={{ font: "700 15px var(--font-body)", lineHeight: 1.2 }}>{name}</span>
          <span style={{ fontSize: 13.5, color: "var(--text-2)" }}>
            Pointure {formatSize(sizeX10)}
            {quantity > 1 && <strong style={{ color: "var(--text)" }}> · × {quantity}</strong>}
          </span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
            <span className="f-disp" style={{ fontSize: 14 }}>{formatFcfa(priceFcfa * quantity)}</span>
            {oldPriceFcfa ? <s style={{ fontSize: 12.5, color: "var(--text-2)" }}>{formatFcfa(oldPriceFcfa * quantity)}</s> : null}
            {tag ? <span className="f-lab" style={{ fontSize: 8.5, letterSpacing: ".16em", padding: "3px 8px", borderRadius: 999, background: "var(--primary-tint)" }}>{tag}</span> : null}
          </span>
        </div>
        {action}
      </div>
      {(controls || quantity > 1) && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "var(--text-2)" }}>{quantity > 1 ? `${quantity} × ${formatFcfa(priceFcfa)}` : ""}</span>
          {controls}
        </div>
      )}
      {note}
    </li>
  );
}

export function PairsCard({ title, headerRight, children }: { title?: string; headerRight?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ background: "var(--surface)", borderRadius: 24, padding: "6px 16px 2px", boxShadow: "0 1px 1px rgba(0,0,0,.06), 0 10px 24px rgba(0,0,0,.05)" }}>
      {title && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "16px 0 4px" }}>
          <h2 className="f-disp" style={{ fontSize: 20 }}>{title}</h2>
          {headerRight}
        </div>
      )}
      <ul>{children}</ul>
    </section>
  );
}

/** Ticket du montant officiel : feuille blanche déchirée en bas. */
export function Ticket({
  count,
  subtotalFcfa,
  discountFcfa = 0,
  discountLabel,
  totalFcfa,
  seed = 9,
  note = "Livraison non comprise : elle se convient avec l’équipe sur WhatsApp.",
}: {
  count: number;
  subtotalFcfa: number;
  discountFcfa?: number;
  discountLabel?: string;
  totalFcfa: number;
  seed?: number;
  note?: string;
}) {
  return (
    <div style={{ position: "relative", background: "var(--surface)", padding: "20px 18px 22px", borderRadius: "22px 22px 0 0", marginBottom: 14, filter: "drop-shadow(0 1px 1px rgba(0,0,0,.1)) drop-shadow(0 6px 12px rgba(0,0,0,.06))" }}>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: "8px 12px", fontSize: 14.5 }}>
        <dt style={{ color: "var(--text-2)" }}>Sous-total · {count} {count > 1 ? "paires" : "paire"}</dt>
        <dd style={{ margin: 0, fontWeight: 700, textAlign: "right" }}>{formatFcfa(subtotalFcfa)}</dd>
        {discountFcfa > 0 && (
          <>
            <dt style={{ color: "var(--text-2)" }}>{discountLabel ?? "Remise"}</dt>
            <dd style={{ margin: 0, fontWeight: 700, textAlign: "right" }}>{formatFcfa(-discountFcfa)}</dd>
          </>
        )}
      </dl>
      <div style={{ borderTop: "1px dashed rgba(0,0,0,.25)", margin: "14px 0", }} />
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <span style={{ font: "700 15px var(--font-body)", whiteSpace: "nowrap" }}>Total à payer</span>
        <span className="f-disp" style={{ fontSize: "clamp(20px, 6.4vw, 27px)", whiteSpace: "nowrap" }}>{formatFcfa(totalFcfa)}</span>
      </div>
      <p style={{ fontSize: 13, color: "var(--text-2)", marginTop: 10, lineHeight: 1.45 }}>
        {note}
      </p>
      <TornEdge seed={seed} amp={2.8} solid="top" placement="below" color="#FFFFFF" core={false} shadow={false} />
    </div>
  );
}

export function EmptyCart({ hours }: { hours: number }) {
  return (
    <div style={{ background: "var(--surface)", borderRadius: 28, padding: "36px 20px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center", boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
      <div style={{ width: 150, height: 100, display: "grid", placeItems: "center", background: "var(--primary-tint)", transform: "rotate(-2deg)" }} aria-hidden="true">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3Z" />
          <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
        </svg>
      </div>
      <h2 className="f-disp" style={{ fontSize: 22 }}>Votre panier est vide</h2>
      <p style={{ color: "var(--text-2)", maxWidth: 320, lineHeight: 1.5 }}>Les paires réservées restent bloquées {hours} h, pas celles du panier.</p>
      <Link href="/catalogue" className="btn btn-ink">Voir le catalogue</Link>
    </div>
  );
}
