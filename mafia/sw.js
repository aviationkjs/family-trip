/* 야식 도둑 마피아 - 홈 화면 설치용 서비스 워커
   같은 사이트 파일만 다룬다. 항상 인터넷에서 새로 받고(network-first), 끊겼을 때만 저장본을 쓴다.
   그래서 GitHub에 올리면 다음 접속부터 바로 새 버전이 나온다. Firebase 통신은 건드리지 않는다. */
const CACHE = "yasik-mafia-v1";
const CORE = ["./", "index.html", "core.js", "app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "../scenarios.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html")))
  );
});
