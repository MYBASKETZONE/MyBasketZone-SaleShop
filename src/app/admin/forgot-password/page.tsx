import type { Metadata } from "next";
import Link from "next/link";

import { LOGIN_HREF } from "@/lib/rules/admin-nav";

import { Icon } from "../_components/icons";
import "../login/login.css";

export const metadata: Metadata = { title: "Mot de passe oublié" };

/**
 * Provisoire : l'écran « Recevoir un lien » de la maquette (desktop/Connexion, mobile/Acces) suppose
 * un service d'envoi d'e-mails, pas encore choisi. En attendant, on renvoie vers l'administrateur.
 */
export default function Page() {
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
            <h1 className="disp" style={{ margin: 0, fontSize: 26, lineHeight: "32px" }}>Pas encore disponible</h1>
            <p className="muted" style={{ margin: 0 }}>
              Le lien de réinitialisation par e-mail n’est pas encore en service. Demandez à l’administrateur de réinitialiser votre accès.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
