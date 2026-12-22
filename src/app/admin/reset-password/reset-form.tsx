"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { authClient } from "@/lib/auth-client";
import { LOGIN_HREF } from "@/lib/rules/admin-nav";

import { Icon } from "../_components/icons";

const MIN = 10;

/** Choix du mot de passe : invitation d'un nouveau membre ou « mot de passe oublié » (lien à usage unique, valable 24 h). */
export function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const invited = params.get("invited") === "1";
  const expired = params.get("error") !== null || !token;
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || !token) return;
    if (password.length < MIN) return setError(`Le mot de passe doit faire au moins ${MIN} caractères.`);
    if (password !== again) return setError("Les deux mots de passe ne sont pas identiques.");
    setLoading(true);
    setError("");
    try {
      const { error: failure } = await authClient.resetPassword({ newPassword: password, token });
      if (failure) {
        setError(failure.status === 400 ? "Ce lien a expiré ou a déjà servi. Demandez-en un nouveau." : "Impossible d’enregistrer le mot de passe pour le moment.");
        setLoading(false);
        return;
      }
      router.replace(`${LOGIN_HREF}?reset=1`);
    } catch {
      setError("Connexion impossible pour le moment. Vérifiez votre réseau et réessayez.");
      setLoading(false);
    }
  }

  if (expired) {
    return (
      <>
        <p role="alert" className="login-alert">Ce lien n’est plus valable (expiré ou déjà utilisé).</p>
        <Link className="btn btn-primary btn-lg" href="/admin/forgot-password">Recevoir un nouveau lien</Link>
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Pour une invitation, demandez à l’administrateur de la renvoyer.</p>
      </>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {error && <div role="alert" className="login-alert"><span>{error}</span></div>}
      <div>
        <label className="lbl" htmlFor="reset-pw">Nouveau mot de passe</label>
        <div style={{ position: "relative" }}>
          <input id="reset-pw" className="input" type={show ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ paddingRight: 56 }} aria-describedby="reset-hint" />
          <button type="button" className="btn btn-ghost btn-sm btn-icon login-eye" onClick={() => setShow(!show)} aria-label="Afficher le mot de passe" aria-pressed={show}><Icon name="eye" /></button>
        </div>
        <span id="reset-hint" className="hint">Au moins {MIN} caractères.</span>
      </div>
      <div>
        <label className="lbl" htmlFor="reset-again">Confirmer le mot de passe</label>
        <input id="reset-again" className="input" type={show ? "text" : "password"} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary btn-lg" disabled={loading} aria-busy={loading}>{loading ? "Enregistrement…" : invited ? "Créer mon accès" : "Enregistrer le mot de passe"}</button>
    </form>
  );
}
