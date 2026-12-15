// WebKit exige uma notificação visível a cada push. O conteúdo fica no aparelho.
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let info;
    try {
      const cache = await caches.open('gymtrack-alerts');
      const entry = await cache.match('/rest-info');
      if (entry) info = await entry.json();
    } catch { /* generic message below */ }
    const current = info && Math.abs(Date.now() - info.end) < 30000;
    await self.registration.showNotification(current && info.test ? 'GymTrack · Teste' : 'Descanso concluído!', {
      body: current ? info.body : 'Volte ao GymTrack para continuar seu treino.',
      icon: '/pwa-192.png', tag: 'gymtrack-rest',
    });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = pages.find(page => new URL(page.url).origin === self.location.origin);
    if (app) return app.focus();
    return self.clients.openWindow('/');
  })());
});
