"use client";

import { useState, useSyncExternalStore } from "react";

import { IconCheck, IconCopy, IconLink } from "./icons";

const noopSubscribe = () => () => {};

/** Lien de suivi : adresse abrégée à l'écran, copie de l'adresse complète au clic. */
export function CopyLink({ path, label }: { path: string; label: string }) {
  const [copied, setCopied] = useState(false);
  // Le domaine n'est connu que dans le navigateur (le site peut tourner sous plusieurs adresses).
  const host = useSyncExternalStore(noopSubscribe, () => window.location.host, () => "");
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* presse-papiers refusé : le lien reste ouvrable avec le bouton voisin */
    }
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 6px 6px 14px", borderRadius: 16, background: "var(--bg)", minHeight: 52 }}>
      <IconLink size={18} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14.5 }}>{host}{label}</span>
      <button type="button" onClick={copy} aria-label={copied ? "Lien copié" : "Copier le lien de suivi"} style={{ width: 44, height: 44, border: 0, borderRadius: 12, background: "transparent", cursor: "pointer", display: "grid", placeItems: "center" }}>
        {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
      </button>
      <span className="sr" role="status">{copied ? "Lien copié" : ""}</span>
    </div>
  );
}
