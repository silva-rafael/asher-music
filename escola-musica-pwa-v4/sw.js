const CACHE_NAME = 'unlimited-musica-v4';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './manifest.json',
  './css/global.css',
  './css/components.css',
  './js/supabase-client.js',
  './js/auth.js',
  './js/alunos.js',
  './js/pagamentos.js',
  './js/materiais.js',
  './js/perfil.js',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/logo-mark.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Nunca interceptar requisições ao Supabase ou CDNs externas (sempre rede)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  // Estratégia Network-First com fallback para cache (mantém código atualizado)
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
