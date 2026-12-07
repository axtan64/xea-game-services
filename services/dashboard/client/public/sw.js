// The dashboard's service worker, there only for notifications: it shows what the server pushes (server/lib/push.js),
// even with no dashboard page open, and a click on one opens the page it names. It caches nothing and handles no
// requests, so the site works exactly as it does without it

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
    let message = {};
    try {
        message = event.data ? event.data.json() : {};
    } catch {
        message = { body: event.data?.text() };
    }

    event.waitUntil(self.registration.showNotification(message.title || 'xea-dev dashboard', {
        body: message.body || '',
        tag: message.tag,
        icon: '/xeadev.png',
        data: { url: message.url || '/' },
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || '/', self.location.origin).href;

    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const open = windows.find((client) => client.url === url);
        if (open) return open.focus();
        return self.clients.openWindow(url);
    })());
});
