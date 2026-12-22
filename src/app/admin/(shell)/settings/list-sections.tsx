"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { isEmail, MAX_WORD_LENGTH } from "@/lib/rules/settings-lists";

import { addForbiddenWordAction, addReportEmailAction, type ListResult, removeForbiddenWordAction, removeReportEmailAction } from "./actions";

/** « Mots interdits dans les avis » (maquette Paramètres) : puces, ajout par Entrée, enregistré tout de suite. */
export function WordsSection({ initial }: { initial: string[] }) {
  const [words, setWords] = useState(initial);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function apply(run: () => Promise<ListResult>, done: string) {
    setMessage(null);
    start(async () => {
      const r = await run();
      if (r.ok) {
        setWords(r.list);
        setMessage({ error: false, text: done });
      } else setMessage({ error: true, text: r.message });
    });
  }

  function add() {
    if (draft.trim() === "") return;
    apply(() => addForbiddenWordAction(draft), "Mot ajouté.");
    setDraft("");
  }

  return (
    <section className="card sec" style={{ padding: 22 }} aria-labelledby="set-words">
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h2 id="set-words" className="h3">Mots interdits dans les avis</h2>
        <span className="muted" style={{ fontSize: 13 }}>Un avis qui en contient passe en attente. Les liens et numéros de téléphone sont toujours filtrés.</span>
      </div>
      <ul className="chips-list">
        {words.map((w) => (
          <li key={w} className="chip">
            {w}
            <button type="button" aria-label={`Retirer ${w}`} disabled={pending} onClick={() => apply(() => removeForbiddenWordAction(w), "Mot retiré.")}>
              <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </li>
        ))}
        <li>
          <input className="input chip-input" aria-label="Nouveau mot" placeholder="Ajouter un mot puis Entrée" maxLength={MAX_WORD_LENGTH + 10} value={draft} disabled={pending}
            onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        </li>
      </ul>
      {words.length === 0 && <span className="faint" style={{ fontSize: 13 }}>Aucun mot interdit : seuls les liens et numéros sont filtrés.</span>}
      {message && <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 500, color: message.error ? "var(--danger)" : "var(--olive)" }}>{message.text}</span>}
    </section>
  );
}

/** « E-mail du rapport hebdomadaire » : destinataires du rapport du dimanche. */
export function ReportMailSection({ initial, mailReady }: { initial: string[]; mailReady: boolean }) {
  const [emails, setEmails] = useState(initial);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const invalid = !isEmail(draft);

  function apply(run: () => Promise<ListResult>, done: string) {
    setMessage(null);
    start(async () => {
      const r = await run();
      if (r.ok) {
        setEmails(r.list);
        setMessage({ error: false, text: done });
      } else setMessage({ error: true, text: r.message });
    });
  }

  return (
    <section className="card sec" style={{ padding: 22 }} aria-labelledby="set-mail">
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h2 id="set-mail" className="h3">E-mail du rapport hebdomadaire</h2>
        <span className="muted" style={{ fontSize: 13 }}>Envoyé chaque dimanche vers 20 h : ventes, CA, bénéfice, interrompues, annulations et remboursements, tendance.</span>
      </div>
      {!mailReady && (
        <p className="set-warn" role="note">
          L’envoi d’e-mails n’est pas encore branché sur ce serveur (variables <code>SMTP_*</code> manquantes) : les adresses sont enregistrées, mais rien ne part tant que ce n’est pas fait.
        </p>
      )}
      <ul className="mail-list">
        {emails.map((m) => (
          <li key={m} className="mail-row">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
            <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{m}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={pending || emails.length <= 1} onClick={() => apply(() => removeReportEmailAction(m), "Adresse retirée.")}>Retirer</button>
          </li>
        ))}
      </ul>
      {emails.length === 0 && <span className="faint" style={{ fontSize: 13 }}>Aucun destinataire : le rapport du dimanche ne sera pas envoyé.</span>}
      <form className="mail-add" onSubmit={(e) => { e.preventDefault(); if (!invalid) { apply(() => addReportEmailAction(draft), "Adresse ajoutée."); setDraft(""); } }}>
        <input className="input" type="email" inputMode="email" autoComplete="off" aria-label="Ajouter un destinataire" placeholder="adresse@exemple.com" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className="btn btn-secondary" disabled={pending || invalid}>Ajouter</button>
      </form>
      <Link href="/admin/reports" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }}>Voir l’aperçu du rapport →</Link>
      {message && <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 500, color: message.error ? "var(--danger)" : "var(--olive)" }}>{message.text}</span>}
    </section>
  );
}
