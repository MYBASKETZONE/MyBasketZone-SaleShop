"use client";

import { useEffect, useState, useTransition } from "react";

import { Icon } from "../../_components/icons";

import { isSubscribedAction, sendTestPushAction, subscribePushAction, unsubscribePushAction } from "./actions";

type Support = "checking" | "unsupported" | "needs-install" | "ready";
type Perm = "default" | "granted" | "denied";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Sur iPhone, les notifications n'existent que pour une app ajoutée à l'écran d'accueil (iOS 16.4 ou plus). */
function detectSupport(): Support {
  if (typeof window === "undefined") return "checking";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ready";
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

export function NotificationsCard({ publicKey }: { publicKey: string | null }) {
  const [support, setSupport] = useState<Support>("checking");
  const [permission, setPermission] = useState<Perm>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = detectSupport();
      let perm: Perm = "default";
      let on = false;
      if (s === "ready") {
        perm = Notification.permission as Perm;
        const sub = await currentSubscription();
        on = sub ? await isSubscribedAction(sub.endpoint) : false;
      }
      if (!cancelled) {
        setSupport(s);
        setPermission(perm);
        setSubscribed(on);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function enable() {
    setMessage(null);
    start(async () => {
      try {
        if (!publicKey) throw new Error("Les notifications ne sont pas configurées sur le serveur (clés VAPID manquantes).");
        const result = await Notification.requestPermission();
        setPermission(result as Perm);
        if (result !== "granted") throw new Error("Les notifications ont été refusées. Réactivez-les dans les réglages du navigateur ou du téléphone.");
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
        const r = await subscribePushAction(sub.toJSON());
        if (!r.ok) throw new Error(r.message);
        setSubscribed(true);
        setMessage({ kind: "ok", text: "Notifications activées sur cet appareil." });
      } catch (error) {
        setMessage({ kind: "error", text: error instanceof Error ? error.message : "Activation impossible." });
      }
    });
  }

  function disable() {
    setMessage(null);
    start(async () => {
      try {
        const sub = await currentSubscription();
        if (sub) {
          await unsubscribePushAction(sub.endpoint);
          await sub.unsubscribe();
        }
        setSubscribed(false);
        setMessage({ kind: "ok", text: "Notifications désactivées sur cet appareil." });
      } catch {
        setMessage({ kind: "error", text: "Désactivation impossible. Réessayez." });
      }
    });
  }

  function test() {
    setMessage(null);
    start(async () => {
      const r = await sendTestPushAction();
      setMessage(r.ok ? { kind: "ok", text: "Notification d’essai envoyée." } : { kind: "error", text: r.message });
    });
  }

  return (
    <section className="card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }} aria-labelledby="notif-title">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h2 id="notif-title" className="disp" style={{ margin: 0, fontSize: 18, lineHeight: "24px" }}>Alertes de nouvelle commande</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Une réservation dure 12 h, temps de réponse compris. L’alerte vous évite de laisser filer une vente : référence, nombre de paires et montant, sans nom ni numéro.
        </p>
      </div>

      {support === "needs-install" && (
        <p role="note" style={{ margin: 0, padding: "12px 14px", borderRadius: 12, background: "var(--signal-tint)", fontSize: 13, color: "var(--signal-ink)" }}>
          Sur iPhone, les alertes n’arrivent que si l’app est ajoutée à l’écran d’accueil (iOS 16.4 ou plus récent). Ouvrez cette page depuis l’icône de l’écran d’accueil.
        </p>
      )}
      {support === "unsupported" && (
        <p role="note" style={{ margin: 0, padding: "12px 14px", borderRadius: 12, background: "var(--sunken)", fontSize: 13 }}>
          Ce navigateur ne gère pas les notifications. Essayez Chrome, Edge ou Firefox, ou ajoutez l’app à l’écran d’accueil.
        </p>
      )}
      {support === "ready" && !publicKey && (
        <p role="alert" style={{ margin: 0, padding: "12px 14px", borderRadius: 12, background: "var(--danger-tint)", fontSize: 13 }}>
          Les clés VAPID ne sont pas configurées sur le serveur : les alertes ne peuvent pas être activées.
        </p>
      )}
      {permission === "denied" && (
        <p role="alert" style={{ margin: 0, padding: "12px 14px", borderRadius: 12, background: "var(--danger-tint)", fontSize: 13 }}>
          Les notifications sont bloquées pour ce site. Réactivez-les dans les réglages du navigateur (ou Réglages › Notifications sur le téléphone), puis revenez ici.
        </p>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {!subscribed ? (
          <button type="button" className="btn btn-primary" disabled={pending || support !== "ready" || !publicKey || permission === "denied"} onClick={enable}>
            <Icon name="bell" small />{pending ? "…" : "Activer les notifications"}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={test}>Envoyer une notification d’essai</button>
            <button type="button" className="btn btn-ghost" disabled={pending} onClick={disable}>Désactiver sur cet appareil</button>
          </>
        )}
        <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 500, color: message?.kind === "error" ? "var(--danger)" : "var(--olive)" }}>
          {message?.text ?? (subscribed ? "Actives sur cet appareil." : "")}
        </span>
      </div>
    </section>
  );
}
