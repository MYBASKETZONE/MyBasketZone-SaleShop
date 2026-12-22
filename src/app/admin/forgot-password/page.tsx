import type { Metadata } from "next";
import Link from "next/link";

import { isMailConfigured } from "@/lib/mail";
import { LOGIN_HREF } from "@/lib/rules/admin-nav";

import { Icon } from "../_components/icons";
import "../login/login.css";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Mot de passe oublié" };

/**
 * « Recevoir un lien » (maquette Connexion / Accès). Sans SMTP configuré sur le serveur, on renvoie vers l'administrateur
 * au lieu de promettre un e-mail qui ne partira pas.
 */
export default function Page() {
  const ready = isMailConfigured();
  return (
    <div className="root t-paper login">
      <main className="login-formside">
        <div className="login-form">
          <Link className="btn btn-ghost btn-sm" href={LOGIN_HREF} style={{ alignSelf: "flex-start", marginLeft: -12 }}>
            <Icon name="back" small />
            Connexion
          </Link>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="ov">Mot de passe oublié</span>
            <h1 className="disp" style={{ margin: 0, fontSize: 26, lineHeight: "32px" }}>{ready ? "Recevoir un lien" : "Pas encore disponible"}</h1>
            <p className="muted" style={{ margin: 0 }}>
              {ready
                ? "Saisissez l’e-mail de votre compte : nous vous envoyons un lien pour choisir un nouveau mot de passe."
                : "Le lien de réinitialisation par e-mail n’est pas encore en service. Demandez à l’administrateur de réinitialiser votre accès."}
            </p>
          </div>
          {ready && <ForgotForm />}
        </div>
      </main>
    </div>
  );
}
