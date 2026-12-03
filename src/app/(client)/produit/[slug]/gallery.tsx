"use client";

import { useState } from "react";

import type { ReactNode } from "react";

import { TornEdge, TornPhoto } from "../../_components/torn";

type Photo = { src: string; thumb: string; label: string | null };

/** Galerie : grande photo sur fond tint (multiply) + vignettes « photos arrachées ». */
export function Gallery({ photos, alt, badge }: { photos: Photo[]; alt: string; badge: ReactNode }) {
  const [index, setIndex] = useState(0);
  const current = photos[index];
  return (
    <div>
      <div className="pdp-photo">
        {current && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current.src} alt={`${alt}${current.label ? `, ${current.label.toLowerCase()}` : ""}`} fetchPriority="high" />
        )}
        <span style={{ position: "absolute", left: 18, bottom: 22, zIndex: 4 }}>{badge}</span>
        {photos.length > 1 && (
          <span className="pdp-count" aria-live="polite">{index + 1} / {photos.length}</span>
        )}
        <span className="hide-d" aria-hidden="true">
          <TornEdge seed={77} amp={3.6} solid="top" placement="below" color="var(--primary-tint)" core={false} shadow />
        </span>
      </div>
      {photos.length > 1 && (
        <div className="pdp-thumbs" role="group" aria-label="Photos du produit">
          {photos.map((p, i) => (
            <button
              key={p.src}
              type="button"
              aria-label={`Photo ${i + 1} sur ${photos.length}${p.label ? ` : ${p.label}` : ""}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              style={{ background: "none", border: 0, padding: 0, cursor: "pointer", opacity: i === index ? 1 : 0.7, transition: "opacity 160ms" }}
            >
              <TornPhoto src={p.thumb} alt="" width={104} height={78} seed={101 + i * 13} rotate={i % 2 === 0 ? -2 : 2} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
