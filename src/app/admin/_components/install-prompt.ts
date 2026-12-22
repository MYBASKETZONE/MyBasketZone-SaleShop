"use client";

import { useSyncExternalStore } from "react";

/**
 * Installation du back-office. Chrome et Edge (Android, ordinateur) annoncent la possibilité UNE fois, au chargement :
 * on garde l'évènement ici pour que le bouton « Installer » reste utilisable ensuite. Safari n'annonce rien : sur
 * iPhone, seul le guide « Ajouter à l'écran d'accueil » fonctionne.
 */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    justInstalled = true;
    emit();
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export type Platform = "checking" | "installed" | "ios" | "android" | "desktop";

export function isIos(): boolean {
  // L'iPad récent se présente comme un Mac : on le reconnaît à son écran tactile.
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

function platform(): Platform {
  if (justInstalled || isStandalone()) return "installed";
  if (isIos()) return "ios";
  return /android/i.test(navigator.userAgent) ? "android" : "desktop";
}

export function useInstall(): { platform: Platform; canPrompt: boolean; secure: boolean; install: () => Promise<void> } {
  // Une adresse http:// du réseau local n'est pas un contexte sécurisé : ni installation, ni notifications.
  const secure = useSyncExternalStore(subscribe, () => window.isSecureContext, () => true);
  const current = useSyncExternalStore(subscribe, platform, () => "checking" as const);
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const install = async () => {
    const event = deferred;
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    deferred = null; // un évènement ne sert qu'une fois
    emit();
  };
  return { platform: current, canPrompt, secure, install };
}

const SEEN = "mbz-install-guide";

/** Après la connexion : sur iPhone non installé, proposer le guide une seule fois (maquette « Accès », étape 1 sur 2). */
export function afterLoginPath(): "/admin" | "/admin/install" {
  try {
    if (isIos() && !isStandalone() && !localStorage.getItem(SEEN)) {
      localStorage.setItem(SEEN, "1");
      return "/admin/install";
    }
  } catch {
    // stockage indisponible (navigation privée) : on va au tableau de bord
  }
  return "/admin";
}
