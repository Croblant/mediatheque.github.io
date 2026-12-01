// Change version to force cache replacement on all clients
const CACHE_NAME = 'app-cache-v125-v2.7.44';
const SOUNDFONT_CACHE = 'realsheet-soundfonts-v1';
const NETWORK_TIMEOUT_MS = 3000;   // max wait for network on static files
const OFFLINE_WINDOW_MS = 15000;   // after a failure, serve from cache first for this long

// This file lives in /app/, so the scope is /app/ (register with { scope: '/app/' })
const SCOPE_PATH = new URL(self.registration.scope).pathname; // "/app/"
const SHELL_URL = new URL('main.html', self.registration.scope).href;

const TT_SCRIPT_REL = '../tricktrack/tricktrack.js';
const TT_SCRIPT_PATH = new URL(TT_SCRIPT_REL, self.registration.scope).pathname; // "/tricktrack/tricktrack.js"

// Circuit breaker state: while Date.now() < offlineUntil, skip the network
let offlineUntil = 0;

// All URLs are relative to the SW script location
const PRECACHE_URLS = [
  'main.html',
  'manifest.json',
  'css/player.css',
  'main.js',
  'abceditor.js',
  'rs-extras.js',
  'offline.js',
  'custom-tunebook.js',
  'emptylines.js',
  'chordnames.js',
  'navarrows.js',
  'filemode.js',
  'installmenu.js',
  'playback.js',
  'lib/abc.js',
  'lib/jszip.min.js',
  'lib/dom-to-image.min.js',
  'lib/pako.min.js',
  'lib/jspdf.umd.min.js',
  'lib/ua-parser.min.js',
  'lib/UPNG.js',
  'img/error-100.png',
  'img/ic_launcher-192.png',
  'img/ic_launcher-512.png',
  'img/ic_launcher-144.png',
  'img/heartxl.png',
  'img/heartxlb.png',
  'img/trash.png',
  'img/r-book.png',
  'img/book-globe.png',
  'img/book-local.png',
  'img/book-download.png',
  'img/refresh256.png',
  'img/back.png',
  'img/fit-vertical.png',
  'img/size-5-lines.png',
  'img/size-4-lines.png',
  'img/size-3-lines.png',
  'img/large-chords.png',
  'img/all-sharp.png',
  'img/more.png',
  'img/comment-100.png',
  'img/print.png',
  'img/png-100.png',
  'img/info.png',
  'img/edit.png',
  'img/save.png',
  'img/plus90.png',
  'img/up.png',
  'img/down.png',
  'img/share90.png',
  'img/r-logo-500.png',
  'img/r-logo-180.png',
  'img/hide-lyrics.png',
  'img/show-lyrics.png',
  'lang.json',
  'lang.json.js',
  'font/roboto-latin.woff2',
  'font/roboto-500-latin.woff2',
  'font/Barlow-Condensed-Regular.woff2',
  'font/luckiest-guy-400.woff2',
  'font/noto-music-v19-latin_latin-ext_music-regular.woff2',
  'font/roboto-slab-latin.woff2',
];
//  'manifest.json',

function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  // cache: 'no-cache' = revalidate with the server, never answer from the HTTP cache
  return fetch(request, { signal: controller.signal, cache: 'no-cache' })
    .finally(() => clearTimeout(timeoutId));
}

// INSTALL: precache main.html (et son alias './') puis chaque ressource statique.
// Un asset secondaire manquant ne bloque plus toute l'installation du Service Worker.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 1) Coquille principale (obligatoire) : main.html + alias './'
    const shellReq = new Request('main.html', { cache: 'reload' });
    const shellRes = await fetch(shellReq);
    if (!shellRes || !shellRes.ok) {
      throw new Error('Failed to precache main.html: ' + (shellRes && shellRes.status));
    }
    await cache.put(new Request('main.html'), shellRes.clone());
    await cache.put(new Request('./'), shellRes.clone());

    // 2) Ressources statiques restantes
    const rest = PRECACHE_URLS.filter((u) => u !== 'main.html');
    await Promise.allSettled(
      rest.map(async (url) => {
        try {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (res && res.ok) {
            await cache.put(new Request(url), res);
          } else {
            console.warn('SW precache skipped:', url, res && res.status);
          }
        } catch (err) {
          console.warn('SW precache error:', url, err);
        }
      })
    );
    await self.skipWaiting();
  })());
});

// ACTIVATE: remove old caches, take control of open pages
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key !== CACHE_NAME && key !== SOUNDFONT_CACHE)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

// FETCH: network first (with timeout + circuit breaker), cache as fallback
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only GET is handled. This also means the POST to end.php (tracking + queue flush)
  // is never intercepted: offline it fails naturally, which is what the queue relies on.
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Cache-first pour les notes SoundFont (audio hors ligne après première écoute)
  if (url.hostname === 'paulrosen.github.io' && url.pathname.includes('/midi-js-soundfonts/')) {
    event.respondWith(handleSoundfont(req));
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Inside /app/, plus the one out-of-scope file we need offline (tricktrack.js)
  const inScope = url.pathname.startsWith(SCOPE_PATH) || url.pathname === TT_SCRIPT_PATH;
  if (!inScope) return;

  // proxy.php: don't intercept at all. The browser talks to the network directly,
  // so nothing is cached and the SW adds no timeouts or fake responses.
  if (url.pathname.includes('proxy.php')) return;
  if (url.pathname.startsWith('/forum/')) return;

  event.respondWith(handleStatic(event, url));
});

async function handleSoundfont(req) {
  const cache = await caches.open(SOUNDFONT_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  if (self.navigator && self.navigator.onLine === false) {
    return Response.error();
  }
  try {
    const res = await fetchWithTimeout(req, NETWORK_TIMEOUT_MS);
    if (res && (res.ok || res.type === 'opaque')) {
      cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    return Response.error();
  }
}

async function handleStatic(event, url) {
  const req = event.request;
  const cache = await caches.open(CACHE_NAME);
  // Cache key ignores the query string (so tricktrack.js?v=3 matches the precached copy)
  const key = new Request(url.origin + url.pathname);
  const fromCache = () => cache.match(key, { ignoreVary: true });

  // Hors ligne immédiat ou circuit breaker : répondre depuis le cache sans attendre 3 s
  if ((self.navigator && self.navigator.onLine === false) || Date.now() < offlineUntil) {
    const hit = await fromCache();
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match(SHELL_URL, { ignoreVary: true });
      if (shell) return shell;
    }
    if (url.pathname === TT_SCRIPT_PATH) {
      return new Response('', { status: 200, headers: { 'Content-Type': 'application/javascript' } });
    }
  }

  try {
    const res = await fetchWithTimeout(req, NETWORK_TIMEOUT_MS);
    offlineUntil = 0;

    if (res.status === 200 && res.type === 'basic' && !res.redirected) {
      event.waitUntil(cache.put(key, res.clone()));
    }
    return res;
  } catch (err) {
    // Network failed or timed out
    offlineUntil = Date.now() + OFFLINE_WINDOW_MS;

    const hit = await fromCache();
    if (hit) return hit;

    // Navigation fallback to the app shell
    if (req.mode === 'navigate') {
      const shell = await cache.match(SHELL_URL, { ignoreVary: true });
      if (shell) return shell;
    }

    return Response.error();
  }
}