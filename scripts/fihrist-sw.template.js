/* Build-scoped, static assets only. Credentials and API data never enter CacheStorage. */
const CACHE = "__FIHRIST_CACHE__";
const SHELL = /* __FIHRIST_SHELL__ */ [];
const SHELL_ROUTES = new Set(["/", "/about", "/guest"]);
const NETWORK_ONLY = /^\/(?:api|auth|oauth|\.well-known)(?:\/|$)/;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Fail installation if the new build's files are not all available. An
    // installed worker can continue using its own complete previous cache.
    await cache.addAll(SHELL.map(path => new Request(path, {
      credentials: "omit",
      redirect: "error",
      cache: "reload",
    })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("fihrist-static-") && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || NETWORK_ONLY.test(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      if (SHELL_ROUTES.has(url.pathname.replace(/\/$/, "") || "/")) {
        const shell = await cache.match("/index.html");
        if (shell) return shell;
      }
      return (await cache.match("/offline.html")) || Response.error();
    }));
    return;
  }
  if (!url.search && SHELL.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
