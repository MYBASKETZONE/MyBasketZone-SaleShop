"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { ArrivalLine, ArrivalReport } from "@/db/queries/preorder-arrival";
import { arrivalGap } from "@/lib/rules/preorder";
import { formatSize } from "@/lib/rules/sizes";

import { recordArrivalAction } from "./actions";

const GAP_BADGE = { ok: "badge st-payee", surplus: "badge st-livreur", missing: "badge st-annulee" } as const;

/**
 * Pointage de l'arrivage (maquette Précommandes) : on compte les paires reçues pointure par pointure ;
 * les écarts sont signalés avant validation. Les plus anciennement payées sont servies en premier.
 */
export function ArrivalTab({ campaignId, lines }: { campaignId: string; lines: ArrivalLine[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [got, setGot] = useState<Record<string, number>>({});
  const [report, setReport] = useState<ArrivalReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const waiting = lines.reduce((n, l) => n + l.expected, 0);
  if (waiting === 0 && !report) {
    return (
      <div className="card" style={{ padding: 48, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}>
        <strong style={{ fontWeight: 600 }}>Pas d’arrivage à pointer</strong>
        <span className="muted" style={{ fontSize: 13 }}>Le pointage s’ouvre quand la commande fournisseur est passée (onglet Liste d’achat).</span>
      </div>
    );
  }

  const value = (l: ArrivalLine) => got[l.quotaId] ?? l.expected;
  const active = lines.filter((l) => l.expected > 0 || (got[l.quotaId] ?? 0) > 0);
  const total = active.reduce((n, l) => n + value(l), 0);
  const gaps = active.map((l) => arrivalGap(l.expected, value(l)));
  const missing = gaps.reduce((n, g) => n + (g.gap < 0 ? -g.gap : 0), 0);
  const surplus = gaps.reduce((n, g) => n + (g.gap > 0 ? g.gap : 0), 0);

  function validate() {
    setError(null);
    start(async () => {
      const r = await recordArrivalAction(campaignId, active.map((l) => ({ quotaId: l.quotaId, count: value(l) })));
      if (r.ok) {
        setReport(r.report);
        setGot({});
        router.refresh();
      } else setError(r.message);
    });
  }

  return (
    <section className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="sec-title">
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <h3 className="h3">Pointage de l’arrivage</h3>
          <span className="muted" style={{ fontSize: 13 }}>Comptez les paires reçues pointure par pointure. Les écarts sont signalés avant validation.</span>
        </div>
        <span className="badge st-attente">{waiting} paire{waiting > 1 ? "s" : ""} attendue{waiting > 1 ? "s" : ""}</span>
      </div>

      {active.length > 0 && (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Modèle · pointure</th><th className="r">Payées (attendues)</th><th className="r">Reçues</th><th>Écart</th><th>Ce qui se passe</th></tr>
            </thead>
            <tbody>
              {active.map((l, i) => {
                const g = gaps[i];
                const label = `${l.productName} · EU ${formatSize(l.sizeX10)}`;
                return (
                  <tr key={l.quotaId}>
                    <td style={{ fontWeight: 600 }}>{label}</td>
                    <td className="r">{l.expected}</td>
                    <td className="r">
                      <span className="num-step-b">
                        <button type="button" aria-label={`Une paire de moins : ${label}`} disabled={value(l) <= 0} onClick={() => setGot({ ...got, [l.quotaId]: value(l) - 1 })}>−</button>
                        <span aria-live="polite">{value(l)}</span>
                        <button type="button" aria-label={`Une paire de plus : ${label}`} onClick={() => setGot({ ...got, [l.quotaId]: value(l) + 1 })}>+</button>
                      </span>
                    </td>
                    <td><span className={GAP_BADGE[g.kind]}>{g.label}</span></td>
                    <td className="muted" style={{ fontSize: 13, whiteSpace: "normal" }}>{g.kind === "ok" ? `${l.expected} paire(s) → « Arrivée en boutique »` : g.effect}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {missing > 0 && (
        <div className="banner" style={{ background: "var(--danger-tint)" }} role="alert">
          {missing} paire{missing > 1 ? "s" : ""} manquante{missing > 1 ? "s" : ""} : les commandes payées depuis le moins longtemps restent « Commandée chez le fournisseur ». À régler avec le client sur WhatsApp, puis à enregistrer en échange ou en annulation depuis la commande.
        </div>
      )}
      {surplus > 0 && (
        <div className="banner" style={{ background: "var(--sunken)" }}>
          {surplus} paire{surplus > 1 ? "s" : ""} en trop : elle{surplus > 1 ? "s" : ""} entre{surplus > 1 ? "nt" : ""} en stock normal, au prix du catalogue.
        </div>
      )}
      {report && (
        <div className="banner" style={{ background: "var(--sunken)" }} role="status">
          Arrivage enregistré : {report.arrivedOrders} commande{report.arrivedOrders > 1 ? "s" : ""} « Arrivée en boutique »
          {report.waitingRefs.length > 0 ? ` · en attente de paires : ${report.waitingRefs.join(", ")}` : "."}
        </div>
      )}
      {error && <div role="alert" className="err-t">{error}</div>}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: 12, borderTop: "1px solid var(--line)", flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 13 }}>
          {total} reçue{total > 1 ? "s" : ""} sur {waiting} attendue{waiting > 1 ? "s" : ""}{surplus ? ` · ${surplus} en trop` : ""}{missing ? ` · ${missing} manquante${missing > 1 ? "s" : ""}` : ""}
        </span>
        <button type="button" className="btn btn-primary" disabled={pending || active.length === 0} onClick={validate}>{pending ? "…" : "Valider l’arrivage"}</button>
      </div>
    </section>
  );
}
