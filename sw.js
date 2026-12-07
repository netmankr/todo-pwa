const CACHE = "todo-v11";
const FILES = ["./", "index.html", "style.css?v=11", "app.js?v=11", "manifest.json", "icons/icon-192.png", "icons/icon-512.png"];

// 설치 시 브라우저 HTTP 캐시를 거치지 않고 항상 최신 파일을 받는다.
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE)
    .then((c) => Promise.all(FILES.map((f) => fetch(f, { cache: "reload" }).then((r) => c.put(f, r)))))
    .then(() => self.skipWaiting())));

self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));

// 네트워크 우선: 온라인이면 항상 최신 파일, 오프라인일 때만 캐시를 사용한다.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html"))));
});
