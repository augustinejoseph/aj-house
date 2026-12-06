const CACHE = "aj-house-shell-v2";
const SHELL = [
  "/",
  "/icon.svg",
  "/icon-180.png",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("aj-house-shell-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    event.request.method !== "GET" ||
    url.pathname.startsWith("/api/")
  )
    return;
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then(async (response) => {
          if (response.ok && url.pathname === "/") {
            try {
              await (await caches.open(CACHE)).put("/", response.clone());
            } catch {
              /* Storage pressure must not break online browsing. */
            }
          }
          return response;
        })
        .catch(async () => (await caches.match("/")) || Response.error()),
    );
    return;
  }
  if (
    url.pathname.startsWith("/_next/static/") ||
    SHELL.includes(url.pathname)
  ) {
    event.respondWith(
      (async () => {
        let cache;
        try {
          cache = await caches.open(CACHE);
          const cached = await cache.match(event.request);
          if (cached) return cached;
        } catch {
          /* Continue online without a shell cache. */
        }
        const response = await fetch(event.request);
        if (response.ok && cache)
          await cache.put(event.request, response.clone()).catch(() => {});
        return response;
      })(),
    );
  }
});
self.addEventListener("message", (event) => {
  if (event.data?.type !== "CACHE_ASSETS") return;
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          (event.data.urls || [])
            .filter((value) => {
              try {
                const url = new URL(value);
                return (
                  url.origin === self.location.origin &&
                  url.pathname.startsWith("/_next/static/")
                );
              } catch {
                return false;
              }
            })
            .map((value) => cache.add(value).catch(() => {})),
        ),
      )
      .catch(() => {}),
  );
});
