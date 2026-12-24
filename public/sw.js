/* Felt service worker: offline shell + reminder notifications.
 *
 * Deliberately dependency-free and cache-conservative: documents are
 * network-first (a dev server that ships stale HTML under a service worker is a
 * debugging trap), only static assets are cached.
 */
const VERSION = "felt-v1";
const PRECACHE = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
const ASSET_CACHE = `${VERSION}-assets`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(ASSET_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

const isAsset = (url) =>
  url.pathname.startsWith("/assets/") ||
  url.pathname.startsWith("/icons/") ||
  url.pathname.startsWith("/__grok/install/") ||
  /\.(?:css|js|png|jpg|svg|webmanifest|woff2?)$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(request);
        return (
          cached ??
          new Response(
            "<!doctype html><meta charset=utf-8><title>Felt</title><p style=\"font-family:system-ui;padding:2rem\">Felt needs a connection for the weather. The journal is still on this device.</p>",
            { headers: { "content-type": "text/html; charset=utf-8" }, status: 200 },
          )
        );
      }),
    );
    return;
  }

  if (!isAsset(url)) return;

  event.respondWith(
    caches.open(ASSET_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});

/** Payload: { title, body, tag, url, action }. */
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = payload.title || "Felt";
  const url = payload.url || "/?tab=today";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag || "felt-reminder",
      renotify: Boolean(payload.tag),
      data: { url },
      actions: payload.action ? [{ action: "open", title: payload.action }] : undefined,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/?tab=today", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.navigate(url).catch(() => undefined);
        return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

/** The browser rotated the push endpoint: ask an open tab to re-subscribe. */
self.addEventListener("pushsubscriptionchange", () => {
  self.clients.matchAll({ type: "window" }).then((clients) => {
    for (const client of clients) client.postMessage({ type: "felt:resubscribe" });
  });
});
