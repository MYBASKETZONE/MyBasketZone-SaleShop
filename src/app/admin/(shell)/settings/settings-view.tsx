"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { SettingsForm } from "@/db/queries/settings";
import { formatNational } from "@/lib/rules/phone";
import { DEFAULT_RULES, PAYMENT_TEXT_MAX, RULE_FIELDS, type RuleValues, validateShopForm } from "@/lib/rules/shop-settings";

import { saveRulesAction, saveShopAction } from "./actions";
import { BlockedSection, type BlockedRow, type SuspectRow } from "./blocked-section";
import { ReportMailSection, WordsSection } from "./list-sections";
import { TeamSection, type TeamRow } from "./team-section";
import "./settings.css";

type Section = "team" | "shop" | "rules" | "blocked" | "words" | "mail";
const SECTIONS: { id: Section; label: string }[] = [
  { id: "team", label: "Équipe" },
  { id: "shop", label: "Boutique" },
  { id: "rules", label: "Règles" },
  { id: "blocked", label: "Numéros bloqués" },
  { id: "words", label: "Mots interdits" },
  { id: "mail", label: "E-mail du rapport" },
];

type Feedback = { kind: "ok" | "error"; text: string } | null;

export type SettingsExtras = { team: TeamRow[]; selfId: string; blocked: BlockedRow[]; suspects: SuspectRow[] };

export function SettingsView({ initial, mailReady, extras }: { initial: SettingsForm; mailReady: boolean; extras: SettingsExtras }) {
  const [section, setSection] = useState<Section>("team");
  return (
    <div className="set">
      <p className="ov" style={{ margin: 0 }}>Administrateur</p>
      <div className="layout">
        <nav className="snav" aria-label="Sections des paramètres">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" className={section === s.id ? "on" : ""} aria-current={section === s.id ? "page" : undefined} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          {section === "team" && <TeamSection members={extras.team} selfId={extras.selfId} mailReady={mailReady} />}
          {section === "shop" && <ShopSection initial={initial} />}
          {section === "rules" && <RulesSection initial={initial} />}
          {section === "blocked" && <BlockedSection blocked={extras.blocked} suspects={extras.suspects} suspectAfter={initial.suspectAfterExpirations} />}
          {section === "words" && <WordsSection initial={initial.forbiddenWords} />}
          {section === "mail" && <ReportMailSection initial={initial.reportEmails} mailReady={mailReady} />}
        </div>
      </div>
    </div>
  );
}

function ShopSection({ initial }: { initial: SettingsForm }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const startWhatsapp = initial.whatsappE164 ? formatNational(initial.whatsappE164.replace(/^\+229/, "")) : "";
  const [whatsapp, setWhatsapp] = useState(startWhatsapp);
  const [payment, setPayment] = useState(initial.paymentInstructions ?? "");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const check = validateShopForm({ whatsapp, paymentInstructions: payment });
  const errors = check.ok ? {} : check.errors;
  const dirty = whatsapp !== startWhatsapp || payment !== (initial.paymentInstructions ?? "");

  function save() {
    setFeedback(null);
    setServerErrors({});
    start(async () => {
      const r = await saveShopAction({ whatsapp, paymentInstructions: payment });
      if (r.ok) {
        setFeedback({ kind: "ok", text: "Boutique enregistrée." });
        router.refresh();
      } else {
        setServerErrors(r.errors ?? {});
        setFeedback({ kind: "error", text: r.message });
      }
    });
  }

  const waError = errors.whatsapp ?? serverErrors.whatsapp;
  const payError = errors.paymentInstructions ?? serverErrors.paymentInstructions;
  return (
    <section className="card sec" style={{ padding: 22 }} aria-labelledby="set-shop">
      <h2 id="set-shop" className="h3">Boutique</h2>
      <div className="field narrow">
        <label className="lbl" htmlFor="s-wa">Numéro WhatsApp de la boutique</label>
        <input id="s-wa" className={`input${waError ? " err" : ""}`} inputMode="tel" autoComplete="off" value={whatsapp} placeholder="01 00 00 00 00" onChange={(e) => setWhatsapp(e.target.value)} aria-invalid={waError ? true : undefined} aria-describedby="s-wa-hint" />
        <span id="s-wa-hint" className={waError ? "err-t" : "hint"}>{waError ?? "Ouvert par le client avec sa référence de commande. Vide : les boutons WhatsApp du site sont masqués."}</span>
      </div>
      <div className="field">
        <label className="lbl" htmlFor="s-pay">Moyens de paiement</label>
        <textarea id="s-pay" className={`input${payError ? " err" : ""}`} value={payment} rows={5} maxLength={PAYMENT_TEXT_MAX + 200} placeholder="Ex. Mobile Money (MTN, Moov) : numéro, nom du compte…" onChange={(e) => setPayment(e.target.value)} aria-invalid={payError ? true : undefined} aria-describedby="s-pay-hint" style={{ minHeight: 110 }} />
        <span id="s-pay-hint" className={payError ? "err-t" : "hint"}>
          {payError ?? `Repris tel quel dans le message de réponse copié par l’équipe. Le montant n’y est jamais : il vient de la commande. ${payment.length} / ${PAYMENT_TEXT_MAX}`}
        </span>
      </div>
      <div className="bar">
        <button type="button" className="btn btn-primary" disabled={pending || !dirty || !check.ok} onClick={save}>{pending ? "…" : "Enregistrer"}</button>
        {dirty && <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => { setWhatsapp(startWhatsapp); setPayment(initial.paymentInstructions ?? ""); setFeedback(null); setServerErrors({}); }}>Annuler les modifications</button>}
        <span role="status" aria-live="polite" style={{ fontSize: 13, color: feedback?.kind === "error" ? "var(--danger)" : "var(--olive)", fontWeight: 500 }}>{feedback?.text}</span>
      </div>
    </section>
  );
}

function RulesSection({ initial }: { initial: SettingsForm }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const startValues: RuleValues = {
    reservationHours: initial.reservationHours,
    maxReservedPairsPerPhone: initial.maxReservedPairsPerPhone,
    maxOrdersPerDevice24h: initial.maxOrdersPerDevice24h,
    suspectAfterExpirations: initial.suspectAfterExpirations,
    lowStockThreshold: initial.lowStockThreshold,
  };
  const [values, setValues] = useState<RuleValues>(startValues);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const dirty = RULE_FIELDS.some((f) => values[f.key] !== startValues[f.key]);

  function save() {
    setFeedback(null);
    start(async () => {
      const r = await saveRulesAction(values);
      if (r.ok) {
        setFeedback({ kind: "ok", text: "Règles enregistrées. Elles s’appliquent aux nouvelles commandes." });
        router.refresh();
      } else setFeedback({ kind: "error", text: r.message });
    });
  }

  return (
    <section className="card sec" style={{ padding: "8px 22px 16px", gap: 0 }} aria-labelledby="set-rules">
      <div style={{ padding: "14px 0 6px", display: "flex", flexDirection: "column" }}>
        <h2 id="set-rules" className="h3">Règles de réservation et anti-abus</h2>
        <span className="muted" style={{ fontSize: 13 }}>Valeurs du cahier des charges par défaut. Un changement s’applique aux nouvelles commandes seulement.</span>
      </div>
      {RULE_FIELDS.map((f) => (
        <div key={f.key} className="rule-row">
          <span style={{ display: "flex", flexDirection: "column" }}>
            <strong id={`rule-${f.key}`} style={{ fontWeight: 600, fontSize: 14 }}>{f.label}</strong>
            <span className="faint" style={{ fontSize: 12 }}>{f.hint}</span>
          </span>
          <span className="num-step" role="group" aria-labelledby={`rule-${f.key}`}>
            <button type="button" disabled={values[f.key] <= f.min} aria-label={`Diminuer : ${f.label}`} onClick={() => setValues({ ...values, [f.key]: values[f.key] - 1 })}>−</button>
            <span aria-live="polite">{values[f.key]}{f.unit ? ` ${f.unit}` : ""}</span>
            <button type="button" disabled={values[f.key] >= f.max} aria-label={`Augmenter : ${f.label}`} onClick={() => setValues({ ...values, [f.key]: values[f.key] + 1 })}>+</button>
          </span>
        </div>
      ))}
      <div className="bar" style={{ paddingTop: 16, justifyContent: "space-between" }}>
        <span className="bar">
          <button type="button" className="btn btn-primary" disabled={pending || !dirty} onClick={save}>{pending ? "…" : "Enregistrer"}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setValues(DEFAULT_RULES)}>Revenir aux valeurs par défaut</button>
        </span>
        <span className="faint" style={{ fontSize: 12 }}>Heures de service : 8 h – 23 h, 7 jours sur 7.</span>
      </div>
      <div role="status" aria-live="polite" style={{ paddingTop: 8, fontSize: 13, color: feedback?.kind === "error" ? "var(--danger)" : "var(--olive)", fontWeight: 500 }}>{feedback?.text}</div>
    </section>
  );
}
