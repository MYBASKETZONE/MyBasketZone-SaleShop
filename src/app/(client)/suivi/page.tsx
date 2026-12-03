import type { Metadata } from "next";
import { Suspense } from "react";

import { LostLink } from "../_components/lost-link";
import { Star } from "../_components/logo";

export const metadata: Metadata = { title: "Suivre ma commande" };

export default function TrackingHome() {
  return (
    <div className="wrap" style={{ paddingTop: 28, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />Suivi de commande
        </span>
        <h1 className="f-disp page-title">Suivre ma commande</h1>
        <p style={{ color: "var(--text-2)", lineHeight: 1.5, maxWidth: 560 }}>
          Chaque commande a sa page de suivi, accessible uniquement avec son lien personnel. Il s’affiche à la réservation :
          gardez-le ou ajoutez-le à vos favoris.
        </p>
      </div>
      <Suspense fallback={<div className="skel" style={{ height: 180, maxWidth: 560 }} aria-hidden="true" />}>
        <LostLink title="Vous n’avez plus votre lien ?" text="Retrouvez-le dans votre conversation WhatsApp avec nous, ou demandez-le à l’équipe depuis le numéro utilisé pour la commande." />
      </Suspense>
    </div>
  );
}
