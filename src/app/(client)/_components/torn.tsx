import type { CSSProperties, ReactNode } from "react";

import { SCRAPS, strip, tear, tornRect } from "@/lib/torn/torn";

/** Les formes sont déterministes pour une graine donnée : on les calcule une fois par processus. */
const tearCache = new Map<string, ReturnType<typeof tear>>();
function cachedTear(width: number, seed: number, amp: number, solid: "top" | "bottom") {
  const key = `${width}:${seed}:${amp}:${solid}`;
  let value = tearCache.get(key);
  if (!value) {
    value = tear(width, seed, amp, solid);
    tearCache.set(key, value);
  }
  return value;
}

const EDGE_SHADOW =
  "drop-shadow(0 1.5px 1.2px rgba(0,0,0,.30)) drop-shadow(0 4px 6px rgba(0,0,0,.10))";

/**
 * Bord de papier déchiré (SVG en ligne, graine fixe par emplacement).
 * `solid="bottom"` : le papier remonte et se déchire en haut → bas d'un bloc coloré (`position:absolute; bottom:100%`
 * au-dessus d'un pied de page) ; `solid="top"` : le papier pend et se déchire en bas (`top:100%`).
 * `core` : âme blanche + fibres, uniquement sur fond coloré ; sur une feuille blanche, l'ombre seule.
 */
export function TornEdge({
  seed,
  amp = 4,
  solid,
  color = "var(--primary)",
  core = true,
  width = 390,
  placement,
  shadow = core,
  style,
}: {
  seed: number;
  amp?: number;
  solid: "top" | "bottom";
  color?: string;
  core?: boolean;
  width?: number;
  placement: "above" | "below";
  shadow?: boolean;
  style?: CSSProperties;
}) {
  const t = cachedTear(width, seed, amp, solid);
  return (
    <svg
      aria-hidden="true"
      viewBox={t.viewBox}
      preserveAspectRatio="none"
      style={{
        position: "absolute",
        left: 0,
        ...(placement === "above" ? { bottom: "100%", marginBottom: -1 } : { top: "100%", marginTop: -1 }),
        width: "100%",
        height: t.height,
        display: "block",
        zIndex: 3,
        pointerEvents: "none",
        overflow: "visible",
        filter: shadow ? EDGE_SHADOW : undefined,
        ...style,
      }}
    >
      {core && <path d={t.core} fill="#FFFFFF" />}
      {core && <path d={t.fibers} stroke="#FFFFFF" strokeWidth=".6" strokeLinecap="round" opacity=".9" fill="none" />}
      <path d={t.color} fill={color} />
    </svg>
  );
}

/**
 * Bande déchirée des deux côtés (bandeaux « Nouvel arrivage », réassurance).
 * Elle remplit son parent (qui fixe la taille, l'inclinaison et les marges) ; `width` et `height` ne servent
 * qu'à la géométrie de la déchirure (viewBox de la maquette : 438×46 mobile, 1520×56 desktop pour le bandeau
 * d'arrivage ; 418×66 et 1500×76 pour la réassurance).
 */
export function TornStrip({
  width,
  height,
  seed,
  amp = 3.2,
  color = "var(--primary)",
  coreColor = "#FFFFFF",
  children,
  contentStyle,
}: {
  width: number;
  height: number;
  seed: number;
  amp?: number;
  color?: string;
  /** Couleur de l'âme (papier qui dépasse) : blanche sur fond clair, `--primary-soft` sous un bandeau blanc. */
  coreColor?: string;
  children: ReactNode;
  contentStyle?: CSSProperties;
}) {
  const s = strip(width, height, seed, amp);
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox={s.viewBox}
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", filter: EDGE_SHADOW }}
      >
        <path d={s.core} fill={coreColor} />
        <path d={s.color} fill={color} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", ...contentStyle }}>{children}</div>
    </>
  );
}

export type ScrapTone = "new" | "low" | "pre" | "preOnGreen" | "reserved" | "price" | "promo";

const TONES: Record<ScrapTone, { bg: string; fg: string }> = {
  new: { bg: "var(--accent)", fg: "var(--text)" },
  low: { bg: "var(--urgency)", fg: "var(--text)" },
  pre: { bg: "var(--primary)", fg: "var(--text-on-primary)" },
  preOnGreen: { bg: "var(--primary-soft)", fg: "var(--primary)" },
  reserved: { bg: "var(--surface)", fg: "var(--text)" },
  price: { bg: "var(--surface)", fg: "var(--text)" },
  promo: { bg: "var(--primary-soft)", fg: "var(--primary)" },
};

/** Étiquette « bout de papier » : âme blanche + fond coloré, 6 formes de la maquette. */
export function Scrap({
  tone,
  variant = 0,
  rotate = -3,
  size = 10,
  children,
  style,
}: {
  tone: ScrapTone;
  variant?: number;
  rotate?: number;
  size?: number;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const shape = SCRAPS[((variant % SCRAPS.length) + SCRAPS.length) % SCRAPS.length];
  const { bg, fg } = TONES[tone];
  return (
    <span
      style={{
        position: "relative",
        display: "inline-flex",
        transform: `rotate(${rotate}deg)`,
        filter: "drop-shadow(0 1px .8px rgba(0,0,0,.35)) drop-shadow(0 3px 4px rgba(0,0,0,.12))",
        ...style,
      }}
    >
      <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: "#FFFFFF", clipPath: shape.outer }} />
      <span
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          padding: "6px 17px 6px 16px",
          background: bg,
          color: fg,
          clipPath: shape.inner,
          font: `800 ${size}px Inter, sans-serif`,
          fontFamily: "var(--font-inter), Inter, sans-serif",
          letterSpacing: ".03em",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
        }}
      >
        {children}
      </span>
    </span>
  );
}

/** Photo arrachée : rectangle aux 4 bords déchirés, fond `--primary-tint`, image en `multiply`. */
export function TornPhoto({
  src,
  alt,
  width,
  height,
  seed,
  rotate = -3,
  priority = false,
  padding = 10,
  tape,
}: {
  src: string | null;
  alt: string;
  width: number;
  height: number;
  seed: number;
  rotate?: number;
  priority?: boolean;
  padding?: number;
  /** Morceau d'adhésif posé sur le bord haut (largeur, position et inclinaison). */
  tape?: CSSProperties;
}) {
  const t = tornRect(width, height, seed);
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        transform: `rotate(${rotate}deg)`,
        filter: "drop-shadow(0 1px 1px rgba(0,0,0,.28)) drop-shadow(0 8px 14px rgba(0,0,0,.16))",
      }}
    >
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "#FFFFFF", clipPath: t.outer }} />
      <div style={{ position: "absolute", inset: 0, background: "var(--primary-tint)", clipPath: t.inner, overflow: "hidden" }}>
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt}
            width={width}
            height={height}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            style={{ width: "100%", height: "100%", objectFit: "contain", padding, display: "block", mixBlendMode: "multiply" }}
          />
        )}
      </div>
      {tape && <span aria-hidden="true" className="tape" style={tape} />}
    </div>
  );
}
