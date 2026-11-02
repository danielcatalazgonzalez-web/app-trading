# API de entrenamiento

Cloudflare Worker con D1 (base de datos) y R2 (ficheros de setups). Verifica tokens de Firebase Auth.

## Pruebas (sin cuentas ni internet)

    npm test -w api              # todas las pruebas en el simulador de Cloudflare
    npm run prueba:real -w api   # recorrido completo con un setup real de cada activo de fabrica/salida
    npm run tipos -w api         # comprobación de tipos

## Datos locales para `wrangler dev`

    npm run bd:local -w api                     # aplica las migraciones nuevas al D1 local (sin borrar nada)
    npm run cargar:local -w api                 # mete fabrica/salida en el D1 y el R2 locales
    npm run cargar:local -w api -- --completa   # lo mismo, vaciando antes la base local
    npm run reserva-diario:local -w api         # marca la reserva del reto diario (la carga ya lo hace al final)
    npm run simular-rangos -w api               # simula 2.000 jugadores sobre el catálogo y da los cortes de los rangos (hito 8)
    npm run puntuar-todo -w api                 # puntúa en el D1 local las respuestas guardadas antes del hito 8 (idempotente)
    npm run sembrar-rankings -w api             # 40 jugadores de prueba en los rankings locales («-- --borrar» los quita)
    npm run sembrar-competir -w api             # torneo de esta semana en blanco; la semana pasada cerrada, insignias y medallas (hito 9)
    npm run dev -w api                          # arranca la API en http://localhost:8787

El estado local vive en `api/.wrangler/` (ignorado por git). El cargador compara el `lote` de cada activo de la salida con lo que ya cargó (apuntado en `.wrangler/state/catalogo-cargado.json`):

- **completa** si no hay apunte, si un activo cargado ha cambiado o ya no está, o con `--completa`. **Vacía la base local** (también usuarios y respuestas), vuelve a crear las tablas y carga todo. Hay que parar antes la API local.
- **añadir** si solo hay activos nuevos; **nada** si todo está al día.

Sube 32 ficheros a la vez a R2 y mete las filas en D1 de 400 en 400. Al final reescribe el resumen de la app. Si se corta, se puede repetir.

Con cada fila mete también su `momento` y su `cierre`, de `salida/<id>/privado/tiempos.json` (reto de fondeo, hito 7). Si un activo no lo tiene, avisa: sus setups no entrarán en ningún reto.

Al acabar marca la **reserva del reto diario** (hito 6, spec §5): los 220 setups públicos más recientes de cada activo, de los dos estilos y por `momento`, pasan a `reserva = 2` y a la cola `reserva_diario`; los del principio del bloque que caen dentro del «después» del último público (12 h en intradía, 16 días en swing) se queman. Es idempotente: un activo que ya tiene cola no elige otro bloque, y una recarga que devuelva el bloque a público lo vuelve a marcar. Entrenar, el examen y el fondeo solo buscan en `reserva = 0`, así que la reserva nunca sale en ellos.

## Rutas

La app y la API comparten dirección: todo lo de la API va bajo `/api/`. Los errores responden `{"error": "mensaje", "codigo": "…"}`; la app decide por el código (`peticion`, `token`, `sin_alta`, `turnstile`, `limite_descargas`, `no_encontrado`, `respondido`, `sin_setups`, `limite_ritmo`, `limite_sesiones`, `limite_minuto`, `limite_dia`, `interno`, `acceso_caido`, `solo_registrados`, `reto_abierto`, `sin_meses`, `fuera_de_turno`, `reto_cerrado`, `fecha_fuera`, `fecha_pasada`, `sin_reto`…).

| Ruta | Qué hace |
|---|---|
| `POST /api/alta` `{turnstile}` | Da de alta la cuenta tras pasar Turnstile (una vez por cuenta). Sin alta, el resto de rutas responde 403 `sin_alta` |
| `GET /api/yo` | Usuario del token (`{id, anonimo}`) |
| `POST /api/sesiones` | Crea una sesión de entrenamiento con filtros |
| `GET /api/sesiones/:sesion/setups/:setup/antes` | Gráficos del setup (solo de la sesión propia) |
| `POST /api/respuestas` | Guarda la respuesta y devuelve el resultado (en un examen y en el reto diario, solo la confirma; la 5.ª del reto diario devuelve `{ok, completado: true}`). En un reto de fondeo lleva `riesgo` (del 0,1 al 10, en pasos de 0,05) al entrar y devuelve el «después» recortado, la R, el cambio en céntimos y el estado del reto |
| `POST /api/fondeo` `{capital, estilo, activos}` | Crea un reto de fondeo (solo registrados): elige el mes y fija la lista. 409 `reto_abierto`, 422 `sin_meses` |
| `GET /api/fondeo/actual` | El reto abierto (204 si no hay; lo cierra si lleva 30 días sin jugarse). Nunca da fechas |
| `POST /api/fondeo/:id/abandonar` | Abandona el reto: no superado con el % que llevaba |
| `GET /api/fondeo/:id` | El final de un reto cerrado: el mes, la curva y la revisión con riesgo y $ (404 mientras está abierto) |
| `GET /api/fondeo?antes=` | Historial de retos de 20 en 20 |
| `GET /api/diario?fecha=` | El reto diario de esa fecha (solo de ayer a mañana, UTC; 400 `fecha_fuera`): número, los 5 setups, la sesión del usuario, cuántos lleva, si lo completó y su racha. Crea antes, en orden, los retos que falten. 503 `sin_reto` si la reserva no llega. Nunca da fechas reales, activos ni resultados |
| `POST /api/diario` `{fecha}` | La sesión del usuario para esa fecha (la crea o devuelve la suya). 409 `fecha_pasada` si ya empezó una posterior. Los invitados también juegan, fuera de sus 20 |
| `GET /api/diario/:fecha/resultado` | Con el reto completado: cada setup con su decisión, casilla, R y lo que hicieron los demás (`entraron`, `jugadores`), la R total, la racha y el texto de la tarjeta |
| `GET /api/diarios?antes=` | Retos diarios completados de 20 en 20, con casillas y R |
| `GET /api/push/clave` | La clave pública VAPID de los avisos (503 `sin_avisos` si el servidor no tiene claves) |
| `PUT /api/push/suscripcion` `{endpoint, keys, zona, horaAviso, recordatorio}` | Guarda la suscripción del dispositivo (solo servicios push conocidos, por https) y calcula el próximo aviso y recordatorio en su zona. Como mucho 5 por usuario: la sexta sustituye a la más antigua |
| `DELETE /api/push/suscripcion` `{endpoint}` | Borra la del dispositivo |

**Tarea programada** (cada 15 minutos, `triggers.crons`): prepara los retos diarios hasta 7 días vista, manda los avisos («El reto #N está listo») y los recordatorios de las 20:00 (solo con racha de 2 o más y sin haber jugado hoy), como mucho 2 al día por suscripción y de 50 en 50 por tipo; borra las suscripciones caducadas (404/410), avisa en el registro si quedan menos de 150 setups libres en la reserva y borra a los invitados sin actividad en 30 días. Web Push sin librerías (RFC 8291 y 8292, `src/push.ts`). En local: `npm run claves-push -w api` escribe un par VAPID en `api/.dev.vars` (ignorado por git) y `dev:local` arranca con `--test-scheduled` para lanzarla a mano.

Desde el hito 9, cada pasada hace además el primero de estos mantenimientos que tenga trabajo, para no pasar de las consultas que D1 admite por ejecución:

1. Cerrar la temporada de rango.
2. Cerrar las cuentas del Competitivo de la temporada acabada y repartir sus medallas.
3. Preparar el torneo de la semana.
4. Cerrar el de la semana acabada.
5. Avisar de los resultados, de 9 a 22 en la zona de cada uno.
6. Caducar los duelos.
7. Borrar los invitados inactivos, de 50 en 50.
8. Puntuar el torneo: marca de una vez a quien ya puntuó al entrar en la app y puntúa a uno.

Si la pasada acaba de preparar retos, el mantenimiento espera a la siguiente.

**Cerrar a mano en local** (el torneo o una temporada, sin esperar): con la API arrancada con `dev:local`, se lanza la tarea con la hora que se quiera, en milisegundos. Hay que lanzarla varias veces, porque cada pasada hace un solo mantenimiento:

    curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*&time=<ms>"

Con el lunes siguiente a las 00:01 UTC se cierra el torneo de esta semana. Para volver a jugarlo, `npm run sembrar-competir -w api` lo deja en blanco.

**Secretos:** en producción, `TURNSTILE_SECRETO` (se guarda con `wrangler secret put TURNSTILE_SECRETO`, nunca en el código).

## Arranque local con la app (sin cuentas)

    npm run dev:local -w @app/api   # API + app compilada (app/dist-local) en http://localhost:8787

Usa `wrangler.local.jsonc`, cuya entrada `src/indice-local.ts` añade un «Google de mentira» (`POST /api/dev/token`) y un Turnstile que acepta el token `local`. **Solo existe en local:** producción usa `wrangler.jsonc` y `src/indice.ts`, y una prueba comprueba que ahí `/api/dev/token` no existe. Escucha también en la red de casa (`--ip 0.0.0.0`) para probar desde el móvil en `http://<ip-del-pc>:8787`.

## Resumen del catálogo

    npm run resumen -w @app/api   # escribe app/public/catalogo-resumen.json desde fabrica/salida

Lo hace también `cargar:local` al terminar. Hay que repetirlo cada vez que cambie la salida de la fábrica.
