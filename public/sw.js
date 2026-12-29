// Only handle document navigations. Never persist responses, queue writes,
// intercept sign-in callbacks or turn API/Server Action failures into HTML.
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/(api|_next)(\/|$)/.test(url.pathname)) return;
  event.respondWith(fetch(request).catch(offlinePage));
});

// Embedded so a cold launch works offline without Cache Storage or cookies.
function offlinePage() {
  return new Response(`<!doctype html>
<html lang="ms-MY"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>DuitFlow · Tiada sambungan internet</title>
  <style>
    :root{color-scheme:light dark;--paper:light-dark(#fffbf2,#191817);--ink:light-dark(#1e1d19,#fff6e6)}
    body{margin:0;min-height:100svh;display:grid;place-items:center;background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
    main{max-width:25rem;margin:20px}b{font-size:22px}h1{font-size:clamp(28px,7vw,40px);line-height:1.1;letter-spacing:-.04em}
    a{display:inline-block;padding:12px 22px;margin:8px 0;background:#ff692e;color:#1e1d19;border:2px solid;border-radius:40px;box-shadow:3px 3px;font-weight:700;text-decoration:none}
  </style>
</head><body><main>
  <b>DuitFlow</b>
  <h1>Tiada sambungan internet</h1>
  <p>Sambung semula untuk melihat atau menyimpan rekod.</p>
  <p lang="en">You’re offline. Reconnect to view or save records.</p>
  <a href="">Cuba lagi · <span lang="en">Try again</span></a>
</main></body></html>`, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
