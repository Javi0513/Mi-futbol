/* Service worker de Mi Fútbol JV32.
   - Código (html/js/css/config/version): primero red, para que las actualizaciones lleguen enseguida;
     si no hay conexión, usa la copia guardada (la app abre sin internet).
   - Letras, iconos y librería: primero la copia guardada (no cambian).
   - Las llamadas a Supabase NO se tocan nunca. */
const VERSION = "11.107";
const CACHE = "jv32-" + VERSION;
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "logo.css",
  "app.js",
  "estrategias-fs.js",
  "abp.js",
  "ejercicios-bib.js",
  "config.js",
  "version.json",
  "supabase.js",
  "arranque.js",
  "manifest.webmanifest",
  "favicon.png",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "barlow-400.woff2",
  "barlow-500.woff2",
  "barlow-600.woff2",
  "barlow-700.woff2",
  "barlow-condensed-600.woff2",
  "barlow-condensed-700.woff2",
  "barlow-condensed-800.woff2",
];
const NETWORK_FIRST = /\.(html|js|css|json)$|\/$/;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        Promise.all(
          SHELL.map((u) =>
            fetch(u, { cache: "no-store" })
              .then((r) => r.ok && c.put(u, r))
              .catch(() => {}),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) =>
        Promise.all(
          ks
            .filter((k) => k.startsWith("jv32-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase, Cloudflare, etc.: no se tocan
  if (url.pathname.endsWith("/sw.js")) return;
  const networkFirst =
    req.mode === "navigate" || NETWORK_FIRST.test(url.pathname);
  if (networkFirst) {
    /* Con poca cobertura (en el campo) no se espera más de 5 s a la red:
       si hay copia guardada se abre con ella y la versión nueva llega la próxima vez. */
    const red = fetch(req, { cache: "no-store" }).then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return r;
    });
    const copia = () =>
      caches
        .match(req, { ignoreSearch: true })
        .then((m) => m || (req.mode === "navigate" ? caches.match("index.html") : undefined));
    e.respondWith(
      new Promise((ok, ko) => {
        let hecho = false;
        const t = setTimeout(() => {
          copia().then((m) => {
            if (m && !hecho) {
              hecho = true;
              ok(m);
            }
          });
        }, 5000);
        red
          .then((r) => {
            clearTimeout(t);
            if (!hecho) {
              hecho = true;
              ok(r);
            }
          })
          .catch(() => {
            clearTimeout(t);
            copia().then((m) => {
              if (hecho) return;
              hecho = true;
              m ? ok(m) : ko(new Error("sin red"));
            });
          });
      }),
    );
  } else {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then(
        (m) =>
          m ||
          fetch(req).then((r) => {
            if (r.ok) {
              const copy = r.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return r;
          }),
      ),
    );
  }
});

/* v11.88: avisos al móvil (notificaciones push). El servidor manda {t: título, b: texto, u: enlace, g: etiqueta}.
   Al tocar el aviso se abre (o se trae delante) la app en ese enlace. */
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch (x) {
    d = { b: e.data ? e.data.text() : "" };
  }
  const u = new URL(d.u || "./", self.registration.scope).href;
  e.waitUntil(
    self.registration.showNotification(d.t || "Mi Fútbol JV32", {
      body: d.b || "",
      icon: "icon-192.png",
      badge: "favicon.png",
      tag: d.g || undefined,
      renotify: !!d.g,
      data: { u },
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = (e.notification.data && e.notification.data.u) || self.registration.scope;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((L) => {
      for (const c of L) {
        if (c.url === u && "focus" in c) return c.focus();
      }
      for (const c of L) {
        if ("navigate" in c && new URL(c.url).origin === self.location.origin)
          return c.focus().then(() => c.navigate(u)).catch(() => self.clients.openWindow(u));
      }
      return self.clients.openWindow(u);
    }),
  );
});
