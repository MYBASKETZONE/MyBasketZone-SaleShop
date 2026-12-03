import type { Metadata } from "next";

import { LogoMark } from "../_components/icons";
import { LoginForm } from "./login-form";
import "./login.css";

export const metadata: Metadata = { title: "Connexion" };

/** Connexion du personnel — fidèle à docs/design/desktop/Connexion.dc.html et mobile/Acces.dc.html. */
export default function Page() {
  return (
    <div className="root t-paper login">
      <section className="login-brand" aria-label="Mybasketzone">
        <div className="login-mark">
          <span className="login-mark-box"><LogoMark size={24} /></span>
          <span className="login-wordmark">
            <span className="a">MY</span>
            <span className="b">BASKET</span>
            <span className="a">ZONE</span>
          </span>
        </div>
        <div className="login-pitch">
          <span className="over">Espace équipe</span>
          <h1>Commandes, stock et ventes au même endroit.</h1>
          <p>Réservé au personnel. Les clients commandent sur mybasketzone.com.</p>
        </div>
        <svg className="login-star" viewBox="0 0 24 24" width="420" height="420" fill="none" stroke="#2C2B28" strokeWidth=".25" aria-hidden="true" focusable="false">
          <path d="M12 1c.6 6.4 4.6 10.4 11 11-6.4.6-10.4 4.6-11 11-.6-6.4-4.6-10.4-11-11C7.4 11.4 11.4 7.4 12 1z" />
        </svg>
        <span className="login-foot">Installable sur ordinateur et téléphone · iOS 16.4+ et Android</span>
      </section>
      <main className="login-formside">
        <LoginForm />
      </main>
    </div>
  );
}
