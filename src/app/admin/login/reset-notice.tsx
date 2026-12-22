"use client";

import { useSearchParams } from "next/navigation";

/** Confirmation affichée après le choix d'un mot de passe (`/admin/login?reset=1`). */
export function ResetNotice() {
  if (useSearchParams().get("reset") !== "1") return null;
  return (
    <p role="status" className="login-alert" style={{ background: "var(--acid-tint)" }}>
      Mot de passe enregistré. Connectez-vous avec votre e-mail et votre nouveau mot de passe.
    </p>
  );
}
