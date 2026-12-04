// SMARTCOOP service worker: shows push notifications while the app is closed
// and opens the Notifications page when one is tapped. Plain file in public/,
// so it is served from the site root and controls every page.

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "SMARTCOOP", {
      body: data.body || "",
      icon: "/smartcoop-mark.png",
      badge: "/smartcoop-mark.png",
      tag: data.tag,
      data: { url: data.url || "/notifications" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/notifications";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.navigate(url).then((w) => (w ?? open).focus());
      return self.clients.openWindow(url);
    })
  );
});
