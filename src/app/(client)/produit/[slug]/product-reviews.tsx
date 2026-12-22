import { getDb } from "@/db/client";
import { getProductReviews } from "@/db/queries/reviews";
import { formatSize } from "@/lib/rules/sizes";
import { FIT_SHORT, type Fit } from "@/lib/rules/review";

const FITS: Fit[] = ["small", "normal", "large"];
const FIT_PHRASE: Record<Fit, string> = { small: "taille petit", normal: "taille normale", large: "taille grand" };

function Stars({ value }: { value: number }) {
  return (
    <span className="prv-stars" role="img" aria-label={`${value} sur 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path d="M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z" fill={n <= value ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ))}
    </span>
  );
}

/** Avis vérifiés d'un modèle : moyenne, ressenti de la taille, derniers avis publiés (maquette « Produit »). */
export async function ProductReviews({ productId }: { productId: string }) {
  const reviews = await getProductReviews(getDb(), productId, 6);
  if (reviews.count === 0) return null;
  const fitTotal = FITS.reduce((n, f) => n + reviews.fits[f], 0);
  const topFit = fitTotal ? FITS.reduce((a, b) => (reviews.fits[b] > reviews.fits[a] ? b : a)) : null;

  return (
    <section id="avis" className="prv" aria-labelledby="avis-title">
      <div className="prv-head">
        <h2 id="avis-title" className="f-disp" style={{ fontSize: 20 }}>Avis vérifiés</h2>
        <span className="prv-avg">
          <strong className="f-disp">{reviews.average}</strong>/5 · {reviews.count} avis
        </span>
      </div>
      {topFit && fitTotal >= 2 && (
        <p className="prv-fit">
          {Math.round((reviews.fits[topFit] / fitTotal) * 100)} % des clients trouvent la paire en <strong>{FIT_PHRASE[topFit]}</strong>
          <span className="prv-fit-dist"> ({FITS.map((f) => `${FIT_SHORT[f]} ${reviews.fits[f]}`).join(" · ")})</span>
        </p>
      )}
      <ul className="prv-list">
        {reviews.list.map((r) => (
          <li key={r.id} className="prv-card">
            <div className="prv-top">
              <Stars value={r.rating} />
              <span className="prv-pill">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                Achat vérifié
              </span>
            </div>
            {r.comment && <p className="prv-text">{r.comment}</p>}
            <span className="prv-by">
              {r.reviewer} · pointure {formatSize(r.sizeX10)} · {FIT_PHRASE[r.fit]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
