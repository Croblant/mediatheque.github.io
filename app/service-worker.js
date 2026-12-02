// Change version to force cache replacement on all clients
const CACHE_NAME = 'app-cache-v125-v2.7.54';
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
  'soundfont/acoustic_grand_piano-mp3/A0.mp3',
  'soundfont/acoustic_grand_piano-mp3/A1.mp3',
  'soundfont/acoustic_grand_piano-mp3/A2.mp3',
  'soundfont/acoustic_grand_piano-mp3/A3.mp3',
  'soundfont/acoustic_grand_piano-mp3/A4.mp3',
  'soundfont/acoustic_grand_piano-mp3/A5.mp3',
  'soundfont/acoustic_grand_piano-mp3/A6.mp3',
  'soundfont/acoustic_grand_piano-mp3/A7.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab1.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab2.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab3.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab4.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab5.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab6.mp3',
  'soundfont/acoustic_grand_piano-mp3/Ab7.mp3',
  'soundfont/acoustic_grand_piano-mp3/B0.mp3',
  'soundfont/acoustic_grand_piano-mp3/B1.mp3',
  'soundfont/acoustic_grand_piano-mp3/B2.mp3',
  'soundfont/acoustic_grand_piano-mp3/B3.mp3',
  'soundfont/acoustic_grand_piano-mp3/B4.mp3',
  'soundfont/acoustic_grand_piano-mp3/B5.mp3',
  'soundfont/acoustic_grand_piano-mp3/B6.mp3',
  'soundfont/acoustic_grand_piano-mp3/B7.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb0.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb1.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb2.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb3.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb4.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb5.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb6.mp3',
  'soundfont/acoustic_grand_piano-mp3/Bb7.mp3',
  'soundfont/acoustic_grand_piano-mp3/C1.mp3',
  'soundfont/acoustic_grand_piano-mp3/C2.mp3',
  'soundfont/acoustic_grand_piano-mp3/C3.mp3',
  'soundfont/acoustic_grand_piano-mp3/C4.mp3',
  'soundfont/acoustic_grand_piano-mp3/C5.mp3',
  'soundfont/acoustic_grand_piano-mp3/C6.mp3',
  'soundfont/acoustic_grand_piano-mp3/C7.mp3',
  'soundfont/acoustic_grand_piano-mp3/C8.mp3',
  'soundfont/acoustic_grand_piano-mp3/D1.mp3',
  'soundfont/acoustic_grand_piano-mp3/D2.mp3',
  'soundfont/acoustic_grand_piano-mp3/D3.mp3',
  'soundfont/acoustic_grand_piano-mp3/D4.mp3',
  'soundfont/acoustic_grand_piano-mp3/D5.mp3',
  'soundfont/acoustic_grand_piano-mp3/D6.mp3',
  'soundfont/acoustic_grand_piano-mp3/D7.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db1.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db2.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db3.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db4.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db5.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db6.mp3',
  'soundfont/acoustic_grand_piano-mp3/Db7.mp3',
  'soundfont/acoustic_grand_piano-mp3/E1.mp3',
  'soundfont/acoustic_grand_piano-mp3/E2.mp3',
  'soundfont/acoustic_grand_piano-mp3/E3.mp3',
  'soundfont/acoustic_grand_piano-mp3/E4.mp3',
  'soundfont/acoustic_grand_piano-mp3/E5.mp3',
  'soundfont/acoustic_grand_piano-mp3/E6.mp3',
  'soundfont/acoustic_grand_piano-mp3/E7.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb1.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb2.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb3.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb4.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb5.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb6.mp3',
  'soundfont/acoustic_grand_piano-mp3/Eb7.mp3',
  'soundfont/acoustic_grand_piano-mp3/F1.mp3',
  'soundfont/acoustic_grand_piano-mp3/F2.mp3',
  'soundfont/acoustic_grand_piano-mp3/F3.mp3',
  'soundfont/acoustic_grand_piano-mp3/F4.mp3',
  'soundfont/acoustic_grand_piano-mp3/F5.mp3',
  'soundfont/acoustic_grand_piano-mp3/F6.mp3',
  'soundfont/acoustic_grand_piano-mp3/F7.mp3',
  'soundfont/acoustic_grand_piano-mp3/G1.mp3',
  'soundfont/acoustic_grand_piano-mp3/G2.mp3',
  'soundfont/acoustic_grand_piano-mp3/G3.mp3',
  'soundfont/acoustic_grand_piano-mp3/G4.mp3',
  'soundfont/acoustic_grand_piano-mp3/G5.mp3',
  'soundfont/acoustic_grand_piano-mp3/G6.mp3',
  'soundfont/acoustic_grand_piano-mp3/G7.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb1.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb2.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb3.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb4.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb5.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb6.mp3',
  'soundfont/acoustic_grand_piano-mp3/Gb7.mp3',
  'soundfont/percussion-mp3/A1.mp3',
  'soundfont/percussion-mp3/A2.mp3',
  'soundfont/percussion-mp3/A3.mp3',
  'soundfont/percussion-mp3/A4.mp3',
  'soundfont/percussion-mp3/A5.mp3',
  'soundfont/percussion-mp3/Ab1.mp3',
  'soundfont/percussion-mp3/Ab2.mp3',
  'soundfont/percussion-mp3/Ab3.mp3',
  'soundfont/percussion-mp3/Ab4.mp3',
  'soundfont/percussion-mp3/Ab5.mp3',
  'soundfont/percussion-mp3/B1.mp3',
  'soundfont/percussion-mp3/B2.mp3',
  'soundfont/percussion-mp3/B3.mp3',
  'soundfont/percussion-mp3/B4.mp3',
  'soundfont/percussion-mp3/B5.mp3',
  'soundfont/percussion-mp3/Bb1.mp3',
  'soundfont/percussion-mp3/Bb2.mp3',
  'soundfont/percussion-mp3/Bb3.mp3',
  'soundfont/percussion-mp3/Bb4.mp3',
  'soundfont/percussion-mp3/Bb5.mp3',
  'soundfont/percussion-mp3/C2.mp3',
  'soundfont/percussion-mp3/C3.mp3',
  'soundfont/percussion-mp3/C4.mp3',
  'soundfont/percussion-mp3/C5.mp3',
  'soundfont/percussion-mp3/C6.mp3',
  'soundfont/percussion-mp3/D2.mp3',
  'soundfont/percussion-mp3/D3.mp3',
  'soundfont/percussion-mp3/D4.mp3',
  'soundfont/percussion-mp3/D5.mp3',
  'soundfont/percussion-mp3/D6.mp3',
  'soundfont/percussion-mp3/Db2.mp3',
  'soundfont/percussion-mp3/Db3.mp3',
  'soundfont/percussion-mp3/Db4.mp3',
  'soundfont/percussion-mp3/Db5.mp3',
  'soundfont/percussion-mp3/Db6.mp3',
  'soundfont/percussion-mp3/E1.mp3',
  'soundfont/percussion-mp3/E2.mp3',
  'soundfont/percussion-mp3/E3.mp3',
  'soundfont/percussion-mp3/E4.mp3',
  'soundfont/percussion-mp3/E5.mp3',
  'soundfont/percussion-mp3/Eb1.mp3',
  'soundfont/percussion-mp3/Eb2.mp3',
  'soundfont/percussion-mp3/Eb3.mp3',
  'soundfont/percussion-mp3/Eb4.mp3',
  'soundfont/percussion-mp3/Eb5.mp3',
  'soundfont/percussion-mp3/Eb6.mp3',
  'soundfont/percussion-mp3/F1.mp3',
  'soundfont/percussion-mp3/F2.mp3',
  'soundfont/percussion-mp3/F3.mp3',
  'soundfont/percussion-mp3/F4.mp3',
  'soundfont/percussion-mp3/F5.mp3',
  'soundfont/percussion-mp3/G1.mp3',
  'soundfont/percussion-mp3/G2.mp3',
  'soundfont/percussion-mp3/G3.mp3',
  'soundfont/percussion-mp3/G4.mp3',
  'soundfont/percussion-mp3/G5.mp3',
  'soundfont/percussion-mp3/Gb1.mp3',
  'soundfont/percussion-mp3/Gb2.mp3',
  'soundfont/percussion-mp3/Gb3.mp3',
  'soundfont/percussion-mp3/Gb4.mp3',
  'soundfont/percussion-mp3/Gb5.mp3',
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

    // 2) Ressources statiques restantes par petits lots (évite la saturation réseau sur Firefox Android / hébergeurs)
    const rest = PRECACHE_URLS.filter((u) => u !== 'main.html');
    const CONCURRENCY = 6;
    let idx = 0;
    async function worker() {
      while (idx < rest.length) {
        const url = rest[idx++];
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          try {
            const res = await fetch(new Request(url, { cache: 'reload' }));
            if (res && res.ok) {
              await cache.put(new Request(url), res);
              ok = true;
            }
          } catch (err) {
            if (attempt === 1) console.warn('SW precache error:', url, err);
          }
        }
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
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

  // Soundfonts locaux (et repli pour instruments MIDI secondaires hors piano)
  if (url.pathname.startsWith(SCOPE_PATH + 'soundfont/')) {
    event.respondWith(handleLocalSoundfont(event, url));
    return;
  }

  // proxy.php: don't intercept at all. The browser talks to the network directly,
  // so nothing is cached and the SW adds no timeouts or fake responses.
  if (url.pathname.includes('proxy.php')) return;
  if (url.pathname.startsWith('/forum/')) return;

  event.respondWith(handleStatic(event, url));
});

async function handleLocalSoundfont(event, url) {
  const cache = await caches.open(CACHE_NAME);
  const key = new Request(url.origin + url.pathname);
  const hit = await cache.match(key, { ignoreVary: true });
  if (hit) return hit;

  const rel = url.pathname.slice((SCOPE_PATH + 'soundfont/').length);
  const sfCache = await caches.open(SOUNDFONT_CACHE);
  const remoteUrl = 'https://paulrosen.github.io/midi-js-soundfonts/FluidR3_GM/' + rel;
  const sfHit = await sfCache.match(remoteUrl);
  if (sfHit) return sfHit;

  if (!self.navigator || self.navigator.onLine !== false) {
    try {
      const res = await fetchWithTimeout(new Request(remoteUrl, { mode: 'cors' }), NETWORK_TIMEOUT_MS);
      if (res && res.ok) {
        sfCache.put(remoteUrl, res.clone());
        return res;
      }
    } catch (e) {}
  }

  // Repli hors ligne vers le piano local pour garantir la lecture de tout instrument MIDI
  const noteFile = rel.split('/').pop();
  if (noteFile) {
    const pianoHit = await cache.match(new Request(SCOPE_PATH + 'soundfont/acoustic_grand_piano-mp3/' + noteFile), { ignoreVary: true });
    if (pianoHit) return pianoHit;
  }
  return Response.error();
}

async function handleSoundfont(req) {
  const cache = await caches.open(SOUNDFONT_CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  if (self.navigator && self.navigator.onLine === false) {
    return Response.error();
  }
  try {
    const res = await fetchWithTimeout(req, NETWORK_TIMEOUT_MS);
    if (res && (res.ok || res.type === 'opaque')) {
      cache.put(req.url, res.clone());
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