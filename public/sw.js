/* Stegify offline shell. Runtime-caches same-origin assets after the first visit. */
const CACHE = "stegify-shell-v3";
const PRECACHE = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];

async function precacheShell() {
  const cache = await caches.open(CACHE);
  await cache.addAll(PRECACHE);
  try {
    const response = await fetch("./index.html", { cache: "reload" });
    if (response.ok) {
      await cache.put("./index.html", response.clone());
      const html = await response.text();
      const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => match[1])
        .filter(
          (url) =>
            (url.startsWith("./") || url.startsWith("/")) &&
            !url.startsWith("//") &&
            !url.includes("manifest") &&
            !url.includes("icon.svg"),
        );
      await Promise.all(urls.map((url) => cache.add(url).catch(() => undefined)));
    }
  } catch {
    // The runtime fetch handler still caches assets after the first navigation.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches
            .match(request, { ignoreVary: true, ignoreSearch: true })
            .then(
              (hit) =>
                hit ||
                caches.match("./index.html", {
                  ignoreVary: true,
                  ignoreSearch: true,
                }),
            ),
        ),
    );
    return;
  }

  event.respondWith(
    caches
      .match(request, { ignoreVary: true, ignoreSearch: true })
      .then((hit) => {
        if (hit) return hit;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
  );
});
