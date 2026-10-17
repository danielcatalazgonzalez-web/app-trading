# Hito 6: reto diario, racha y notificaciones

- **Estado:** aprobada por el autor (2026-10-12), con las 6 recomendaciones de la §13.
- **Parte de:** la spec de la fase 1, §4.13 (reto diario), §7.3 (API) y §8.4 (flujo).
- **Lo cambian:** la spec de rangos y competiciones, §6.6 (reserva de competiciones) y §11 (cambios en el hito 6).

## 1. Objetivo

Un motivo para volver cada día:
- 5 setups iguales para todos en cada fecha.
- Los resultados se ven al terminarlos, junto con lo que hicieron los demás.
- Una racha de días seguidos.
- Una tarjeta para presumir sin destripar nada.
- Un aviso en el móvil que recuerda que hay reto nuevo.

## 2. Decisiones

| Fecha | Decisión | Por qué |
|---|---|---|
| 2026-10-08 | **Los invitados juegan el reto diario** fuera de su límite de 20 setups de prueba, y tienen racha. | Es el gancho para volver; la racha da un motivo para registrarse y no perderla. |
| 2026-10-08 | **Las notificaciones entran en este hito.** En local se prueban de verdad en Chrome del PC; en el móvil, tras publicar (3b), porque push exige https. | Decisión del autor. |
| 2026-10-08 | **La tarjeta para compartir lleva texto e imagen.** | Decisión del autor; la imagen es lo que se comparte en redes. |
| 2026-10-12 | **Web Push estándar con claves VAPID** desde el Worker, en vez de Firebase Cloud Messaging (FCM). Cambia la arquitectura de la fase 1 (§6), que decía FCM. | FCM para web usa Web Push por debajo y solo añade el SDK de Firebase en la app y una cuenta de servicio en el servidor. Web Push estándar funciona en Chrome, Firefox, Edge y Safari (iPhone desde iOS 16.4, con la app en la pantalla de inicio), no añade dependencias y no manda datos a Google más allá del propio canal push del navegador. |
| 2026-10-12 | **La reserva del reto diario es un bloque temporal** al final de cada activo, servido en orden cronológico, con 220 setups por activo (unos 2 años). | Así ningún «antes» ni «después» de otro setup enseña el futuro de un setup del reto (§5). |
| 2026-10-12 | **Setups de intradía y swing mezclados.** | Más variedad; la cola de cada activo ya los lleva juntos y en orden. |
| 2026-10-12 | **Aviso a las 9:00 por defecto,** cambiable en Ajustes. | |
| 2026-10-12 | **La racha se pierde si un día no se juega,** sin comodines. | Simple y clara, como dice la fase 1. |
| 2026-10-12 | **Las decisiones del reto cuentan en Progreso al completarlo,** como las del fondeo al cerrarse. | |
| 2026-10-13 | **La tarea programada también borra a los invitados sin actividad en 30 días,** con todo lo suyo, de 50 en 50. | El invitado ya no puede borrar sus datos (empezaría otra cuenta con 20 setups); así ejerce su derecho de supresión (spec del hito 5, decisión del 2026-10-13). |

## 3. Alcance

**Entra:**
- El reto de cada fecha.
- La racha.
- Las estadísticas de los demás.
- La tarjeta (texto e imagen).
- Los avisos push y su configuración en Ajustes.
- La guía para añadir la app a la pantalla de inicio en iPhone.
- La reserva del reto diario.
- La tarjeta en Inicio.

**No entra:**
- El ranking del reto diario (hito 8).
- Las notificaciones de competiciones (hito 9; usarán este mismo canal y su máximo de 2 al día).
- Las apps nativas (fase 5).

## 4. Reglas del reto (núcleo)

- **Contenido:** 5 setups de nivel 1, de intradía y swing mezclados, de 5 activos distintos: 1 fácil, 3 medios y 1 difícil, mezclados al azar. Son los mismos para todos en cada fecha.
- **Número:** «Reto #N», con N = días desde `DIARIO_INICIO` + 1. Es una variable del Worker: en local, una fecha fija; al publicar, la del lanzamiento.
- **Fecha:** cada usuario juega la de su fecha local. La API solo acepta fechas entre ayer y mañana respecto a la fecha UTC del servidor, para cubrir todas las zonas.
- **Sin revelar hasta el final:** cada respuesta solo se confirma. Al responder el 5.º setup se revelan:
  - el resultado de cada uno, con su «después»;
  - el % de usuarios que entró en cada setup;
  - la R total;
  - la racha.
- **A medias:** se puede seguir mientras la fecha esté en la ventana. Si sale de la ventana sin terminar, la sesión se cierra como incompleta y no cuenta para la racha.
- **Racha:** número de fechas seguidas con el reto completado, terminando hoy o ayer. Si la última fecha completada es anterior a ayer, la racha es 0.
  - Se calcula siempre a partir de la lista de fechas completadas (función pura del núcleo `racha(fechas, hoy)`); no se guarda un contador.
  - También se devuelve la racha máxima.
- **Limitación aceptada:**
  - Con la ventana de ayer a mañana, alguien puede jugar tres fechas en un mismo día real y ganar +2 de racha una vez.
  - También puede chivar los resultados a quien juegue más tarde (spec de rangos, línea de «Reto diario, limitación aceptada»).
  - Se acepta las dos cosas, como en la fase 1. Si hubiera abusos, se revelaría al acabar el día.
- **Tarjeta (texto):**
  - Formato: «¿Tú entrarías? · Reto #123 🟩🟥🟩⬜🟩 +2,4 R», seguido del enlace a la app.
  - 🟩 es acierto (entró y ganó, o no entró y perdía), 🟥 es fallo y ⬜ es duda.
  - No dice activos, fechas, direcciones ni precios.

## 5. La reserva del reto diario (servidor y datos)

**Contra las fugas.** Los «antes» tienen 500 velas, así que el «antes» de un setup posterior enseña el futuro de los anteriores del mismo activo (hallazgo del hito 1). Por eso:

1. **Un bloque al final de cada activo.** Pasan a `reserva = 2` los últimos 220 setups públicos de cada activo, de los dos estilos juntos y por `momento`, justo antes de la reserva del certificado (`reserva = 1`, que ya es el tramo más reciente).
   - Nada público queda después del bloque, así que ningún «antes» público lo enseña.
2. **Margen con el último público.** Los primeros setups del bloque que caigan dentro del «después» de algún setup público (hasta `momento + cierre`) se marcan como «quemados»: nunca se sirven.
3. **Orden cronológico por activo.** Cada activo se sirve en orden de `momento`. Cuando sale un setup, todos los anteriores de ese activo ya se revelaron o están quemados, así que su «antes» no enseña nada pendiente.
4. **Saltos.** Si para cuadrar 1 fácil, 3 medios y 1 difícil hace falta saltarse setups de un activo, los saltados se queman. Si se sirvieran más tarde, el «antes» de los ya servidos habría enseñado su futuro.
5. **El «después» se recorta en el siguiente setup del bloque del mismo activo,** con `recorteDespues` y `recortarVelas` del núcleo (hito 7). Así el resultado de hoy no enseña el principio de un reto futuro.
6. **No vuelven al catálogo general.** En esto difiere de la §6.6 de la spec de rangos, que sí devuelve los de los torneos. Si volvieran, su «después» completo de Entrenamiento enseñaría el futuro de los retos que aún no han salido.

**Tamaño:**
- 220 por activo × 22 activos = 4.840 setups, el 4 % de los públicos.
- Un año usa 5 × 365 = 1.825 setups. Con los quemados (estimados en un 30 %), da para unos 2 años.
- El hito 9 ampliará la reserva 2 con lo que necesiten las competiciones, tomando el bloque inmediatamente anterior y con el mismo margen.

**Cómo se marca:**
- Un script, `api/scripts/reserva-diario.ts`, lee `momento` y `cierre` de D1 y aplica los `UPDATE`.
- Es idempotente: si ya hay `reserva = 2`, no hace nada. Sirve igual en local que en remoto.
- No hace falta regenerar ni recargar nada: en R2 la clave de cada «antes» es la misma sea público o reserva.
- La carga completa (`cargar-local`) lo ejecuta al final, para que una recarga deje la misma reserva.

**Exclusión:**
- Entrenamiento, examen y fondeo ya filtran `reserva = 0`, así que la reserva 2 queda fuera sin tocarlos.
- Una prueba lo fija para cada modo.

**Preparación:**
- La tarea programada diaria crea los retos que falten hasta 7 días vista, como pide la fase 1.
- La elección es determinista para cada fecha (semilla = fecha):
  - activos al azar entre los que tienen cola;
  - en cada activo, el siguiente de su cola que encaje en la dificultad que falta.
- Si una petición llega para una fecha sin reto (por ejemplo, en local sin la tarea), se crea en ese momento con `INSERT OR IGNORE`, sin carreras.

## 6. Datos (migración 0005)

- **`retos_diarios`:** `fecha` TEXT PK, `numero`, `creado`.
- **`retos_diarios_setups`:** `fecha`, `orden` (0–4), `setup`; PK (`fecha`, `orden`) y único (`setup`).
- **`reserva_diario`:** `setup` PK, `activo`, `momento`, `estado` (`libre` / `usado` / `quemado`), con un índice (`activo`, `estado`, `momento`). Es la cola de cada activo.
- **`sesiones.tipo` admite `'diario'`.** Como en la 0002 y la 0004, SQLite obliga a reconstruir `sesiones` y `sesion_setups`.
  - La sesión del reto guarda `filtros = {"fecha": "YYYY-MM-DD"}`.
- **`diarios_jugados`:** `usuario`, `fecha`, `sesion` y `completado` (TEXT, nulo hasta acabar); PK (`usuario`, `fecha`).
  - La racha sale de las fechas con `completado` no nulo.
- **`suscripciones_push`:**
  - `endpoint` (PK), `usuario`, `p256dh`, `auth`;
  - `zona` (IANA, por ejemplo «Europe/Madrid»), `hora_aviso` («HH:MM»), `recordatorio` (0/1);
  - `proximo_aviso` y `proximo_recordatorio` (instantes UTC);
  - `envios_fecha` y `envios`, para el máximo de 2 al día;
  - `creada`.
  - Índices por `proximo_aviso` y `proximo_recordatorio`.
- **Límite del invitado:**
  - `contarRespondidas` deja fuera las respuestas de sesiones `diario`: `JOIN sesiones` y `tipo <> 'diario'`.
  - Hay una prueba de que el invitado que gastó sus 20 puede jugar el reto y de que el reto no le gasta ninguno.
- **Borrar la cuenta:** borra también `diarios_jugados` y `suscripciones_push`.
- **Fusión:** las filas de `diarios_jugados` del invitado pasan a la cuenta, salvo las fechas que la cuenta ya tenía (gana la cuenta, como en el hito 5). Sus suscripciones push también pasan.

## 7. API

- **`GET /api/diario?fecha=YYYY-MM-DD`** → 200 con:
  - `{ fecha, numero, setups: [ids], respondidos, completado, racha, rachaMaxima }`;
  - nunca fechas reales, activos ni resultados antes de completar.
  - Errores: 400 `fecha_fuera` si no está entre ayer y mañana; 503 `sin_reto` si la reserva se agotó.
- **`POST /api/diario { fecha }`:** crea, o devuelve si ya existe, la sesión del usuario para esa fecha (idempotente) → `{ sesion, setups }`.
- **«antes» y respuestas:** las mismas rutas de siempre.
  - `GET /api/sesiones/:id/setups/:setup/antes` y `POST /api/respuestas`.
  - En una sesión `diario`, la respuesta solo confirma, como en el examen.
  - La 5.ª devuelve además `{ completado: true }`. En el mismo lote, la sesión pasa a terminada, se apunta `completado` en `diarios_jugados` y se sube `progreso_version`. Desde ese momento sus decisiones cuentan en Progreso, como las del fondeo al cerrarse.
- **`GET /api/diario/:fecha/resultado`** (solo con el reto completado) → para cada setup:
  - decisión, acierto, R;
  - % de usuarios que entró y número de jugadores;
  - y además la R total, la racha y el texto de la tarjeta.
  - 404 si no está completado.
- **«después» de un setup del reto:** la ruta de resultado de siempre, recortado como en §5.5. Solo con el reto completado.
- **`GET /api/push/clave`:** la clave pública VAPID.
- **`PUT /api/push/suscripcion`** `{ endpoint, keys, zona, horaAviso, recordatorio }`: crea o actualiza, y calcula los próximos envíos.
- **`DELETE /api/push/suscripcion`** `{ endpoint }`.
- **Tarea programada cada 15 minutos (`scheduled`):**
  1. Prepara los retos que falten hasta 7 días vista (en la práctica, solo trabaja una vez al día).
  2. Envía los avisos con `proximo_aviso <= ahora`: «El reto #N está listo».
  3. Envía los recordatorios con `proximo_recordatorio <= ahora`, solo si se cumple todo esto:
     - la racha es de 2 o más;
     - no ha jugado hoy en su zona;
     - no ha llegado a 2 envíos hoy.
  4. Recalcula el siguiente instante de cada uno con su zona, que tiene en cuenta los cambios de hora.
  5. Borra las suscripciones a las que el servicio push responde 404 o 410.
- **Lotes:** como mucho 50 envíos por ejecución y tipo; lo que quede sale en la siguiente.
  - En producción, el plan gratuito da 10 ms de CPU por invocación y cifrar cada aviso cuesta CPU, como pasó con el cierre del examen en el hito 5.
  - El plan del hito medirá el coste real y ajustará el lote. Si no cabe, el reparto se hace con invocaciones encadenadas.

## 8. Notificaciones (app)

- **Permiso:** solo se pide al pulsar «Activar avisos» (en Ajustes o en el resultado del reto), nunca al abrir la app. Si el usuario lo rechaza, la app no vuelve a preguntar y explica cómo activarlo desde el navegador.
- **Ajustes, «Avisos del reto diario»:**
  - interruptor;
  - hora del aviso (por defecto 9:00);
  - «Recordarme a las 20:00 si no he jugado y tengo racha».
  - La zona se toma de `Intl.DateTimeFormat().resolvedOptions().timeZone` y se actualiza si cambia.
- **Service worker:**
  - el de la PWA pasa a la estrategia `injectManifest` de vite-plugin-pwa, con manejadores `push` y `notificationclick` (abre la app en el reto de hoy);
  - conserva el arreglo del hito 5 (no responder `/__/auth/*`).
- **iPhone:**
  - si es Safari y la app no está en la pantalla de inicio, en lugar del interruptor sale la guía de 3 pasos (Compartir → «Añadir a pantalla de inicio» → abrir desde el icono);
  - en iOS anterior a 16.4, un aviso de que no se puede.

## 9. Pantallas

- **Inicio:**
  - la tarjeta del reto sale de «Próximamente» y pasa arriba: «Reto #123 · 5 setups · Jugar»;
  - a medias, «Seguir · 3 de 5»; terminado, «Hecho · ver resultados»;
  - con la racha (icono de llama de lucide y «5 días»).
- **Jugar** (`/diario`): la pantalla de ejercicio del examen, con «Setup 2 de 5» y sin revelar nada.
- **Resultado** (`/diario/:fecha`):
  - las 5 casillas de colores;
  - para cada setup, la decisión, el acierto, la R y la barra «El 64 % entró»;
  - la R total, la racha y la máxima;
  - los botones «Compartir» y «Activar avisos» (si no están activos);
  - cada setup lleva a su repaso con el «después».
- **Compartir:**
  - con la API Web Share y fichero, si el dispositivo la admite: texto e imagen PNG de 1080 × 1080 dibujada en un `canvas`, con el estilo editorial de la app, el número, las casillas, la R y el enlace;
  - si no, «Copiar texto» y «Descargar imagen».
- **Perfil:** la racha y la máxima, y el historial de retos diarios (fecha, casillas y R) de 20 en 20.
- **Invitados:** todo igual. En el resultado, «Regístrate gratis para no perder tu racha».

## 10. Errores y casos raros

- **Cambio de zona horaria** (un viaje): manda la fecha que pide la app dentro de la ventana; la racha sigue contando fechas, no horas.
- **Reserva agotada:** 503 `sin_reto` y un aviso en el registro del Worker, 30 días antes de que pase (la tarea programada cuenta los libres).
- **Dos dispositivos a la vez:** la sesión es una por usuario y fecha (PK). Las respuestas siguen siendo una por setup y sesión.
- **Sin conexión:** el reto necesita red, como el fondeo. Las respuestas no se guardan en cola, porque el orden y la revelación los lleva el servidor.
- **Suscripción caducada:** se borra al recibir 404 o 410. La app vuelve a suscribirse al abrir Ajustes si el permiso sigue concedido.

## 11. Pruebas

- **Núcleo:**
  - `racha` (huecos, hoy y ayer, fechas repetidas);
  - el número del reto;
  - la elección determinista con 1 fácil, 3 medios y 1 difícil de 5 activos;
  - el orden cronológico y los quemados;
  - el próximo instante de aviso con cambios de hora (Madrid en marzo y octubre);
  - el texto de la tarjeta.
- **API:**
  - la ventana de fechas;
  - el mismo reto para todos;
  - una sesión por usuario y fecha;
  - nada revelado antes de la 5.ª respuesta;
  - el resultado con el % de los demás;
  - la racha;
  - el invitado fuera de su límite;
  - la fusión y el borrado;
  - la exclusión de la reserva 2 en cada modo;
  - el script de la reserva (idempotente, con margen);
  - la tarea programada: avisos, recordatorio solo con racha de 2 o más y sin jugar, máximo 2 al día, borrado con 410 y lotes;
  - el cifrado de Web Push, verificado descifrando con las claves de una suscripción de prueba.
- **App:**
  - la tarjeta de Inicio en sus tres estados;
  - jugar sin revelar;
  - el resultado;
  - compartir con y sin Web Share;
  - Ajustes con el permiso concedido, rechazado y en iPhone sin instalar.
- **Navegador** (ordenador y móvil):
  - el reto de principio a fin;
  - el invitado con sus 20 gastados juega el reto;
  - axe en claro y oscuro;
  - el vigilante de fugas: nada de `momento`, `cierre`, activos ni resultados antes de completar.
- **Manual:** un aviso real en Chrome del PC con la API local.

## 12. En local

- **Claves VAPID:**
  - las genera `npm run claves-push -w @app/api` en `api/.dev.vars` (ignorado por git);
  - las de producción, en el 3b, como secreto del Worker (`api/.env.publicar`, nunca en el chat).
- **`DIARIO_INICIO` local:** la fecha del primer reto que se prepare.
- **Tarea programada en local:** con `wrangler dev --test-scheduled` se lanza a mano (`/__scheduled`); las pruebas la llaman directamente.

## 13. Preguntas que se hicieron al autor (respondidas el 2026-10-12)

El autor aceptó las 6 recomendaciones, que ahora están en la §2:
1. estilos mezclados;
2. aviso a las 9:00 por defecto;
3. reserva para unos 2 años (220 por activo);
4. la racha se pierde si un día no se juega;
5. el reto cuenta en Progreso al completarlo;
6. Web Push estándar en vez de FCM.

## 14. Resultado (2026-10-17)

Hecho en la rama `hito-6` con el plan `docs/superpowers/plans/2026-10-12-hito-6-reto-diario.md`, tarea por tarea y con TDD.

**Pruebas** (todas en verde):
- núcleo: 109;
- API: 224 (reto diario, reserva, migración, avisos con el ejemplo de la RFC 8291, limpieza de invitados);
- app: 499;
- navegador: 100, y 6 saltadas a propósito (ordenador y móvil; el reto de principio a fin, el invitado con sus 20 gastados, el vigilante de fugas, compartir y la imagen de 1080 × 1080, y axe en claro y oscuro de jugar, resultado, historial y Ajustes);
- fábrica: 164 (sin cambios).

Las de los paquetes, con `npm test --workspaces --if-present -- --testTimeout=30000`: el `npm test -- …` de la raíz no pasa la opción a cada paquete, y una prueba del ejercicio que ya existía tarda unos 8 s.

**Reserva real** (`npm run reserva-diario:local` sobre la base local, el 2026-10-17): 22 activos con 220 cada uno, 4840 en total: **3994 libres y 846 quemados** (17,5 %). Los quemados salen sobre todo del margen de 16 días tras el último público en swing:

| Activo | Libres | Quemados | | Activo | Libres | Quemados |
|---|---|---|---|---|---|---|
| audjpy | 181 | 39 | | gbpusd | 177 | 43 |
| audusd | 181 | 39 | | ger40 | 163 | 57 |
| brentusd | 165 | 55 | | jp225 | 183 | 37 |
| btcusd | 193 | 27 | | nas100 | 173 | 47 |
| ethusd | 181 | 39 | | nzdusd | 195 | 25 |
| eurchf | 176 | 44 | | spx500 | 198 | 22 |
| eurgbp | 177 | 43 | | uk100 | 199 | 21 |
| eurjpy | 192 | 28 | | usdcad | 170 | 50 |
| eurusd | 177 | 43 | | usdchf | 185 | 35 |
| gbpjpy | 183 | 37 | | usdjpy | 174 | 46 |
| xagusd | 200 | 20 | | xauusd | 171 | 49 |

Con 5 por día dan unos 800 días, menos los que se quemen al saltar para cuadrar la mezcla: algo más de los 2 años previstos. La tarea programada lanzada a mano (`/cdn-cgi/handler/scheduled`) dejó preparados los retos de ayer a hoy + 7.

**Capturas:** `docs/capturas/hito-6/` (Inicio, jugar, resultado, historial y Ajustes, en ordenador y móvil, claro y oscuro: 20). En el iPhone de Playwright (iOS 16.0), Ajustes dice que hace falta iOS 16.4, como debe.

**Guía:** `docs/guias/avisos-en-local.md`, para probar un aviso real en Chrome del PC.

**Desvíos del plan** (además de sus decisiones 1–13):
- La 0005 reconstruye también `retos_fondeo`: borrar `sesiones` con retos que la apuntan dejaba la clave ajena rota (una base con retos no habría podido migrar).
- La reserva vuelve a marcar en cada pasada todo lo que está en su cola (la carga del catálogo lo devuelve a público) y se marca tras cualquier carga, no solo la completa.
- El repaso de un setup del reto va en `/diario/:fecha/:setup`: la fecha es lo que identifica el resultado en la API.
- La lógica de los indicadores del setup (con la del invitado) pasó del ejercicio a `useIndicadoresSetup`, compartida con el reto diario.
- La pantalla de jugar y el repaso, en euros con 1 lote, como el ejercicio.
- Los ajustes de avisos (hora, recordatorio y zona de la suscripción) se guardan en el dispositivo, no en las preferencias de la cuenta: cada dispositivo tiene su suscripción.
- `POST /api/diario` responde 201 si crea la sesión y 200 si ya la tenía.

**Revisión final** (un revisor nuevo, sobre toda la rama), arreglado con su prueba:
- Dos setups del mismo activo con el mismo `momento` (en la reserva real hay 124 parejas libres): el «después» de uno enseñaba el del otro, que se habría servido después. Ahora se queman los gemelos del elegido, y la cola tiene un orden fijo.
- Responder un reto anterior a otro ya empezado se podía hacer llamando a la API; ahora también da 409 `fecha_pasada`.
- Índices (migración 0006) para las estadísticas de los demás y lo jugado por sesión, que recorrían todo el historial.
- La tarea programada: cada paso va aparte (si falla preparar los retos, los avisos salen igual), los recordatorios vencidos se leen una sola vez, la reserva se cuenta solo al preparar retos, los invitados inactivos se borran una vez al día y con 7 sentencias por lote.
- Cada fila del resultado se oye entera con un lector de pantalla.
- «Compartir» sin https (el móvil contra la API local) dice que no pudo copiar y ofrece la imagen.

**Para el 3b:**
- Las claves VAPID de producción, como secreto del Worker (`api/.env.publicar`, nunca en el chat), y `VAPID_SUJETO` con un correo real.
- El cron en remoto (`triggers.crons`) y `DIARIO_INICIO` con la fecha del lanzamiento.
- Medir la tarea programada: una ejecución puede hacer hasta 50 avisos y 50 recordatorios, y el plan gratuito permite 50 peticiones externas por invocación. Habrá que bajar el lote o encadenar invocaciones.
- Activar la limpieza automática de cuentas anónimas del proveedor de acceso (la de la base de datos ya la hace la tarea).

