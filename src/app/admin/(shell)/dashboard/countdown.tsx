"use client";

import { useEffect, useState } from "react";

/** Temps restant d'une réservation : « 38:18 » sous une heure, « 6 h 42 » au-delà, « Expirée » ensuite. */
function label(ms: number): { text: string; cls: string } {
  if (ms <= 0) return { text: "Expirée", cls: "timer timer-exp" };
  const sec = Math.floor(ms / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h >= 1) return { text: `${h} h ${String(m).padStart(2, "0")}`, cls: "timer" };
  return { text: `${String(m).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`, cls: "timer timer-urgent" };
}

/** `serverNow` donne la première valeur (même rendu serveur et navigateur) ; l'horloge du navigateur prend le relais. */
export function Countdown({ expiresAt, serverNow }: { expiresAt: string; serverNow: number }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  const { text, cls } = label(new Date(expiresAt).getTime() - now);
  return (
    <span className={cls} style={{ minWidth: 72, justifyContent: "center" }} role="timer" aria-label={`Temps restant : ${text}`}>
      <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      {text}
    </span>
  );
}
