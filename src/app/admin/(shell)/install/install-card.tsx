"use client";

import Link from "next/link";
import { type ReactNode } from "react";

import { useInstall } from "../../_components/install-prompt";
import { Icon } from "../../_components/icons";

import "./install.css";

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="ios-step">
      <span className="ios-n" aria-hidden="true">{n}</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 0 }}>{children}</div>
    </li>
  );
}

/** Guide « Ajouter à l'écran d'accueil » (maquette mobile « Accès »). */
function IosGuide() {
  return (
    <section className="inst" aria-labelledby="inst-title">
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="ov">Étape 1 sur 2 · iPhone</span>
        <h2 id="inst-title" className="disp" style={{ margin: 0, fontSize: 24, lineHeight: "30px" }}>Ajoutez l’app à l’écran d’accueil</h2>
        <p style={{ margin: 0 }} className="muted">Sur iPhone, les alertes de nouvelle commande ne fonctionnent qu’une fois l’app installée. Ça prend 20 secondes.</p>
      </div>
      <ol className="card steps">
        <Step n={1}>
          <span>Touchez <strong>Partager</strong> dans la barre de Safari</span>
          <span className="demo demo-bar" aria-hidden="true">
            <span><svg className="i" viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5v10h14V11h-1" /></svg></span>
          </span>
        </Step>
        <Step n={2}>
          <span>Faites défiler et choisissez <strong>Sur l’écran d’accueil</strong></span>
          <span className="demo demo-row" aria-hidden="true">
            <span style={{ flex: 1, fontSize: 14 }}>Sur l’écran d’accueil</span>
            <svg className="i" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
          </span>
        </Step>
        <Step n={3}>
          <span>Touchez <strong>Ajouter</strong>, puis ouvrez l’app depuis l’icône</span>
          <span className="faint" style={{ fontSize: 12 }}>Elle s’ouvre en plein écran. Vous vous y reconnecterez une fois, puis activez les notifications.</span>
        </Step>
      </ol>
      <p className="info muted">
        <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></svg>
        <span>iOS 16.4 ou plus récent requis. Le bouton Partager se trouve en bas de l’écran, ou en haut sur iPad.</span>
      </p>
      <Link href="/admin" className="btn btn-ghost btn-lg">Plus tard</Link>
    </section>
  );
}

export function InstallCard() {
  const { platform, canPrompt, secure, install } = useInstall();
  if (platform === "checking") return null;
  if (platform === "ios") return <IosGuide />;

  const installed = platform === "installed";
  if (!installed && !secure) {
    return (
      <section className="inst card row" aria-labelledby="inst-title">
        <span className="ic-b" aria-hidden="true"><Icon name="close" /></span>
        <div style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", gap: 2 }}>
          <h2 id="inst-title" style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>Installation impossible depuis cette adresse</h2>
          <span className="faint" style={{ fontSize: 12 }}>
            L’app ne s’installe que depuis une adresse sécurisée (https://). Ouvrez le back-office depuis l’adresse officielle du site, pas depuis une adresse du réseau local (http://192…).
          </span>
        </div>
      </section>
    );
  }
  return (
    <section className="inst card row" aria-labelledby="inst-title">
      <span className="ic-b" aria-hidden="true"><Icon name={installed ? "check" : "plus"} /></span>
      <div style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", gap: 2 }}>
        <h2 id="inst-title" style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>
          {installed ? "L’app est installée sur cet appareil" : platform === "android" ? "Installer l’app sur le téléphone" : "Installer l’app sur l’ordinateur"}
        </h2>
        <span className="faint" style={{ fontSize: 12 }}>
          {installed
            ? "Ouvrez-la depuis son icône, comme une application."
            : canPrompt
              ? "Une icône « MBZ équipe » est ajoutée, sans passer par une boutique d’applications."
              : platform === "android"
                ? "Dans Chrome, ouvrez le menu ⋮ puis « Installer l’application » (ou « Ajouter à l’écran d’accueil »)."
                : "Icône d’installation dans la barre d’adresse de Chrome ou Edge."}
        </span>
      </div>
      {!installed && canPrompt && <button type="button" className="btn btn-primary" onClick={() => void install()}>Installer</button>}
    </section>
  );
}
