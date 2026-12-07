# Simulación de carga: cuánta gente aguanta la app (2026-12-07)

## En tres frases

- **Con el plan gratis aguanta unos 725 jugadores al día** (con una mezcla normal: 6 de cada 10 solo prueban, 3 juegan
  a diario y 1 compite a tope). Si todos fueran jugadores habituales, unos 600; si todos compitieran a tope, unos 220.
  Por la mañana eran unos 550: por la tarde se recortaron escrituras (siguiente apartado).
- **Lo primero que se acaba siguen siendo las escrituras de la base de datos** (100.000 filas al día). Responder un
  setup de Entrenar escribe ahora 4 filas (eran 7), y responder sigue siendo lo que más escribe.
- **Para la beta sobra de largo.** El momento de actuar es cuando un día normal pase de unas 50.000 filas escritas
  (unos 350 jugadores): entonces, o se pagan 5 $ al mes (sube a unos 5.600 jugadores al día) o se recorta más (abajo).

## El recorte de escrituras (la misma tarde)

| Jugador, en un día | Filas escritas antes | Después | Caben en el plan gratis: antes → después |
|---|---:|---:|---:|
| Invitado que prueba | 91 | 71 | 1.082 → 1.385 |
| Habitual con cuenta | 231 | 162 | 426 → 607 |
| Competitivo | 525 | 419 | 177 → 221 |
| Un examen entero, aparte | 290 | 259 | — |
| **Mezcla** | 179 | 136 | **549 → 725 (+32 %)** |

Tres cambios, cada uno con sus pruebas:

- **Entrenar y el reto de fondeo guardan cada respuesta ya como «no puntúa».** Antes se guardaba como pendiente y, justo
  después, se marcaba como que no puntúa: dos pasos que costaban 3 escrituras de más para algo que nunca puntúa. Ahora
  una respuesta de Entrenar escribe 4 filas (eran 7) y una del reto de fondeo, 6 (eran 9).
- **Un índice menos en la tabla de respuestas.** Servía para contar lo que hicieron todos en el reto diario, y eso hace
  tiempo que se suma al contestar: una escritura menos en cada respuesta, de cualquier modo. Sin él, borrar una cuenta
  habría pasado a recorrer las sesiones del reto diario de todo el mundo; se fijó el orden de esa consulta y una prueba
  lo vigila.
- **Las preferencias ya no se guardan cada vez que se abre la app con cuenta**, solo cuando cambian: 6 o 7 escrituras
  y peticiones menos por jugador y día.

Lo que no se hizo: llevar un contador de respuestas por jugador para el tope de 200 al día. Ahorraría lecturas, pero
costaría una escritura más en cada respuesta, y lo que se acaba son las escrituras.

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

Después del recorte de la tarde (lo de antes, en el apartado anterior):

| Jugador | Peticiones | Filas leídas | Filas escritas | Ficheros leídos |
|---|---:|---:|---:|---:|
| Invitado que prueba (10 setups y se va) | 34 | 917 | 71 | 20 |
| Habitual con cuenta (reto diario, 20 setups, rankings, progreso) | 78 | 4.470 | 162 | 50 |
| Competitivo (lo anterior + torneo semanal + un duelo) | 147 | 17.339 | 419 | 110 |
| Un examen entero (30 setups), aparte | 66 | 9.997 | 259 | 60 |
| La app sola, sin nadie (la tarea de cada 15 minutos), al día | 96 | ≈ 26.800 | ≈ 1.600 | — |

El jugador medio de la mezcla gasta al día 59 peticiones, unas 3.700 filas leídas y 136 escritas. La tarea de cada 15
minutos hace una vez al día una pasada cara (unas 14.000 filas leídas): en la medición de la mañana no salió, y por eso
su fila decía 12.900 leídas y 1.540 escritas.

## Cuántos caben en cada cuota del plan gratis (al día)

| Cuota del plan gratis | Tope | Solo invitados | Solo habituales | Solo competitivos | Mezcla |
|---|---:|---:|---:|---:|---:|
| Filas escritas en la base (D1) | 100.000 | **1.385** | **607** | **221** | **725** |
| Filas leídas de la base (D1) | 5.000.000 | 5.423 | 1.112 | 271 | 1.335 |
| Peticiones a la API (Workers) | 100.000 | 2.938 | 1.280 | 650 | 1.688 |
| Usuarios activos en Firebase | 3.000 | 3.000 | 3.000 | 3.000 | 3.000 |
| Ficheros leídos (R2, 10 millones al mes) | ≈ 333.000 | 16.570 | 6.628 | 2.857 | 8.585 |

(Los competitivos cuentan una décima de examen al día: como mucho hay tres al mes.)

**Qué pasa si se pasa:** desde el 1 de septiembre de 2026, cuando la cuenta pasa de una cuota de D1, las consultas
fallan hasta las 00:00 UTC (la 1:00 en España). Para la gente, la app dejaría de guardar respuestas hasta esa hora.
No cobra nada: en el plan gratis, Workers y D1 no se pagan aunque te pases; simplemente fallan.

## Dónde se van las escrituras

| Acción | Filas escritas cada vez |
|---|---:|
| Responder un setup de Entrenar | 4 (la respuesta, su clave y 2 índices; la primera de cada jugador, unas 3 más) |
| Responder en el examen | ≈ 5 (queda pendiente hasta cerrarlo, que la puntúa) |
| Responder en el reto diario, el torneo o un duelo | 7 a 9 (quedan pendientes hasta el final y luego se marcan) |
| Empezar una sesión de Entrenar | 15 a 25 |
| Empezar un examen / cerrarlo | 36 / 68 |
| Empezar el torneo semanal / un duelo / el reto diario | 29 / 20 / 12 |
| Abrir cualquier pantalla con cuenta | 0 (antes, 1: guardaba las preferencias aunque no cambiaran) |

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
  425.000 filas leídas (el 8,5 %) y **45.500 escritas (casi la mitad del día)**. Repetida tras el recorte de la tarde:
  35.500 escritas (un tercio largo), tiempos parecidos y otra vez sin un error. Un pico así, por ejemplo tras compartir
  la app en un grupo grande, se nota en la cuota mucho antes que en la velocidad.

## Qué hacer si se queda corto, por orden

1. **Para la beta (decenas de personas): nada.** Sobra unas diez veces.
2. **Vigilar.** Cuando la subida del catálogo haya terminado, el correo de Cloudflare «D1 operations are nearing the
   daily cap» (llega al pasar del 90 % de las escrituras del día) es la alarma: querrá decir que la gente de verdad está
   gastando la cuota. Antes de llegar ahí, en el panel de Cloudflare, D1 → `entrenamiento` → Metrics, se ven las filas
   escritas de cada día: cuando un día normal pase de unas 50.000 (la mitad), toca decidir uno de estos dos pasos.
3. **Pagar 5 $ al mes (Workers Paid).** Incluye 10 millones de peticiones, 25.000 millones de filas leídas y 50 millones
   escritas al mes: con la misma mezcla, unos **5.600 jugadores al día** antes de pagar nada más, y lo que pase de ahí
   cuesta céntimos (no se corta). Por encima de 3.000 jugadores al día, Firebase también pide tarjeta (plan Blaze,
   gratis hasta unos 50.000 usuarios al mes).
4. **O recortar más** (gratis, pero es trabajo de código, con sus pruebas). Lo fácil ya está hecho (el recorte de la
   tarde). Lo que más escribe ahora, aparte de responder, es empezar sesiones (de 12 a 36 filas) y la tarea de cada 15
   minutos (unas 1.600 al día). Las respuestas del reto diario y de los duelos aún pasan por pendientes aunque no
   puntúan: guardarlas ya como «no puntúa» ahorraría unas 15 escrituras por jugador y día, pero hay que revisarlo con
   cuidado (el torneo semanal sí puntúa y ahí el orden importa).

## Lo que esta simulación no mide

- **La velocidad real.** El servidor local es un solo programa en el ordenador; Cloudflare reparte la app por sus
  servidores (la base de datos, en cambio, es una sola). Los tiempos de la avalancha sirven para comparar, no como cifra.
- **La CPU de cada petición** (el plan gratis corta a los 10 ms). Se mide al publicar, con `wrangler tail`, como dice
  el paso 4 de la guía del hito 3b.
- **El abuso.** Una persona con un programa puede gastar las 100.000 peticiones del día (el freno por IP deja 600 por
  minuto). Ya estaba aceptado para revisarlo en la beta (hito 12).
- Las lecturas crecen con el historial: un jugador con muchas respuestas lee más en cada respuesta que uno nuevo.
- **Cómo se ve y se entiende**: lo probó el paso 4, con tres jugadores de prueba en un navegador de verdad
  ([simulacion-en-navegador.md](simulacion-en-navegador.md)).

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
