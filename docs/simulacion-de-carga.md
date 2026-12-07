# Simulación de carga: cuánta gente aguanta la app (2026-12-07)

## En tres frases

- **Con el plan gratis aguanta unos 550 jugadores al día** (con una mezcla normal: 6 de cada 10 solo prueban, 3 juegan
  a diario y 1 compite a tope). Si todos fueran jugadores habituales, unos 430; si todos compitieran a tope, unos 180.
- **Lo primero que se acaba son las escrituras de la base de datos** (100.000 filas al día). Responder un setup escribe
  unas 7,5 filas, y eso es el 80 % de lo que escribe un jugador.
- **Para la beta sobra de largo.** El momento de actuar es cuando pases de unos 300 jugadores al día: entonces, o se
  pagan 5 $ al mes (sube a unos 5.000 jugadores al día) o se recortan escrituras (abajo, cómo).

## Cómo se ha medido

Todo en el ordenador, contra el servidor local con el catálogo completo (131.937 setups) y unos 2.000 jugadores
sembrados en los rankings. No se ha tocado producción, ni Firebase, ni nada que gaste cuota de verdad.

1. **Primero se grabó la app de verdad**: un navegador automático jugó como invitado y como jugador con cuenta, y se
   apuntó cada petición que hace la app (por ejemplo, al abrir cualquier pantalla pide quién eres y, con cuenta, guarda
   las preferencias).
2. **Después, jugadores ficticios** que repiten esas mismas peticiones a ritmo de persona: el servidor local dice, en
   cada respuesta, cuántas filas leyó y escribió (como las cobra Cloudflare, con los índices) y cuántos ficheros leyó.
3. **Y una avalancha**: muchos jugadores ficticios a la vez, para ver si algo falla o se atasca.

## Lo que gasta cada tipo de jugador en un día

| Jugador | Peticiones | Filas leídas | Filas escritas | Ficheros leídos |
|---|---:|---:|---:|---:|
| Invitado que prueba (10 setups y se va) | 34 | 914 | 91 | 20 |
| Habitual con cuenta (reto diario, 20 setups, rankings, progreso) | 84 | 4.404 | 231 | 50 |
| Competitivo (lo anterior + torneo semanal + un duelo) | 154 | 17.839 | 525 | 110 |
| Un examen entero (30 setups), aparte | 67 | 9.991 | 290 | 60 |
| La app sola, sin nadie (la tarea de cada 15 minutos), al día | 96 | ≈ 12.900 | ≈ 1.540 | — |

El jugador medio de la mezcla gasta al día 62 peticiones, unas 3.750 filas leídas y 179 escritas.

## Cuántos caben en cada cuota del plan gratis (al día)

| Cuota del plan gratis | Tope | Solo invitados | Solo habituales | Solo competitivos | Mezcla |
|---|---:|---:|---:|---:|---:|
| Filas escritas en la base (D1) | 100.000 | **1.082** | **426** | **177** | **549** |
| Filas leídas de la base (D1) | 5.000.000 | 5.456 | 1.132 | 264 | 1.328 |
| Peticiones a la API (Workers) | 100.000 | 2.938 | 1.189 | 621 | 1.619 |
| Usuarios activos en Firebase | 3.000 | 3.000 | 3.000 | 3.000 | 3.000 |
| Ficheros leídos (R2, 10 millones al mes) | ≈ 333.000 | 16.570 | 6.628 | 2.857 | 8.585 |

(Los competitivos cuentan una décima de examen al día: como mucho hay tres al mes.)

**Qué pasa si se pasa:** desde el 1 de septiembre de 2026, cuando la cuenta pasa de una cuota de D1, las consultas
fallan hasta las 00:00 UTC (la 1:00 en España). Para la gente, la app dejaría de guardar respuestas hasta esa hora.
No cobra nada: en el plan gratis, Workers y D1 no se pagan aunque te pases; simplemente fallan.

## Dónde se van las escrituras

| Acción | Filas escritas cada vez |
|---|---:|
| Responder un setup | ≈ 7,5 (la respuesta, su clave y los 4 índices de la tabla, y luego la puntuación) |
| Empezar una sesión de Entrenar | 15 a 25 |
| Empezar un examen / cerrarlo | 36 / 68 |
| Empezar el torneo semanal / un duelo / el reto diario | 29 / 20 / 12 |
| Abrir cualquier pantalla con cuenta (guarda las preferencias) | 1 |

## La avalancha (muchos a la vez)

Invitados nuevos que entran todos a la vez, juegan 10 setups (pensando de 2 a 4 segundos cada uno) y vuelven a Inicio:

| A la vez | Peticiones | Duró | Espera típica | El 95 %, en menos de | La peor | Errores |
|---:|---:|---:|---:|---:|---:|---:|
| 50 | 1.600 | 31 s | 0,13 s | 0,7 s | 1,0 s | 0 |
| 200 | 6.400 | 83 s | 2,0 s | 3,3 s | 4,6 s | 0 |
| 500 | 16.000 | 203 s | 4,0 s | 12,5 s | 21 s | 0 |

- **No se rompe nada.** Ni un error del servidor, y las 5.000 respuestas de los 500 jugadores se guardaron todas.
- **Lo que se nota es la espera.** El servidor del ordenador no pasa de unas 80 peticiones por segundo, así que con más
  de 50 personas a la vez todo va más lento. En Cloudflare la app corre repartida y esto no se traslada tal cual; lo que
  sí es uno solo es la base de datos.
- **La cuota se va deprisa.** Esos 500 jugadores, en tres minutos y medio, gastaron 16.000 peticiones (el 16 % del día),
  425.000 filas leídas (el 8,5 %) y **45.500 escritas (casi la mitad del día)**. Un pico así, por ejemplo tras compartir
  la app en un grupo grande, se nota en la cuota mucho antes que en la velocidad.

## Qué hacer si se queda corto, por orden

1. **Para la beta (decenas de personas): nada.** Sobra unas diez veces.
2. **Vigilar.** En el panel de Cloudflare, D1 → `entrenamiento` → Metrics, se ven las filas escritas de cada día. Cuando un día normal pase de unas 50.000 (la mitad), toca decidir uno de estos dos pasos.
3. **Pagar 5 $ al mes (Workers Paid).** Incluye 10 millones de peticiones, 25.000 millones de filas leídas y 50 millones
   escritas al mes: con la misma mezcla, unos **5.400 jugadores al día** antes de pagar nada más, y lo que pase de ahí
   cuesta céntimos (no se corta). Por encima de 3.000 jugadores al día, Firebase también pide tarjeta (plan Blaze,
   gratis hasta unos 50.000 usuarios al mes).
4. **O recortar escrituras** (gratis, pero es trabajo de código, con sus pruebas):
   - no guardar las preferencias cada vez que se abre una pantalla, solo cuando cambian: unas 6 escrituras y 6
     peticiones menos por jugador y día (≈ 3 % y 7 %). Es el más fácil;
   - revisar los 4 índices de la tabla de respuestas: cada uno cuesta al menos una escritura por respuesta. Cada índice
     que se pueda quitar (si las consultas que lo usan pueden ir por otro) da un 12 % más de jugadores; dos, un 28 %;
   - el tope de 200 respuestas al día se comprueba contando todas las respuestas del día en cada respuesta: un contador
     por jugador bajaría mucho las lecturas de los que más juegan (hoy, con unas 50 respuestas en el día, cada nueva
     respuesta lee unas 250 filas).

## Lo que esta simulación no mide

- **La velocidad real.** El servidor local es un solo programa en el ordenador; Cloudflare reparte la app por sus
  servidores (la base de datos, en cambio, es una sola). Los tiempos de la avalancha sirven para comparar, no como cifra.
- **La CPU de cada petición** (el plan gratis corta a los 10 ms). Se mide al publicar, con `wrangler tail`, como dice
  el paso 4 de la guía del hito 3b.
- **El abuso.** Una persona con un programa puede gastar las 100.000 peticiones del día (el freno por IP deja 600 por
  minuto). Ya estaba aceptado para revisarlo en la beta (hito 12).
- Las lecturas crecen con el historial: un jugador con muchas respuestas lee más en cada respuesta que uno nuevo.

## Cómo repetirla

Con el servidor local en marcha (`npm run dev:local -w @app/api`, en una terminal aparte):

```
npm run simular-carga -w @app/api                          # todo: coste por jugador, capacidad y avalancha 50/200/500
npm run simular-carga -w @app/api -- --sin-avalancha       # solo el coste y la capacidad (unos 6 minutos)
npm run simular-carga -w @app/api -- --solo-avalancha      # solo la avalancha
npm run simular-carga -w @app/api -- --avalancha 50,200    # otros tamaños
```

Deja jugadores ficticios (ids `carga-…`) en la base local: si la quieres limpia, copia antes la carpeta
`api/.wrangler/state/v3/d1` con el servidor parado y devuélvela después. El detalle de cada pasada (por ruta, con
tiempos y estados) queda en `api/.carga/`, fuera de git. El servidor local mide gracias a `api/src/medir-local.ts`, que
solo usa la entrada local; producción no lo lleva (lo comprueba `api/test/entradas.test.ts`).
