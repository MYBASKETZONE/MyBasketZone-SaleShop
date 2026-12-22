"use client";

import { type FormEvent, useState } from "react";

import { authClient } from "@/lib/auth-client";
import { isEmail } from "@/lib/rules/settings-lists";

/** « Recevoir un lien » : la réponse est la même que l'adresse existe ou non (on ne révèle pas qui a un compte). */
export function ForgotForm() {
  const [mail, setMail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "sent" | "error">("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isEmail(mail) || state === "loading") return;
    setState("loading");
    try {
      const { error } = await authClient.requestPasswordReset({ email: mail.trim(), redirectTo: "/admin/reset-password" });
      setState(error && error.status === 429 ? "error" : "sent");
    } catch {
      setState("error");
    }
  }

  if (state === "sent") {
    return (
      <p role="status" className="login-alert" style={{ background: "var(--acid-tint)" }}>
        Si cette adresse correspond à un compte de l’équipe, un lien pour choisir un nouveau mot de passe vient d’être envoyé. Il est valable 24 heures.
      </p>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {state === "error" && <div role="alert" className="login-alert"><span>Envoi impossible pour le moment. Patientez un moment puis réessayez.</span></div>}
      <div>
        <label className="lbl" htmlFor="forgot-mail">E-mail</label>
        <input id="forgot-mail" className="input" type="email" inputMode="email" autoComplete="username" placeholder="prenom@mybasketzone.com" value={mail} onChange={(e) => setMail(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary btn-lg" disabled={state === "loading" || !isEmail(mail)} aria-busy={state === "loading"}>
        {state === "loading" ? "Envoi…" : "Recevoir un lien"}
      </button>
    </form>
  );
}
