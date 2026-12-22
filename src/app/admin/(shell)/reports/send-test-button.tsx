"use client";

import { useState, useTransition } from "react";

import { sendTestReportAction } from "./actions";

export function SendTestButton({ disabled }: { disabled?: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <span className="rep-test">
      <button type="button" className="btn btn-secondary btn-sm" disabled={pending || disabled} onClick={() => { setResult(null); start(async () => setResult(await sendTestReportAction())); }}>
        {pending ? "Envoi…" : "Envoyer un test"}
      </button>
      <span role="status" aria-live="polite" style={{ fontSize: 13, color: result && !result.ok ? "var(--danger)" : "var(--olive)", fontWeight: 500 }}>{result?.message}</span>
    </span>
  );
}
