"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { addDays, dayKey, type PeriodId, resolvePeriod } from "@/lib/rules/stats";

type Props = {
  current: PeriodId;
  fromKey: string;
  toKey: string;
  /** Libellé de la période personnalisée active (« 12 – 18 déc. »). */
  customLabel: string;
  /** Écran qui utilise le sélecteur : sert aux libellés et au nom du groupe. */
  label?: string;
};

const FIXED: { id: Exclude<PeriodId, "custom">; label: string; short: string }[] = [
  { id: "today", label: "Aujourd’hui", short: "Auj." },
  { id: "7d", label: "7 jours", short: "7 j" },
  { id: "30d", label: "30 jours", short: "30 j" },
];

/** Sélecteur de période : Aujourd'hui, 7 jours, 30 jours, Personnalisée (du … au …). La période vit dans l'adresse (?p=). */
export function PeriodPicker({ current, fromKey, toKey, customLabel, label = "Période" }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(fromKey);
  const [to, setTo] = useState(toKey);
  const box = useRef<HTMLDivElement>(null);
  const today = dayKey(new Date());

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const go = (query: string) => router.push(query ? `${path}?${query}` : path);
  const check = resolvePeriod({ id: "custom", from, to }, new Date());
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const presets: [string, string, string][] = [
    ["14 derniers jours", addDays(today, -13), today],
    ["Ce mois-ci", monthStart, today],
    ["Mois dernier", `${lastMonthEnd.slice(0, 8)}01`, lastMonthEnd],
  ];

  return (
    <div ref={box} style={{ position: "relative", width: "100%" }}>
      <div className="seg" role="group" aria-label={label} style={{ display: "flex" }}>
        {FIXED.map((p) => (
          <button key={p.id} type="button" className={current === p.id ? "on" : ""} aria-pressed={current === p.id} onClick={() => { setOpen(false); go(p.id === "7d" ? "" : `p=${p.id}`); }}>
            <span className="only-d">{p.label}</span>
            <span className="only-m">{p.short}</span>
          </button>
        ))}
        <button type="button" className={current === "custom" ? "on" : ""} aria-pressed={current === "custom"} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="only-d">{current === "custom" ? customLabel : "Personnalisée…"}</span>
          <span className="only-m">Dates</span>
        </button>
      </div>
      {open && (
        <div className="dash-pop" role="dialog" aria-label="Période personnalisée">
          <strong style={{ fontWeight: 600 }}>Période personnalisée</strong>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <label className="lbl" htmlFor="pp-from">Du</label>
              <input id="pp-from" className="input" type="date" max={today} value={from} onChange={(e) => setFrom(e.target.value)} style={{ height: 44 }} />
            </div>
            <div>
              <label className="lbl" htmlFor="pp-to">Au</label>
              <input id="pp-to" className="input" type="date" max={today} value={to} onChange={(e) => setTo(e.target.value)} style={{ height: 44 }} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {presets.map(([text, a, b]) => (
              <button key={text} type="button" className="pill" style={{ height: 32, fontSize: 12 }} onClick={() => { setFrom(a); setTo(b); }}>{text}</button>
            ))}
          </div>
          {!check.ok ? <span role="alert" className="err-t" style={{ fontSize: 12 }}>{check.message}</span> : <span className="faint" style={{ fontSize: 12 }}>{check.period.label} · {check.period.days} jour{check.period.days > 1 ? "s" : ""}</span>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Annuler</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!check.ok} onClick={() => { setOpen(false); go(`p=custom&from=${from}&to=${to}`); }}>Appliquer</button>
          </div>
        </div>
      )}
    </div>
  );
}
