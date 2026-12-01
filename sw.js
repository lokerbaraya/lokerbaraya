const CACHE_NAME = "lokerbaraya-v20";
const ASSETS_TO_CACHE = [
  "/",
  "/index.html",
  "/style.css?v=20",
  "/app.js?v=20",
  "/admin.js?v=20",
  "/firebase-config.js?v=20",
  "/manifest.json",
  "/icon-192.png",
  "/icon-lb.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
