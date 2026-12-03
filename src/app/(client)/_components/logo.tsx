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

/** Logo de l'en-tête : étoile + MY BASKET ZONE. */
export function Wordmark({ size = 17, color = "var(--text)" }: { size?: number; color?: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color }}>
      <Star size={15} color={color} />
      <span className="f-lab" style={{ fontSize: 9, letterSpacing: ".3em", fontWeight: 500 }}>My</span>
      <span className="f-disp" style={{ fontSize: size, fontWeight: 900, letterSpacing: "-.07em", lineHeight: 1 }}>BASKET</span>
      <span className="f-lab" style={{ fontSize: 9, letterSpacing: ".3em", fontWeight: 500 }}>Zone</span>
    </span>
  );
}

/** Logo du pied de page (blanc sur vert). */
export function FooterLogo({ width = 170 }: { width?: number }) {
  return (
    <svg role="img" aria-label="Mybasketzone" width={width} height={Math.round(width*0.6118)} viewBox="0 0 360 220" style={{ flex: "none", overflow: "visible" }}><line x1="34" y1="34" x2="66" y2="18" stroke="#FFFFFF" strokeWidth="1"/><line x1="66" y1="18" x2="98" y2="40" stroke="#FFFFFF" strokeWidth="1"/><line x1="98" y1="40" x2="80" y2="62" stroke="#FFFFFF" strokeWidth="1"/><circle cx="34" cy="34" r="2.6" fill="#FFFFFF"/><circle cx="66" cy="18" r="2.6" fill="#FFFFFF"/><circle cx="98" cy="40" r="2.6" fill="#FFFFFF"/><circle cx="80" cy="62" r="2.6" fill="#FFFFFF"/><line x1="292" y1="184" x2="318" y2="168" stroke="#FFFFFF" strokeWidth="1"/><line x1="318" y1="168" x2="340" y2="192" stroke="#FFFFFF" strokeWidth="1"/><circle cx="292" cy="184" r="2.2" fill="#FFFFFF"/><circle cx="318" cy="168" r="2.2" fill="#FFFFFF"/><circle cx="340" cy="192" r="2.2" fill="#FFFFFF"/><path d="M26 128 C30 176 150 196 250 178 C320 165 352 126 336 98 C326 80 300 74 276 78" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round"/><text x="180" y="62" textAnchor="middle" style={{ fontFamily: "var(--font-montserrat), Montserrat, system-ui, sans-serif" }} fontWeight="300" fontSize="19" letterSpacing="15" fill="#FFFFFF">MY</text><text x="66" y="124" textAnchor="middle" transform="rotate(-3 66 102)" style={{ fontFamily: "var(--font-unbounded), Unbounded, system-ui, sans-serif" }} fontWeight="900" fontSize="64" fill="#FFFFFF" stroke="var(--primary)" strokeWidth="7" paintOrder="stroke" strokeLinejoin="round">B</text><text x="112" y="121" textAnchor="middle" transform="rotate(2 112 99)" style={{ fontFamily: "var(--font-unbounded), Unbounded, system-ui, sans-serif" }} fontWeight="900" fontSize="64" fill="#FFFFFF" stroke="var(--primary)" strokeWidth="7" paintOrder="stroke" strokeLinejoin="round">A</text><text x="157" y="125" textAnchor="middle" transform="rotate(-2 157 103)" style={{ fontFamily: "var(--font-unbounded), Unbounded, system-ui, sans-serif" }} fontWeight="900" fontSize="64" fill="#FFFFFF" stroke="var(--primary)" strokeWidth="7" paintOrder="stroke" strokeLinejoin="round">S</text><text x="203" y="122" textAnchor="middle" transform="rotate(3 203 100)" style={{ fontFamily: "var(--font-unbounded), Unbounded, system-ui, sans-serif" }} fontWeight="900" fontSize="64" fill="#FFFFFF" stroke="var(--primary)" strokeWidth="7" paintOrder="stroke" strokeLinejoin="round">K</text><text x="248" y="124" textAnchor="middle" transform="rotate(-2 248 102)" style={{ fontFamily: "var(--font-unbounded), Unbounded, system-ui, sans-serif" }} fontWeight="900" fontSize="64" fill="#FFFFFF" stroke="var(--primary)" strokeWidth="7" paintOrder="stroke" strokeLinejoin="round">E</text><text x="292" y="121" textAnchor="middle" transform="rotate(2 292 99)" style={{ fontFamily: "var(--font-unbounded), Unbounded, system-ui, sans-serif" }} fontWeight="900" fontSize="64" fill="#FFFFFF" stroke="var(--primary)" strokeWidth="7" paintOrder="stroke" strokeLinejoin="round">T</text><text x="186" y="172" textAnchor="middle" style={{ fontFamily: "var(--font-montserrat), Montserrat, system-ui, sans-serif" }} fontWeight="300" fontSize="19" letterSpacing="15" fill="#FFFFFF">ZONE</text><path d="M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z" fill="#FFFFFF" transform="translate(318 34) scale(1.25)"/><path d="M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z" fill="#FFFFFF" transform="translate(20 150) scale(.55)"/></svg>
  );
}
