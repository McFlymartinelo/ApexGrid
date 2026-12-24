/* APEX GRID service worker — installable PWA + push notifications. */

const VERSION = "apex-grid-v5";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/badge-96.png",
];

const OFFLINE_HTML = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hors ligne · APEX GRID</title><style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0B0D12;color:#F4F6FA;font:14px/1.5 system-ui,sans-serif;padding:24px;text-align:center}
strong{color:#00D2BE}button{margin-top:16px;min-height:44px;padding:0 18px;border:0;border-radius:12px;background:#E10600;color:#fff;font-weight:800}
</style></head><body><main><h1>Hors ligne</h1><p>APEX GRID a besoin d'une connexion pour charger tes données.<br>Reconnecte-toi puis réessaie.</p><button onclick="location.reload()">Réessayer</button></main></body></html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await Promise.all(
        PRECACHE.map(async (url) => {
          try {
            await cache.add(url);
          } catch {
            // One missing asset must not block the whole installation.
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("apex-grid-") && key !== STATIC_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    /\.(?:css|js|mjs|woff2?|png|svg|ico|webp)$/.test(url.pathname)
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
  }
  return response;
}

/**
 * Next.js chunk names are not guaranteed to change on every deployment in
 * every bundler mode. Always try the network first for `/_next/static` so a
 * new deployment is never masked by an old cached chunk; fall back to cache
 * only when offline.
 */
async function networkFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw new Error("Static asset unavailable offline.");
  }
}

async function offlineResponse(request) {
  if (request.mode === "navigate") {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(OFFLINE_URL);
    if (cached) return cached;
    return new Response(OFFLINE_HTML, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  return new Response("", { status: 503, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  // Auth pages and RSC payloads stay network-only: no private data in a cache.
  const isNavigation = request.mode === "navigate";
  const isRsc = request.headers.get("RSC") === "1";
  if (isNavigation || isRsc) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          // The in-app/browser proxy turns an unreachable server into 502;
          // treat gateway errors like a network failure for navigations.
          if (response.status >= 500 && response.status <= 599) {
            return offlineResponse(request);
          }
          return response;
        } catch {
          return offlineResponse(request);
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      networkFirst(request).catch(() => offlineResponse(request)),
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      (async () => {
        try {
          return await cacheFirst(request);
        } catch {
          return offlineResponse(request);
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const title = data.title || "APEX GRID";
  const options = {
    body: data.body || "Une séance F1 approche.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag || "apex-grid",
    lang: "fr",
    data: { url: data.url || "/gp" },
    // Opens the same page as a tap on the notification.
    actions: data.action ? [{ action: "open", title: data.action }] : [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target =
    (event.notification.data && event.notification.data.url) || "/gp";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.navigate(target);
            return client.focus();
          }
        }
        return self.clients.openWindow(target);
      }),
  );
});

