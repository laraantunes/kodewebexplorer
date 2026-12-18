// sw.js - Service Worker PWA para o KodeWeb Explorer
const CACHE_NAME = 'kodeweb-explorer-cache-v1.1.0';
const ASSETS = [
    './',
    './index.php',
    './login.php',
    './style.css',
    './logo.svg',
    './manifest.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS).catch(err => {
                console.warn('Alguns assets falharam no cache inicial PWA:', err);
            });
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((key) => {
                    if (key !== CACHE_NAME) {
                        return caches.delete(key);
                    }
                })
            );
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    // Não cachear chamadas de API, upload de arquivos ou downloads ZIP
    if (url.pathname.includes('/api/') || event.request.method !== 'GET') {
        return;
    }
    // Shared files, downloads and media (Range requests) go straight to the network:
    // keeping videos in the cache would fill the disk
    if (url.searchParams.has('serve') || url.searchParams.has('download') || url.searchParams.has('read_file')
        || event.request.headers.has('range')
        || ['video', 'audio'].includes(event.request.destination)) {
        return;
    }

    event.respondWith(
        fetch(event.request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                const responseToCache = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => {
                    cache.put(event.request, responseToCache);
                });
            }
            return networkResponse;
        }).catch(() => {
            return caches.match(event.request);
        })
    );
});
