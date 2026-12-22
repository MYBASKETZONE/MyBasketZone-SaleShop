"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import type { AdminReview } from "@/db/queries/reviews";
import { formatSize } from "@/lib/rules/sizes";
import { formatDay } from "@/lib/rules/time";
import {
  FIT_SHORT, flagLabel, type Fit, HIDDEN_REASON_LABELS, HIDDEN_REASONS, type HiddenReason, highlightRanges, type ReviewStatus,
} from "@/lib/rules/review";

import { moderateReviewAction } from "./actions";
import { Stars } from "./stars";
import "./reviews.css";

type Tab = "pending" | "published" | "hidden" | "rejected";
const TABS: { id: Tab; label: string }[] = [
  { id: "pending", label: "En attente" },
  { id: "published", label: "Publiés" },
  { id: "hidden", label: "Masqués" },
  { id: "rejected", label: "Rejetés" },
];

type Props = {
  reviews: AdminReview[];
  counts: Record<ReviewStatus, number>;
  average: string | null;
  publishedReviews: number;
  fits: Record<Fit, number>;
  forbiddenWords: string[];
  canModerate: boolean;
};

/** Commentaire avec les passages litigieux (numéro, lien, mot interdit) surlignés. */
function Comment({ text, words, mark }: { text: string; words: string[]; mark: boolean }) {
  if (!mark) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  highlightRanges(text, words).forEach((r, i) => {
    parts.push(text.slice(at, r.start));
    parts.push(<mark key={i} className="rv-mark">{text.slice(r.start, r.end)}</mark>);
    at = r.end;
  });
  parts.push(text.slice(at));
  return <>{parts}</>;
}

export function ReviewsView({ reviews, counts, average, publishedReviews, fits, forbiddenWords, canModerate }: Props) {
  const [tab, setTab] = useState<Tab>(counts.pending > 0 ? "pending" : "published");
  const [hiding, setHiding] = useState<AdminReview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const shown = reviews.filter((r) => r.status === tab);
  const totalFits = fits.small + fits.normal + fits.large;
  const pct = (n: number) => (totalFits > 0 ? (n / totalFits) * 100 : 0);

  function decide(review: AdminReview, type: "publish" | "reject") {
    setError("");
    setBusy(review.id);
    startTransition(async () => {
      const r = await moderateReviewAction({ reviewId: review.id, type }).catch(() => ({ ok: false as const, message: "Connexion impossible. Réessayez." }));
      setBusy(null);
      if (!r.ok) setError(r.message);
    });
  }

  return (
    <div className="rv">
      <p className="ov only-d" style={{ margin: 0 }}>Avis vérifiés · uniquement après livraison</p>
      <p className="ov only-m" style={{ margin: 0, fontSize: 10 }}>{average ?? "—"} / 5 · {publishedReviews} avis publiés</p>

      <div className="rv-stats only-d">
        <section className="card rv-stat" aria-label="Note moyenne">
          <span className="ov" style={{ fontSize: 10 }}>Note moyenne</span>
          <span><span className="disp" style={{ fontSize: 30, lineHeight: "36px" }}>{average ?? "—"}</span> <span className="muted">/ 5 · {publishedReviews} avis publiés</span></span>
        </section>
        <section className="card rv-stat" aria-label="Indication de taille">
          <span className="ov" style={{ fontSize: 10 }}>Indication de taille</span>
          <div className="rv-fitbar" role="img" aria-label={`Petit ${fits.small}, normal ${fits.normal}, grand ${fits.large}`}>
            <span style={{ width: `${pct(fits.small)}%`, background: "var(--line-2)" }} />
            <span style={{ width: `${pct(fits.normal)}%`, background: "var(--acid)", border: "1px solid var(--olive)" }} />
            <span style={{ width: `${pct(fits.large)}%`, background: "var(--ink)" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }} className="muted">
            <span>Petit {fits.small}</span><span>Normal {fits.normal}</span><span>Grand {fits.large}</span>
          </div>
        </section>
        <section className="card rv-stat" aria-label="Filtres automatiques">
          <span className="ov" style={{ fontSize: 10 }}>Filtres automatiques</span>
          <span className="disp" style={{ fontSize: 30, lineHeight: "36px" }}>{counts.pending}</span>
          <span className="muted" style={{ fontSize: 12 }}>avis en attente de décision</span>
        </section>
      </div>

      <div className="rv-tabs" role="tablist" aria-label="État des avis">
        {TABS.filter((t) => t.id !== "rejected" || counts.rejected > 0 || tab === "rejected").map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => { setTab(t.id); setError(""); }}>
            {t.label}<span className="rv-n">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rv-error">{error}</p>}

      <div className="rv-grid" role="tabpanel">
        {shown.length === 0 && (
          <div className="card rv-empty">
            <strong style={{ fontWeight: 600 }}>{tab === "pending" ? "Aucun avis en attente" : "Aucun avis ici"}</strong>
            <span className="muted" style={{ fontSize: 13 }}>{tab === "pending" ? "Les avis qui déclenchent un filtre (lien, numéro, mot de la liste noire) apparaîtront ici." : "Rien à afficher pour l’instant."}</span>
          </div>
        )}
        {shown.map((r) => (
          <article key={r.id} className="card rv-card" aria-label={`Avis de ${r.reviewer}`}>
            {r.status === "pending" && r.flags.length > 0 && (
              <p className="rv-flag" role="note"><strong style={{ fontWeight: 600 }}>Mis en attente :</strong> {[...new Set(r.flags.map(flagLabel))].join(" · ")}</p>
            )}
            {r.status === "hidden" && r.hiddenReason && (
              <p className="rv-flag rv-flag-muted" role="note"><strong style={{ fontWeight: 600 }}>Masqué :</strong> {HIDDEN_REASON_LABELS[r.hiddenReason]}{r.moderatedBy ? ` · par ${r.moderatedBy}` : ""}</p>
            )}
            {r.status === "rejected" && <p className="rv-flag rv-flag-muted" role="note"><strong style={{ fontWeight: 600 }}>Rejeté</strong>{r.moderatedBy ? ` · par ${r.moderatedBy}` : ""} · jamais publié</p>}
            {r.items.map((i, n) => (
              <div key={n} className="rv-item">
                <div className="rv-line">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <Stars rating={i.rating} />
                    <span className="badge rv-fit">Taille : {FIT_SHORT[i.fit]}</span>
                  </span>
                  <span className="badge badge-verif" style={{ height: 22 }}>Achat vérifié</span>
                </div>
                <strong style={{ fontWeight: 600 }}>{i.productName}</strong>
                {i.comment && <p className="rv-text"><Comment text={i.comment} words={forbiddenWords} mark={r.status === "pending"} /></p>}
                <span className="faint" style={{ fontSize: 12 }}>{r.reviewer} · {formatDay(new Date(r.at))} · EU {formatSize(i.sizeX10)} · commande {r.reference}</span>
              </div>
            ))}
            {r.orderComment && (
              <p className="rv-order"><span className="muted">Avis sur la commande :</span> <Comment text={r.orderComment} words={forbiddenWords} mark={r.status === "pending"} /> <Stars rating={r.orderRating} size={12} /></p>
            )}
            {canModerate && r.status === "pending" && (
              <div className="rv-actions">
                <button type="button" className="btn btn-secondary" style={{ color: "var(--danger)" }} disabled={busy === r.id} onClick={() => decide(r, "reject")}>Rejeter</button>
                <button type="button" className="btn btn-primary" disabled={busy === r.id} onClick={() => decide(r, "publish")}>Publier</button>
              </div>
            )}
            {canModerate && r.status === "published" && (
              <div className="rv-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setHiding(r)}>Masquer</button>
              </div>
            )}
          </article>
        ))}
      </div>

      {hiding && <HideDialog review={hiding} onClose={() => setHiding(null)} />}
    </div>
  );
}

function HideDialog({ review, onClose }: { review: AdminReview; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<HiddenReason | "">("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function confirm() {
    if (!reason) return;
    setError("");
    startTransition(async () => {
      const r = await moderateReviewAction({ reviewId: review.id, type: "hide", reason }).catch(() => ({ ok: false as const, message: "Connexion impossible. Réessayez." }));
      if (r.ok) onClose();
      else setError(r.message);
    });
  }

  return (
    <dialog ref={ref} className="rv-dialog" aria-labelledby="hd-title" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); confirm(); }} className="rv-dialog-body">
        <h2 id="hd-title" className="h3" style={{ fontSize: 18, margin: 0 }}>Masquer cet avis ?</h2>
        <p style={{ margin: 0, fontSize: 14, lineHeight: "21px" }}>L’avis de <strong style={{ fontWeight: 600 }}>{review.reviewer}</strong> ({review.reference}) disparaît des fiches produit. Un avis négatif authentique ne se masque pas.</p>
        <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <legend className="lbl" style={{ padding: 0, marginBottom: 6 }}>Motif (obligatoire)</legend>
          {HIDDEN_REASONS.map((h) => (
            <label key={h} className="rv-radio">
              <input type="radio" name="reason" value={h} checked={reason === h} onChange={() => setReason(h)} />
              {HIDDEN_REASON_LABELS[h]}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="rv-error">{error}</p>}
        <div className="rv-actions">
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => ref.current?.close()}>Retour</button>
          <button type="submit" className="btn btn-primary" disabled={!reason || pending}>{pending ? "Masquage…" : "Masquer l’avis"}</button>
        </div>
      </form>
    </dialog>
  );
}
