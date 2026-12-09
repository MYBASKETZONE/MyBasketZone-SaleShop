"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";
import { FORGOT_PASSWORD_HREF } from "@/lib/rules/admin-nav";
import { validateLogin } from "@/lib/rules/login-validation";

import { Icon } from "../_components/icons";
import { afterLoginPath } from "../_components/install-prompt";

type Failure = "credentials" | "rate" | "network" | null;

const failureText: Record<Exclude<Failure, null>, string> = {
  credentials: "E-mail ou mot de passe incorrect.",
  rate: "Trop d’essais. Patientez un moment avant de réessayer.",
  network: "Connexion impossible pour le moment. Vérifiez votre réseau et réessayez.",
};

export function LoginForm() {
  const router = useRouter();
  const mailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [mail, setMail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [tried, setTried] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);

  const errors = tried ? validateLogin(mail, password) : { mail: "", password: "" };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setTried(true);
    const problems = validateLogin(mail, password);
    if (problems.mail || problems.password) {
      (problems.mail ? mailRef : passwordRef).current?.focus();
      return;
    }
    setLoading(true);
    setFailure(null);
    try {
      const { error } = await authClient.signIn.email({ email: mail.trim(), password });
      if (error) {
        setFailure(error.status === 429 ? "rate" : error.status && error.status >= 500 ? "network" : "credentials");
        setLoading(false);
        return;
      }
      router.replace(afterLoginPath());
      router.refresh();
    } catch {
      setFailure("network");
      setLoading(false);
    }
  }

  const forgot = (
    <Link className="link" href={FORGOT_PASSWORD_HREF} style={{ fontSize: 13 }}>
      Mot de passe oublié ?
    </Link>
  );

  return (
    <form className="login-form" onSubmit={onSubmit} noValidate>
      {/* En-tête desktop */}
      <div className="only-d login-head-d">
        <span className="ov">Connexion</span>
        <h2 className="disp" style={{ margin: 0, fontSize: 28, lineHeight: "34px" }}>Bon retour</h2>
      </div>

      {/* En-tête mobile */}
      <div className="only-m login-head-m">
        <span style={{ width: 56, height: 56, borderRadius: 16, background: "#111111", border: "1px solid var(--line-2)", color: "#D4FF3A", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M12 1c.6 6.4 4.6 10.4 11 11-6.4.6-10.4 4.6-11 11-.6-6.4-4.6-10.4-11-11C7.4 11.4 11.4 7.4 12 1z" />
          </svg>
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="ov">Mybasketzone · Équipe</span>
          <h1 className="disp" style={{ margin: 0, fontSize: 30, lineHeight: "36px" }}>Connexion</h1>
          <p className="muted" style={{ margin: 0 }}>Espace réservé au personnel. Les clients commandent sur mybasketzone.com.</p>
        </div>
      </div>

      {failure && (
        <div role="alert" className="login-alert">
          <span style={{ color: "var(--danger)", display: "inline-flex" }}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17.5v.01" /></svg>
          </span>
          <span>{failureText[failure]}</span>
        </div>
      )}

      <div className="login-fields">
        <div>
          <label className="lbl" htmlFor="login-mail">E-mail</label>
          <input
            id="login-mail"
            ref={mailRef}
            className={`input${errors.mail ? " err" : ""}`}
            type="email"
            inputMode="email"
            autoComplete="username"
            placeholder="prenom@mybasketzone.com"
            value={mail}
            onChange={(e) => setMail(e.target.value)}
            aria-invalid={errors.mail ? true : undefined}
            aria-describedby={errors.mail ? "login-mail-err" : undefined}
          />
          {errors.mail && <span id="login-mail-err" className="err-t">{errors.mail}</span>}
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <label className="lbl" htmlFor="login-pw">Mot de passe</label>
            <span className="only-d">{forgot}</span>
          </div>
          <div style={{ position: "relative" }}>
            <input
              id="login-pw"
              ref={passwordRef}
              className={`input${errors.password ? " err" : ""}`}
              type={show ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setFailure(null);
              }}
              style={{ paddingRight: 56 }}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? "login-pw-err" : undefined}
            />
            <button type="button" className="btn btn-ghost btn-sm btn-icon login-eye" onClick={() => setShow(!show)} aria-label="Afficher le mot de passe" aria-pressed={show}>
              <Icon name="eye" />
            </button>
          </div>
          {errors.password && <span id="login-pw-err" className="err-t">{errors.password}</span>}
        </div>

        <div className="only-m login-forgot-m">
          <Link className="link" href={FORGOT_PASSWORD_HREF}>Mot de passe oublié ?</Link>
        </div>
      </div>

      <div className="login-actions">
        <button type="submit" className="btn btn-primary btn-lg" disabled={loading} aria-busy={loading}>
          {loading && <span className="login-spin" aria-hidden="true" />}
          {loading ? "Connexion…" : "Se connecter"}
        </button>
        <p className="faint only-d login-note login-note-d">Pas d’accès ? Demandez une invitation à l’administrateur.</p>
        <p className="faint only-m login-note login-note-m">Pas encore d’accès ? Demandez une invitation à l’administrateur.</p>
      </div>
    </form>
  );
}
