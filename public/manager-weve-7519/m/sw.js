// Staff phone app service worker (specs docs/superpowers/specs/2026-10-21-staff-push-android-design.md §3 and
// 2026-12-23-site-chat-design.md, 'Alerts').
// Push alerts only: no fetch handler and no cache, so every deploy shows at once, as before.
const APP_PATH = '/manager-weve-7519/m';
const FALLBACK = { title: 'WEVE Staff', body: '새 소식이 있어요.', url: `${APP_PATH}?tab=consultations`, tag: 'weve' };

const appWindows = () =>
  self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((windows) => windows.filter((client) => new URL(client.url).pathname.startsWith(APP_PATH)));
// The 현장 대화방 an alert is about ('' for any other alert).
const chatRoomOf = (url) => new URL(url, self.location.origin).searchParams.get('chat') || '';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let message = FALLBACK;
  try {
    message = { ...FALLBACK, ...(event.data ? event.data.json() : {}) };
  } catch {
    // Not JSON: show the fallback text.
  }
  const room = chatRoomOf(message.url);
  const news = room ? { type: 'weve-chat-alert', room } : message.url.includes('tab=today') ? { type: 'weve-todo-alert' } : null;
  event.waitUntil(
    Promise.all([
      // Always shown, even with the room open: iPhone ends a subscription whose pushes show nothing.
      self.registration.showNotification(message.title, {
        body: message.body,
        icon: '/staff-app/icon-192.png',
        badge: '/staff-app/icon-192.png',
        tag: message.tag,
        renotify: message.renotify === true,
        data: { url: message.url },
      }),
      // An open app reads the new message or 할 일 at once.
      news ? appWindows().then((windows) => windows.forEach((client) => client.postMessage(news))).catch(() => undefined) : undefined,
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || FALLBACK.url, self.location.origin);
  // Only this app's own pages are opened.
  const url = target.origin === self.location.origin && target.pathname.startsWith(APP_PATH) ? target.href : `${self.location.origin}${FALLBACK.url}`;
  const room = chatRoomOf(url);
  // An open app is brought forward and asked to show the 대화방 or 상담 (no reload, so a report being written is not lost: the
  // page keeps its own leave check). With no open app, or if that fails, the app opens at the URL.
  event.waitUntil(
    appWindows()
      .then(([open]) => {
        if (!open) return self.clients.openWindow(url);
        const tab = new URL(url).searchParams.get('tab');
        const tabMessage = { chat: 'weve-open-chat-list', today: 'weve-open-today' }[tab] || 'weve-open-consultations';
        open.postMessage(room ? { type: 'weve-open-chat', room } : { type: tabMessage });
        return open.focus();
      })
      .catch(() => self.clients.openWindow(url)),
  );
});
