import Image from "next/image";
import type { CSSProperties } from "react";

/** Étoile à 4 branches de la marque. */
export const STAR_PATH = "M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z";

export function Star({ size = 15, color = "currentColor", style }: { size?: number; color?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" style={{ flex: "none", ...style }}>
      <path d={STAR_PATH} fill={color} />
    </svg>
  );
}

/** Proportions de my_basket_zone_logo une fois les marges retirées (720 × 414). */
const RATIO = 720 / 414;

/**
 * Logo de la boutique (public/assets/my_basket_zone_logo.png) : noir sur fond clair, blanc sur fond sombre
 * (variantes générées par scripts/make-logos.py). `alt` vide quand le lien qui l'entoure est déjà nommé.
 */
export function Wordmark({ height = 44, tone = "noir" }: { height?: number; tone?: "noir" | "blanc" }) {
  return <Image src={`/assets/logo/${tone}.png`} alt="" width={Math.round(height * RATIO)} height={height} loading="eager" style={{ flex: "none" }} />;
}

/** Logo du pied de page (blanc sur vert). */
export function FooterLogo({ width = 170 }: { width?: number }) {
  return <Image src="/assets/logo/blanc.png" alt="Mybasketzone" width={width} height={Math.round(width / RATIO)} style={{ flex: "none" }} />;
}
