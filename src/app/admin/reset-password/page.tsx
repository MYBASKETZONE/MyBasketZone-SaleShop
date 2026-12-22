import type { Metadata } from "next";
import { Suspense } from "react";

import "../login/login.css";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choisir un mot de passe" };

export default function Page() {
  return (
    <div className="root t-paper login">
      <main className="login-formside">
        <div className="login-form">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="ov">Mybasketzone · Équipe</span>
            <h1 className="disp" style={{ margin: 0, fontSize: 26, lineHeight: "32px" }}>Choisir un mot de passe</h1>
            <p className="muted" style={{ margin: 0 }}>Ce mot de passe vous servira à vous connecter avec votre e-mail.</p>
          </div>
          <Suspense fallback={null}>
            <ResetForm />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
