/*
 * Avisos del reto diario (hito 6): lo importa el service worker de la PWA (workbox.importScripts en vite.config.ts).
 * Un aviso trae { titulo, cuerpo, url } (cifrado para esta suscripción; el navegador ya lo entrega descifrado).
 */
self.addEventListener("push", (evento) => {
  let aviso = { titulo: "¿Le ganas al azar?", cuerpo: "", url: "/diario" };
  try {
    aviso = { ...aviso, ...evento.data.json() };
  } catch {
    // sin datos o mal formados: el aviso genérico
  }
  evento.waitUntil(self.registration.showNotification(aviso.titulo, {
    body: aviso.cuerpo, icon: "/pwa-192x192.png", badge: "/pwa-64x64.png", data: { url: aviso.url },
  }));
});

// Al tocar el aviso: la ventana de la app que ya hubiera, llevada a la dirección del aviso; si no hay, una nueva.
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = new URL(evento.notification.data?.url ?? "/diario", self.location.origin).href;
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const abierta = ventanas.find((v) => new URL(v.url).origin === self.location.origin);
    if (abierta) {
      await abierta.focus();
      if ("navigate" in abierta) await abierta.navigate(url);
      return;
    }
    await self.clients.openWindow(url);
  })());
});
