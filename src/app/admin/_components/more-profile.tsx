"use client";

import { useShell } from "./shell-context";

/** Carte profil de l'écran « Plus » : identité et thème (maquette mobile/Plus). */
export function MoreProfile({ initials, name, roleLabel }: { initials: string; name: string; roleLabel: string }) {
  const { theme, toggleTheme } = useShell();
  return (
    <div className="card" style={{ padding: 14, display: "flex", alignItems: "center", gap: 12 }}>
      <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--sunken)", border: "1px solid var(--line-2)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>
        {initials}
      </span>
      <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <strong style={{ fontWeight: 600 }}>{name}</strong>
        <span className="faint" style={{ fontSize: 13 }}>{roleLabel}</span>
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={toggleTheme} aria-pressed={theme === "ink"} style={{ height: 44 }}>
        {theme === "ink" ? "Thème Papier" : "Thème Encre"}
      </button>
    </div>
  );
}

/** Dernier élément de l'écran « Plus » (maquette mobile/Plus). */
export function MoreLogout() {
  const { logout } = useShell();
  return (
    <button type="button" className="btn btn-danger-ghost btn-lg" onClick={logout} style={{ minHeight: 48 }}>
      Se déconnecter
    </button>
  );
}
