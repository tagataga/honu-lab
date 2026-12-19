const shell = "honu-shell-__SHELL__",
  media = "honu-media-__MEDIA__";
const home = self.registration.scope;
const assets = [
  "__PDF_PATH__",
  "inter.woff2",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "scene.webp",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell);
      await cache.addAll(
        ["./", "manifest.webmanifest", "privacy/", "terms/"].map(
          (path) => new Request(new URL(path, home), { cache: "reload" }),
        ),
      );
      await (
        await caches.open(media)
      ).addAll(assets.map((path) => new URL(path, home).href));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (/^honu-(shell|media)-/.test(key) && key !== shell && key !== media)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
async function respond(request, key, staticFile) {
  const cache = await caches.open(staticFile ? media : shell);
  if (staticFile) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  try {
    const response = await fetch(request);
    if (
      response.ok &&
      !response.redirected &&
      (!staticFile ||
        !response.headers.get("content-type")?.includes("text/html"))
    ) {
      await cache.put(key, response.clone()).catch(() => {});
      return response;
    }
    return (await cache.match(key)) || response;
  } catch {
    return (await cache.match(key)) || Response.error();
  }
}
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (
    req.method !== "GET" ||
    !req.url.startsWith(home) ||
    req.headers.has("range")
  )
    return;
  const path = req.url.slice(home.length).split(/[?#]/, 1)[0];
  const page = path.replace(/index\.html$/, "");
  if (path === "pdf-engine.js") {
    event.respondWith(respond(req, req.url, true));
  } else if (page === "privacy/" || page === "terms/") {
    event.respondWith(respond(req, home + page, false));
  } else if (
    path === "" ||
    path === "index.html" ||
    path === "manifest.webmanifest"
  ) {
    event.respondWith(
      respond(req, path === "manifest.webmanifest" ? home + path : home, false),
    );
  } else if (
    assets.includes(path) ||
    /^samples\/\d+-[a-f0-9]{12}\.bin$/.test(path)
  ) {
    event.respondWith(respond(req, home + path, true));
  }
});
