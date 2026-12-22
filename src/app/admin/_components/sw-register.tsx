"use client";

import { useEffect } from "react";

/**
 * Enregistre le service worker dès l'ouverture de n'importe quelle page du back-office, connexion comprise :
 * c'est lui qui rend l'app installable (Chrome Android) et reçoit les notifications. Sans effet hors HTTPS / localhost.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
