"use client";

/** Sélecteur de quantité « − N + » (zones tactiles de 44 px). */
export function QuantityPicker({
  value,
  min = 1,
  max,
  label,
  busy = false,
  onChange,
}: {
  value: number;
  min?: number;
  max: number;
  /** Nom de ce qu'on compte, lu par les lecteurs d'écran (« Campus, pointure 42 »). */
  label: string;
  busy?: boolean;
  onChange: (next: number) => void;
}) {
  const button = (disabled: boolean): React.CSSProperties => ({ width: 44, height: 44, border: 0, background: "transparent", font: "700 20px var(--font-body)", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.3 : 1 });
  return (
    <span role="group" aria-label={`Quantité : ${label}`} style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.16)", background: "var(--surface)", flex: "none", opacity: busy ? 0.6 : 1 }}>
      <button type="button" aria-label={`Une paire de moins : ${label}`} disabled={busy || value <= min} onClick={() => onChange(value - 1)} style={button(busy || value <= min)}>−</button>
      <span aria-live="polite" style={{ minWidth: 28, textAlign: "center", font: "700 16px var(--font-body)" }}>{value}</span>
      <button type="button" aria-label={`Une paire de plus : ${label}`} disabled={busy || value >= max} onClick={() => onChange(value + 1)} style={button(busy || value >= max)}>+</button>
    </span>
  );
}
