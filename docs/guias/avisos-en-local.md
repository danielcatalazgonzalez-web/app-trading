# Probar un aviso del reto diario en local (Chrome del PC)

Los avisos push necesitan https, pero `localhost` cuenta como seguro, así que en Chrome del PC se prueban de verdad con la API local. En el móvil se probarán tras publicar (3b).

## Una vez: las claves VAPID

```
npm run claves-push -w @app/api
```

Escribe `VAPID_PUBLICA` y `VAPID_PRIVADA` en `api/.dev.vars` (ignorado por git). No las enseña ni hay que copiarlas a ningún sitio. Si se vuelven a generar, las suscripciones que hubiera dejan de valer: hay que desactivar y activar los avisos otra vez.

## Arrancar la app y la API

```
npm run build:local -w @app/app
npm run dev:local -w @app/api
```

`dev:local` arranca con `--test-scheduled`, que permite lanzar a mano la tarea programada. Si la API ya estaba en marcha antes de generar las claves, hay que pararla y arrancarla de nuevo para que las lea.

## Activar los avisos

1. Abre `http://localhost:8787` en Chrome (no en una ventana de incógnito).
2. Ve a **Perfil → Ajustes → Avisos del reto diario** y activa el interruptor.
3. Chrome pregunta si dejas que el sitio te mande notificaciones: acepta.
4. En **Hora del aviso**, pon la hora de ahora más un minuto.

## Lanzar la tarea programada

Espera a que pase esa hora y lanza la tarea (en PowerShell):

```
Invoke-WebRequest "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*"
```

Con wrangler 4 la ruta es `/cdn-cgi/handler/scheduled` (comprobado con la 4.136.3). La antigua `/__scheduled` ya no lanza nada: la sirve la app.

Debe salir la notificación **«El reto #N está listo»**, con el texto «5 setups nuevos. ¿Tú entrarías?». Al pulsarla se abre la app en el reto de hoy.

## Si no sale

- **Windows:** en *Configuración → Sistema → Notificaciones*, las notificaciones de Chrome tienen que estar activadas, y el modo «No molestar» apagado.
- **Chrome:** en el candado de la barra de direcciones, *Notificaciones* tiene que estar en «Permitir». Si las bloqueaste, Ajustes lo dice y no vuelve a preguntar.
- **La hora:** la tarea solo manda los avisos cuya hora ya pasó. Cada suscripción recibe como mucho 2 al día.
- **El recordatorio de las 20:00** solo sale con una racha de 2 días o más y sin haber jugado el reto de hoy.
- **El registro de la API** (la pestaña donde corre `dev:local`) muestra cada petición. La tarea lanzada a mano no deja línea.
