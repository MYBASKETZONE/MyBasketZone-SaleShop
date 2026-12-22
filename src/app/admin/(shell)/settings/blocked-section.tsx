"use client";

import { useState, useTransition } from "react";

import { blockNumberAction, type BlockedActionResult, unblockNumberAction } from "./blocked-actions";

export type BlockedRow = { id: string; phone: string; reason: string; when: string };
export type SuspectRow = { id: string; phone: string; expired: number };

/** « Numéros bloqués » (maquette Paramètres) : bloquer, signalés à bloquer, débloquer (motif obligatoire). Administrateur. */
export function BlockedSection({ blocked, suspects, suspectAfter }: { blocked: BlockedRow[]; suspects: SuspectRow[]; suspectAfter: number }) {
  const [phone, setPhone] = useState("");
  const [why, setWhy] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [blockingSuspect, setBlockingSuspect] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function run(action: () => Promise<BlockedActionResult>, after?: () => void) {
    setMessage(null);
    start(async () => {
      const r = await action();
      setMessage({ error: !r.ok, text: r.message });
      if (r.ok) after?.();
    });
  }
  const reset = () => { setAsking(null); setBlockingSuspect(null); setReason(""); };

  return (
    <section className="card sec" style={{ padding: 22 }} aria-labelledby="set-blocked">
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h2 id="set-blocked" className="h3">Numéros bloqués</h2>
        <span className="muted" style={{ fontSize: 13 }}>Un numéro bloqué ne peut plus réserver. Un numéro est signalé après {suspectAfter} réservations expirées ; vous décidez de le bloquer.</span>
      </div>

      <form className="blk-add" onSubmit={(e) => { e.preventDefault(); run(() => blockNumberAction(phone, why), () => { setPhone(""); setWhy(""); }); }}>
        <input className="input" inputMode="tel" aria-label="Numéro à bloquer" placeholder="+229 01 …" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <input className="input" aria-label="Motif" placeholder="Motif (obligatoire)" value={why} maxLength={220} onChange={(e) => setWhy(e.target.value)} />
        <button type="submit" className="btn btn-danger" disabled={pending || phone.trim() === "" || why.trim() === ""}>Bloquer</button>
      </form>
      {message && <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 500, color: message.error ? "var(--danger)" : "var(--olive)" }}>{message.text}</span>}

      {suspects.length > 0 && (
        <div className="blk-group">
          <strong style={{ fontSize: 14 }}>Numéros signalés ({suspects.length})</strong>
          {suspects.map((s) => (
            <div key={s.id} className="blk-row">
              <div className="blk-line">
                <span style={{ flex: 1, display: "flex", flexDirection: "column" }}><strong style={{ fontWeight: 600 }}>{s.phone}</strong><span className="faint" style={{ fontSize: 12 }}>{s.expired} réservations expirées</span></span>
                {blockingSuspect !== s.id && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { reset(); setBlockingSuspect(s.id); }}>Bloquer…</button>}
              </div>
              {blockingSuspect === s.id && (
                <div className="blk-pop">
                  <input className="input" aria-label="Motif du blocage" placeholder="Motif du blocage (obligatoire)" value={reason} maxLength={220} onChange={(e) => setReason(e.target.value)} />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Retour</button>
                  <button type="button" className="btn btn-danger btn-sm" disabled={pending || reason.trim() === ""} onClick={() => run(() => blockNumberAction(s.phone, reason), reset)}>Bloquer</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="blk-group">
        {blocked.map((b) => (
          <div key={b.id} className="blk-row">
            <div className="blk-line">
              <span className="blk-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></svg>
              </span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}><strong style={{ fontWeight: 600 }}>{b.phone}</strong><span className="faint" style={{ fontSize: 12 }}>{b.reason} · {b.when}</span></span>
              {asking !== b.id && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { reset(); setAsking(b.id); }}>Débloquer…</button>}
            </div>
            {asking === b.id && (
              <div className="blk-pop">
                <input className="input" aria-label="Motif du déblocage" placeholder="Motif du déblocage (obligatoire)" value={reason} maxLength={220} onChange={(e) => setReason(e.target.value)} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Retour</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={pending || reason.trim() === ""} onClick={() => run(() => unblockNumberAction(b.id, reason), reset)}>Débloquer</button>
              </div>
            )}
          </div>
        ))}
        {blocked.length === 0 && <div className="muted" style={{ padding: 24, textAlign: "center" }}>Aucun numéro bloqué.</div>}
      </div>
    </section>
  );
}
