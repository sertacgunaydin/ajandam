const CACHE_NAME = 'ajandam-cache-v23';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './notes.js',
  './richtext.js',
  './storage.js',
  './notifications.js',
  './firebase-config.js',
  './google-calendar-config.js',
  './google-calendar.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/badge-96.png',
  './icons/bjk-logo.png',
  './icons/bjk-badge-96.png',
  './icons/bjk-notif-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

// Ağ öncelikli (Network-First) strateji: çevrimiçiyken güncel sürümü alır, çevrimdışıyken önbellekten açar.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Firebase veya harici API isteklerini önbellekleme
  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
  );
});

// Sabitlenmiş bildirimlere tıklama ve aksiyon butonları ("Tamamla" / "Sabitlemeyi Kaldır")
self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const action = event.action || 'open';
  const data = notification.data || {};

  if (action === 'unpin' || action === 'complete') {
    notification.close();
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (clients.length > 0) {
        const targetClient = clients[0];
        if (action === 'complete' || action === 'unpin') {
          targetClient.postMessage({
            type: 'NOTIF_ACTION',
            action,
            taskId: data.taskId,
            scope: data.scope,
            dateKey: data.dateKey
          });
        } else {
          targetClient.focus();
        }
        return;
      }

      // Uygulama kapalıysa aç ve aksiyonu URL hash ile ilet
      if (action === 'complete' || action === 'unpin') {
        const params = new URLSearchParams({
          notifAction: action,
          taskId: data.taskId || '',
          scope: data.scope || '',
          dateKey: data.dateKey || ''
        });
        return self.clients.openWindow(`./?${params.toString()}`);
      }

      return self.clients.openWindow('./');
    })
  );
});
