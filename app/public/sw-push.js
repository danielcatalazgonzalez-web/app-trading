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

/**
 * La dirección del aviso, siempre dentro de la app: una absoluta de otro sitio (o que no se entiende) se cambia por el reto
 * diario. Los avisos solo los manda el servidor, pero así no depende de eso (auditoría del 2026-11-04, §3.1.7).
 */
function destinoDe(url) {
  const diario = new URL("/diario", self.location.origin).href;
  try {
    const u = new URL(typeof url === "string" ? url : "/diario", self.location.origin);
    return u.origin === self.location.origin ? u.href : diario;
  } catch {
    return diario;
  }
}

// Al tocar el aviso: la ventana de la app que ya hubiera, llevada a la dirección del aviso; si no hay, una nueva.
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = destinoDe(evento.notification.data?.url);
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
