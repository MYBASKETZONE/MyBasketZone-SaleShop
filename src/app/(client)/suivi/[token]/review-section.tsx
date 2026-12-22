"use client";

import { useState, useTransition } from "react";

import type { OwnReview } from "@/db/queries/reviews";
import { FIT_LABELS, FITS, type Fit, MAX_COMMENT_LENGTH, RATING_LABELS } from "@/lib/rules/review";
import { formatSize } from "@/lib/rules/sizes";
import { formatDay } from "@/lib/rules/time";

import { submitReviewAction } from "../review-actions";

export type ReviewableItem = { id: string; name: string; imageUrl: string | null; sizeX10: number };

type Draft = { rating: number; fit: Fit | null; comment: string };

function StarPicker({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="rvw-stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} sur 5`} tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1} className={n <= value ? "on" : ""} onClick={() => onChange(n)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onChange(Math.min(5, (value || 0) + 1)); }
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onChange(Math.max(1, (value || 2) - 1)); }
          }}>
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z" fill={n <= value ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" /></svg>
        </button>
      ))}
      <span className="rvw-hint">{value > 0 ? RATING_LABELS[value - 1] : "Touchez pour noter"}</span>
    </div>
  );
}

/**
 * Formulaire d'avis d'une commande livrée (maquette « Avis ») : une note, la taille et un commentaire par paire, puis une note
 * pour la commande. Modifiable avec le même lien pendant 60 jours ; ensuite lecture seule.
 */
export function ReviewSection({ token, items, existing, editable }: { token: string; items: ReviewableItem[]; existing: OwnReview | null; editable: boolean }) {
  const initial = (id: string): Draft => {
    const mine = existing?.items.find((i) => i.orderItemId === id);
    return { rating: mine?.rating ?? 0, fit: mine?.fit ?? null, comment: mine?.comment ?? "" };
  };
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(items.map((i) => [i.id, initial(i.id)])));
  const [orderRating, setOrderRating] = useState(existing?.orderRating ?? 0);
  const [orderComment, setOrderComment] = useState(existing?.orderComment ?? "");
  const [status, setStatus] = useState<"published" | "pending" | null>(existing && (existing.status === "published" || existing.status === "pending") ? existing.status : null);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const set = (id: string, patch: Partial<Draft>) => { setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } })); setSaved(false); setMessage(""); };
  const complete = items.every((i) => drafts[i.id].rating > 0 && drafts[i.id].fit !== null) && orderRating > 0;

  if (items.length === 0) return null;

  if (existing && !editable) {
    const label = existing.status === "published" ? "Avis publié" : existing.status === "pending" ? "Avis en attente de vérification" : "Avis non publié";
    return (
      <section className="rvw" aria-labelledby="rvw-title">
        <h2 id="rvw-title" className="f-disp" style={{ fontSize: 21 }}>Votre avis</h2>
        <p className="rvw-note">{label} · la période de modification (60 jours) est terminée, il n’est plus modifiable. Envoyé le {formatDay(new Date(new Date(existing.editableUntil).getTime() - 60 * 86_400_000))}.</p>
      </section>
    );
  }

  function submit() {
    if (!complete) return;
    setMessage("");
    startTransition(async () => {
      const r = await submitReviewAction(token, {
        items: items.map((i) => ({ orderItemId: i.id, rating: drafts[i.id].rating, fit: drafts[i.id].fit, comment: drafts[i.id].comment })),
        orderRating,
        orderComment,
      }).catch(() => ({ ok: false as const, message: "Connexion impossible. Réessayez." }));
      if (r.ok) { setStatus(r.status); setSaved(true); } else setMessage(r.message);
    });
  }

  return (
    <section className="rvw" aria-labelledby="rvw-title">
      <header className="rvw-head on-dark">
        <h2 id="rvw-title" className="f-disp" style={{ fontSize: 24 }}>{existing ? "Votre avis" : "Notez vos paires"}</h2>
        <p style={{ margin: 0, color: "var(--text-on-primary-2)", lineHeight: 1.5 }}>
          Votre avis s’affiche sur la fiche avec le badge « Achat vérifié », votre prénom, l’initiale du nom et la pointure achetée.
        </p>
      </header>

      {status && (
        <p className="rvw-note" role="status">
          {status === "published" ? "Avis publié. Merci !" : "Avis en attente de vérification : il sera publié après relecture par l’équipe."}
          {" "}Vous pouvez le modifier ci-dessous.
        </p>
      )}

      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="rvw-form" noValidate>
        {items.map((item, n) => {
          const d = drafts[item.id];
          return (
            <fieldset key={item.id} className="rvw-card">
              <legend className="rvw-legend">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {item.imageUrl ? <img src={item.imageUrl} alt="" width={56} height={56} /> : <span className="rvw-ph" aria-hidden="true" />}
                <span><strong>{item.name}</strong><br /><span className="rvw-sub">Pointure {formatSize(item.sizeX10)}</span></span>
              </legend>
              <StarPicker value={d.rating} onChange={(r) => set(item.id, { rating: r })} label={`Note pour ${item.name}, pointure ${formatSize(item.sizeX10)}`} />
              <div>
                <span className="rvw-lbl" id={`fit-${n}`}>La taille vous a paru</span>
                <div role="radiogroup" aria-labelledby={`fit-${n}`} className="rvw-fit">
                  {FITS.map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={d.fit === f} className={d.fit === f ? "on" : ""} onClick={() => set(item.id, { fit: f })}>{FIT_LABELS[f]}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="rvw-lbl" htmlFor={`c-${n}`}>Votre commentaire</label>
                <textarea id={`c-${n}`} className="rvw-text" rows={3} maxLength={MAX_COMMENT_LENGTH} placeholder="Confort, qualité, conformité aux photos…" value={d.comment} onChange={(e) => set(item.id, { comment: e.target.value })} />
              </div>
            </fieldset>
          );
        })}

        <fieldset className="rvw-card">
          <legend className="rvw-legend"><strong>Et la commande dans son ensemble ?</strong></legend>
          <StarPicker value={orderRating} onChange={(r) => { setOrderRating(r); setSaved(false); setMessage(""); }} label="Note pour la commande" />
          <div>
            <label className="rvw-lbl" htmlFor="c-order">Commentaire (facultatif)</label>
            <textarea id="c-order" className="rvw-text" rows={3} maxLength={MAX_COMMENT_LENGTH} placeholder="Réactivité sur WhatsApp, emballage…" value={orderComment} onChange={(e) => { setOrderComment(e.target.value); setSaved(false); setMessage(""); }} />
          </div>
        </fieldset>

        {message && <p role="alert" className="rvw-err">{message}</p>}
        {saved && <p role="status" className="rvw-ok">{status === "pending" ? "Merci ! Votre avis est en attente de vérification." : "Merci ! Votre avis est publié."}</p>}
        <button type="submit" className="btn btn-ink" style={{ width: "100%" }} disabled={!complete || pending}>{pending ? "Envoi…" : existing || status ? "Enregistrer les modifications" : "Publier mes avis"}</button>
        <p className="rvw-foot">Modifiable pendant 60 jours avec ce même lien. Un avis contenant un lien ou un numéro est relu avant publication.</p>
      </form>
    </section>
  );
}
