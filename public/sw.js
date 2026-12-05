/* Service worker du back-office Mybasketzone : notifications push du personnel.
   Aucune mise en cache ici (le catalogue est servi par le serveur) ; la mise en cache hors ligne viendra avec la PWA. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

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
