import type { Metadata } from "next";
import { Suspense } from "react";

import { LogoMark } from "../_components/icons";
import { LoginForm } from "./login-form";
import { ResetNotice } from "./reset-notice";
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
        <span className="login-foot">Installable sur ordinateur et téléphone · iOS 16.4+ et Android</span>
      </section>
      <main className="login-formside">
        <div className="login-stack">
          <Suspense fallback={null}><ResetNotice /></Suspense>
          <LoginForm />
        </div>
      </main>
    </div>
  );
}
