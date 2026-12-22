"use client";

import { useState, useTransition } from "react";

import type { StaffRole } from "@/db/schema/enums";
import { roleLabels } from "@/lib/rules/permissions";
import { isEmail } from "@/lib/rules/settings-lists";
import { initials, statusLabels, type MemberStatus } from "@/lib/rules/team";

import { changeRoleAction, inviteMemberAction, resendInviteAction, setActiveAction, type TeamActionResult } from "./team-actions";

export type TeamRow = { id: string; name: string; email: string; role: StaffRole; status: MemberStatus; activity: string };

const ROLES: StaffRole[] = ["admin", "flow", "accounting"];
const BADGE: Record<MemberStatus, string> = { active: "badge st-payee", disabled: "badge", invited: "badge st-attente" };

/** « Équipe » (maquette Paramètres) : inviter par e-mail, changer le rôle, désactiver / réactiver. Réservé à l'Administrateur. */
export function TeamSection({ members, selfId, mailReady }: { members: TeamRow[]; selfId: string; mailReady: boolean }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("flow");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function run(action: () => Promise<TeamActionResult>, after?: () => void) {
    setMessage(null);
    start(async () => {
      const r = await action();
      setMessage({ error: !r.ok, text: r.message });
      if (r.ok) after?.();
    });
  }

  const invalid = !isEmail(email);
  return (
    <section className="card sec" style={{ padding: 22 }} aria-labelledby="set-team">
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h2 id="set-team" className="h3">Équipe</h2>
        <span className="muted" style={{ fontSize: 13 }}>Chaque membre se connecte avec son e-mail. Un élément interdit à son rôle lui est masqué.</span>
      </div>
      {!mailReady && (
        <p className="set-warn" role="note">L’envoi d’e-mails n’est pas encore branché (variables <code>SMTP_*</code>) : les invitations ne peuvent pas partir.</p>
      )}
      <form className="team-invite" onSubmit={(e) => { e.preventDefault(); if (!invalid) run(() => inviteMemberAction(email, role), () => setEmail("")); }}>
        <input className="input" type="email" inputMode="email" autoComplete="off" aria-label="E-mail du nouveau membre" placeholder="E-mail du nouveau membre" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select className="input" aria-label="Rôle du nouveau membre" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
          {ROLES.map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}
        </select>
        <button type="submit" className="btn btn-primary" disabled={pending || invalid || !mailReady}>Inviter</button>
      </form>
      {message && <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 500, color: message.error ? "var(--danger)" : "var(--olive)" }}>{message.text}</span>}

      <ul className="team-list">
        {members.map((m) => {
          const self = m.id === selfId;
          return (
            <li key={m.id} className={`team-row${m.status === "disabled" ? " off" : ""}`}>
              <span className="team-who">
                <span className="team-ini" aria-hidden="true">{initials(m.name)}</span>
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <strong style={{ fontWeight: 600 }}>{m.name}</strong>
                  <span className="faint" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{m.email}</span>
                </span>
              </span>
              <select className="input team-role" aria-label={`Rôle de ${m.name}`} value={m.role} disabled={self || pending} onChange={(e) => run(() => changeRoleAction(m.id, e.target.value))}>
                {ROLES.map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}
              </select>
              <span className="team-status"><span className={BADGE[m.status]}>{statusLabels[m.status]}</span></span>
              <span className="muted team-last">{m.activity}</span>
              <span className="team-act">
                {self ? (
                  <span className="faint" style={{ fontSize: 12 }}>Vous</span>
                ) : (
                  <>
                    {m.status === "invited" && <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(() => resendInviteAction(m.id))}>Renvoyer</button>}
                    {m.status === "disabled" ? (
                      <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => run(() => setActiveAction(m.id, true))}>Réactiver</button>
                    ) : (
                      <button type="button" className="btn btn-secondary btn-sm team-off" disabled={pending} onClick={() => run(() => setActiveAction(m.id, false))}>Désactiver</button>
                    )}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
