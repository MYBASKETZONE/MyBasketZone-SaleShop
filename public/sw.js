/* Service worker du back-office Mybasketzone : installation de l'app (PWA) et notifications push du personnel.
   Aucune donnée n'est mise en cache (stock, commandes et finances doivent toujours être à jour) : le gestionnaire
   « fetch » ne sert qu'à afficher une page « Hors ligne » claire quand une page du back-office ne peut pas se charger.
   Chrome sur Android exige un gestionnaire « fetch » pour proposer l'installation de l'application. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const OFFLINE_PAGE =
  '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<title>Hors ligne — Mybasketzone équipe</title>" +
  "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F2EFE8;color:#111;font:16px/24px system-ui,sans-serif;text-align:center;padding:24px}" +
  "main{max-width:360px}h1{font-size:22px;margin:0 0 8px}p{margin:0 0 20px;color:#555}" +
  "button{height:48px;padding:0 24px;border:0;border-radius:14px;background:#111;color:#fff;font:600 15px system-ui,sans-serif}</style></head>" +
  "<body><main><h1>Pas de connexion</h1><p>Le back-office a besoin d’internet pour afficher le stock et les commandes à jour. Vérifiez votre connexion puis réessayez.</p>" +
  '<button type="button" onclick="location.reload()">Réessayer</button></main></body></html>';

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate") return;
  if (!new URL(request.url).pathname.startsWith("/admin")) return;
  event.respondWith(
    fetch(request).catch(
      () => new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }),
    ),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Mybasketzone", {
      body: data.body || "",
      tag: data.tag || undefined,
      icon: "/assets/logo/icon-192.png",
      data: { url: typeof data.url === "string" ? data.url : "/admin/orders" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Seul le back-office s'ouvre : une adresse inattendue dans le message renvoie à la liste des commandes.
  const raw = (event.notification.data && event.notification.data.url) || "/admin/orders";
  const path = typeof raw === "string" && raw.startsWith("/admin") ? raw : "/admin/orders";
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) {
          return w.navigate(target).then((c) => (c || w).focus());
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
