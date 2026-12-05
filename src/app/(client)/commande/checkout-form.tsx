"use client";

import { createContext, type ReactNode, useActionState, useContext } from "react";
import { useFormStatus } from "react-dom";

import { IconTruck, IconWarning, IconWhatsApp } from "../_components/icons";

import { type PlaceOrderState, placeOrderAction } from "./actions";

const Ctx = createContext<PlaceOrderState>({});
const FORM_ID = "checkout-form";

/** Formulaire de commande : l'action serveur réserve les paires puis redirige vers la confirmation. */
export function CheckoutForm({ children, lot }: { children: ReactNode; lot?: string }) {
  const [state, action] = useActionState(placeOrderAction, {});
  return (
    <Ctx.Provider value={state}>
      <form id={FORM_ID} action={action} noValidate>
        {lot && <input type="hidden" name="lot" value={lot} />}
        {children}
      </form>
    </Ctx.Provider>
  );
}

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" style={{ display: "flex", gap: 8, alignItems: "flex-start", color: "var(--error)", font: "600 13.5px var(--font-body)", marginTop: 6 }}>
      <IconWarning size={16} />
      {children}
    </p>
  );
}

/** Prénom, nom et numéro WhatsApp. Pas de zone de livraison (decisions.md §1). */
export function CheckoutFields() {
  const state = useContext(Ctx);
  const e = state.errors ?? {};
  const v = state.values;
  const bad = (k: keyof typeof e) => (e[k] ? { "aria-invalid": true, "aria-describedby": `err-${k}` } : {});
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="two-cols">
        <div>
          <label htmlFor="firstName" className="flabel" style={{ display: "block" }}>Prénom</label>
          <input id="firstName" name="firstName" className="input2" autoComplete="given-name" placeholder="Ex. Afi" defaultValue={v?.firstName} maxLength={80} {...bad("firstName")} />
          <FieldError id="err-firstName">{e.firstName}</FieldError>
        </div>
        <div>
          <label htmlFor="lastName" className="flabel" style={{ display: "block" }}>Nom</label>
          <input id="lastName" name="lastName" className="input2" autoComplete="family-name" placeholder="Ex. Kpodo" defaultValue={v?.lastName} maxLength={80} {...bad("lastName")} />
          <FieldError id="err-lastName">{e.lastName}</FieldError>
        </div>
      </div>
      <div>
        <label htmlFor="phone" className="flabel" style={{ display: "block" }}>Numéro WhatsApp</label>
        <div style={{ display: "flex", gap: 8 }}>
          <span className="input2" aria-hidden="true" style={{ width: 84, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", font: "600 16px var(--font-body)" }}>+229</span>
          <input id="phone" name="phone" className="input2" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="01 00 00 00 00" defaultValue={v?.phone} {...bad("phone")} />
        </div>
        <p style={{ fontSize: 13, color: "var(--text-2)", marginTop: 6 }}>Envoyez ensuite le message depuis ce même numéro.</p>
        <FieldError id="err-phone">{e.phone}</FieldError>
      </div>
      <p style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.45 }}>
        <IconTruck size={18} />
        La livraison (lieu, délai, frais) se convient ensuite directement avec l’équipe sur WhatsApp.
      </p>
    </div>
  );
}

/**
 * Précommande : le client accepte les conditions avant de valider (CdC §4.3). Le texte détaillé est défini dans les CGV
 * (page à venir) ; ici le rappel des deux points qui comptent.
 */
export function PreorderTerms() {
  const { termsError } = useContext(Ctx);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "14px 16px", borderRadius: 18, background: "var(--primary-tint)", cursor: "pointer", lineHeight: 1.45 }}>
        <input type="checkbox" name="acceptTerms" aria-invalid={termsError ? true : undefined} aria-describedby={termsError ? "err-terms" : undefined} style={{ width: 22, height: 22, flex: "none", marginTop: 1, accentColor: "var(--primary)" }} />
        <span style={{ fontSize: 14 }}>
          <strong>J’accepte les conditions de précommande.</strong> La paire est commandée au fournisseur après la fin de la campagne et arrive ensuite en boutique. Un éventuel échange à l’arrivage se règle avec l’équipe sur WhatsApp.
        </span>
      </label>
      <a href="/cgv#precommande" target="_blank" rel="noopener" className="ulink" style={{ alignSelf: "flex-start", fontSize: 13.5, minHeight: 32 }}>Lire les conditions de précommande</a>
      <FieldError id="err-terms">{termsError}</FieldError>
    </div>
  );
}

/** Message général : limite d'appareil, pointure prise entre-temps, erreur réseau. */
export function CheckoutMessage() {
  const { message } = useContext(Ctx);
  if (!message) return null;
  return (
    <div role="alert" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 16px", borderRadius: 16, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
      <IconWarning size={18} />
      {message}
    </div>
  );
}

export function CheckoutSubmit() {
  const { pending } = useFormStatus();
  return (
    <>
    <button type="submit" className="btn btn-wa" disabled={pending} style={{ width: "100%", minHeight: 58 }}>
      <IconWhatsApp size={20} />
      {pending ? "Réservation en cours…" : "Réserver et ouvrir WhatsApp"}
    </button>
    <p style={{ textAlign: "center", fontSize: 12.5, color: "var(--text-2)", marginTop: 8 }}>
      En réservant, vous acceptez les <a href="/cgv" target="_blank" rel="noopener" className="ulink">conditions de vente</a>.
    </p>
    </>
  );
}
