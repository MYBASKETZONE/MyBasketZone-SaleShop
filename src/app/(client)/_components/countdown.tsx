"use client";

import { useSyncExternalStore } from "react";

import { elapsedPercent, formatTime, remaining } from "@/lib/rules/time";

// Horloge partagée : un « tick » par minute (le minuteur n'a pas besoin de plus), lue avec useSyncExternalStore.
let tick = 0;
function subscribe(onChange: () => void) {
  tick = Date.now();
  const timer = setInterval(() => {
    tick = Date.now();
    onChange();
  }, 60_000);
  return () => clearInterval(timer);
}
const getSnapshot = () => tick;

/**
 * Compte à rebours de la réservation : mis à jour une fois par minute, barre animée en `transform`.
 * L'heure de départ vient du serveur (`nowIso`) pour que le premier rendu soit identique des deux côtés.
 */
export function Countdown({ reservedAt, expiresAt, nowIso }: { reservedAt: string; expiresAt: string; nowIso: string }) {
  const serverNow = new Date(nowIso).getTime();
  const now = new Date(useSyncExternalStore(subscribe, getSnapshot, () => serverNow) || serverNow);

  const end = new Date(expiresAt);
  const left = remaining(end, now);
  const leftRatio = 1 - elapsedPercent(new Date(reservedAt), end, now) / 100;

  return (
    <div style={{ background: "var(--surface)", borderRadius: 24, padding: "14px 16px 16px", boxShadow: "0 1px 1px rgba(0,0,0,.06), 0 8px 20px rgba(0,0,0,.05)" }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div>
          <p className="f-lab" style={{ fontSize: 9.5 }}>Réservation</p>
          <p style={{ fontSize: 13.5, color: "var(--text-2)", marginTop: 4 }}>
            {left.expired ? "Délai dépassé" : `Libérée à ${formatTime(end)} sans paiement`}
          </p>
        </div>
        <time className="f-disp" dateTime={expiresAt} style={{ fontSize: 28 }} aria-label={left.expired ? "Réservation expirée" : `Il reste ${left.hours} heures et ${left.minutes} minutes`}>
          {left.label}
        </time>
      </div>
      <div role="progressbar" aria-hidden="true" style={{ position: "relative", height: 16, marginTop: 12, borderRadius: 4, overflow: "hidden", background: "repeating-linear-gradient(90deg, rgba(0,0,0,.14) 0 2px, transparent 2px 6px), var(--primary-soft)" }}>
        <div style={{ position: "absolute", inset: 0, background: "var(--urgency)", transformOrigin: "left", transform: `scaleX(${leftRatio.toFixed(4)})`, transition: "transform 600ms ease-out" }} />
      </div>
    </div>
  );
}
