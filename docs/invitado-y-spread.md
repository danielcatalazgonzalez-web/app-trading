# El invitado al entrar y el spread de las competiciones (2026-12-07)

Los dos arreglos de «Antes de compartirla en grupos grandes» del [informe de la prueba en el
navegador](simulacion-en-navegador.md): **8 y 1b**. Rama `worktree-invitado-y-spread`, desde main bd0568b, en una copia
aparte (la carpeta principal se quedó en main por la subida nocturna). Sin migraciones. Plan:
[docs/superpowers/plans/2026-12-07-invitado-y-spread.md](superpowers/plans/2026-12-07-invitado-y-spread.md).

## En pocas palabras

- **8. El invitado se crea al entrar, no al abrir la app.** Una visita que solo mira la bienvenida (o lee las páginas
  legales) ya no pide nada a la API ni entra en Firebase: de 3 peticiones y **11 filas escritas** a **ninguna**. Quien
  pulsa «Entrar sin cuenta» gasta lo mismo que antes, solo que en ese momento, y mientras tanto el botón dice
  «Entrando…». Al abrir el panel de registro («Crea tu cuenta» o «Entrar»), la cuenta se prepara ya, para que la ventana
  de Google pueda abrirse en el mismo toque.
- **1b. Las competiciones ya no eligen setups con el spread por encima de medio stop.** El reto diario, el torneo
  semanal, los duelos y el examen miran en el servidor, al montarse, el resultado de cada setup elegido. Si el spread se
  come más de medio stop, lo cambian por otro y ese setup no vuelve a salir en ninguna. Al móvil no llega ninguna cifra
  nueva. Cuesta unas 32 lecturas de R2 por examen nuevo y 10 u 11 por duelo; en D1, lo mismo que antes.

Pruebas, al final: núcleo 308, API 580 (eran 551) y app 777 (eran 764), todas bien; e2e: 173 bien y 13 omitidas (las de
solo móvil o solo portátil), ninguna falla, en las dos vueltas (antes y después de la última tanda de arreglos). Cada
arreglo tuvo su implementador y su revisor, y al final un revisor de toda la rama.

## Lo que cuesta una visita que solo mira la bienvenida

Servidor local, con las cabeceras `x-medida-*` (D1 y R2 tal como los cobra Cloudflare). Un navegador limpio abre la app,
se queda 8 segundos en la bienvenida y se va. Tres visitas en cada fase, las tres iguales.

| | Antes | Después |
|---|---:|---:|
| Peticiones a la API | 3 | **0** |
| Entrada anónima (en producción, un usuario anónimo de Firebase de los 3.000 al día gratis) | 1 | **0** |
| Consultas a D1 | 7 | **0** |
| Filas leídas | 4 | **0** |
| Filas escritas | 11 | **0** |

Antes eran `GET /api/yo` (403, sin alta), `POST /api/alta` y otra vez `GET /api/yo`. Ahora, además, la app ni siquiera
pone en marcha Firebase hasta que hace falta. Con 1.000 curiosos que solo miran, son 11.000 escrituras menos
(el 11 % del día del plan gratuito) y 1.000 usuarios anónimos de Firebase menos.

**Quien sí entra gasta lo mismo que antes.** Al pulsar «Entrar sin cuenta»: la entrada anónima, `GET /api/yo` (403),
`POST /api/alta` (8 filas), `GET /api/yo` (3), la edad (`PUT /api/yo`, 1) y lo que pide Inicio. En total, 12 filas
escritas, las mismas que antes entre abrir y entrar.

## Lo que cuesta montar una competición

Tres cuentas de prueba, cada una con su examen y su duelo nuevos:

| | Antes | Después |
|---|---|---|
| Examen nuevo (30 setups) | 10 consultas, 339 filas leídas, 36 escritas, **0 lecturas de R2** | 10 consultas, 262-339 leídas, 36 escritas, **31-36 lecturas de R2** |
| Duelo nuevo (10 setups) | 12 consultas, unas 132 leídas, 20 escritas, **0 lecturas de R2** | 12 consultas, unas 138 leídas, 20 escritas, **10-11 lecturas de R2** |

Cada lectura de más es un setup descartado por el spread. El reto diario se monta una vez al día (unas 6 lecturas) y el
torneo, una vez por semana (unas 22). El plan gratuito de R2 da 10 millones de lecturas al mes (unas 330.000 al día).

## Cuántos setups caen con el filtro

En el catálogo local, con el spread por encima de medio stop (es decir, que cuesta más de 0,5 R):

| Dónde | Cuántos |
|---|---:|
| Cola libre del reto diario | 10,2 % |
| Cola libre del torneo semanal | 8,9 % |
| Reserva del examen (difíciles y medios) | 6,4 % |
| Catálogo público (de donde salen los duelos) | 5,7 % |

Casi todo es intradía: EUR/CHF (el 83 % de los suyos del examen), EUR/GBP, NZD/USD, USD/CHF, USD/CAD y la plata.

## Antes y después

«Entrar sin cuenta» mientras espera (para que se vea, la confirmación de la edad tarda unos segundos a propósito). Antes, el
invitado ya estaba creado al abrir y el botón solo se ponía gris; ahora se crea en ese toque y lo dice.

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/invitado-y-spread-2026-12-07/antes/01-entrar-sin-cuenta-movil.jpg) | ![](capturas/invitado-y-spread-2026-12-07/despues/01-entrar-sin-cuenta-movil.jpg) |
| Portátil | ![](capturas/invitado-y-spread-2026-12-07/antes/01-entrar-sin-cuenta-portatil.jpg) | ![](capturas/invitado-y-spread-2026-12-07/despues/01-entrar-sin-cuenta-portatil.jpg) |

El 1b no cambia nada que se vea: solo qué setups salen.

## Decisiones que he tomado por el camino

Cada una, con lo que cuesta si no te gusta.

1. **Qué crea el invitado.** «Entrar sin cuenta», cualquier cosa que pida algo a la API (jugar o abrir el enlace del
   email) y abrir el panel de registro. Este último porque registrarse con Google vincula la cuenta del dispositivo, y la
   ventana de Google tiene que abrirse en el mismo toque: si se esperase al toque, el navegador la bloquearía. Si no te
   gusta: quien abre el panel y se va sin registrarse deja un invitado, como antes (pero ya solo él).
2. **Quien ya eligió en este dispositivo arranca como siempre**, al abrir: con la bienvenida vista o la cuenta preparada
   no hay nada que esperar.
3. **«Entrando…» dura lo que tarda crear el invitado.** En producción, tras el toque: poner en marcha Firebase, la entrada
   anónima, Turnstile y el alta. En un móvil serán seguramente un par de segundos; antes era casi al momento, porque todo
   eso se hacía al abrir. Solo se ha medido en local, donde no hay Firebase ni Turnstile. Si se nota mucho, se puede
   precalentar Firebase y Turnstile al marcar la casilla de la edad, sin crear nada.
4. **Un caso raro cambia.** Un navegador que conserva la sesión de Firebase pero ha perdido lo demás que guarda la app se
   queda en la bienvenida hasta que toca algo. Al tocar, recupera esa misma cuenta, la de invitado o la registrada. Si era
   registrada y se tocó «Entrar», la app vuelve a donde iba con el panel aún abierto encima: basta con cerrarlo.
5. **Las visitas del día (la medición del hito 11) ya solo cuentan a quien hace algo**: cada visita se apuntaba con el
   primer `GET /api/yo`. Si las cifras bajan, no es menos tráfico: es que los curiosos ya no se apuntan.
6. **«El torneo» es el torneo semanal.** El Competitivo (el reto de fondeo de 500 setups por jugador) no se filtra:
   miraría unos 750 resultados de golpe al inscribirse, demasiado para una petición del plan gratuito. Ahí el spread ya
   se ve antes de decidir (arreglo 1a) y el riesgo lo elige el jugador. Entrenar y el fondeo libre tampoco se filtran: no
   son competiciones.
7. **El umbral es «más de 0,5 R»** (justo 0,5 vale), medido con el stop real. La tarjeta, antes de decidir, calcula su
   aviso ámbar con el stop que ve, que va multiplicado por el factor secreto (es la estimación con «≈»). Por eso en una
   competición todavía puede salir el aviso en algún setup de hasta unos 0,6 R reales.
8. **El coste sale del resultado, exacto**: si algún lado tocó el stop, lo que perdió de más que −1 R; si los dos
   acabaron por tiempo, la mitad de lo que suman. Comprobado con 237 setups contra la fábrica. Vale igual para Bitcoin y
   Ethereum. Para no gastar CPU (10 ms por petición en el plan gratuito), el fichero se descomprime entero, pero solo se
   interpreta el final, donde van los resultados: un tercio del coste de leerlo todo.
9. **Los descartados se queman**: no salen nunca y no se vuelven a mirar. En el reto diario puede quedar uno quemado
   detrás de otros libres de su activo; no deja ver el futuro de nadie, porque nunca se enseña.
10. **Topes de lecturas**: 15 por reto diario, 40 por torneo, 20 por duelo y, en el examen, el doble de lo que busca en cada
   tanda (primero los difíciles y después los medios: unas 32 lecturas de normal, 120 en el peor caso). Con estas
   proporciones no se tocan. Si se tocaran, ese reto o ese torneo no se crea en ese intento (el siguiente sigue sin releer
   lo ya mirado); un duelo o un examen da el «no quedan setups» de siempre.
11. **Lo poco que deja intuir.** Saber que en las competiciones el spread nunca pasa de medio stop acota un poco el factor
    secreto del stop en los setups de stop muy pequeño. Es poco y solo en los que están al límite; la cifra exacta sigue
    sin salir del servidor.
12. **Un resultado roto no frena nada.** Si el fichero de un setup no se puede leer (el comprimido roto o el JSON mal), cuenta
    como descartado y se apunta en el registro; en el reto y en el torneo, además, se quema. Sin esto, un solo fichero roto
    pararía el reto de todos: cada intento elegiría el mismo. En duelos y exámenes solo se salta (si vuelve a salir, se
    vuelve a apuntar).
13. **La tarea programada también lee solo el final** de los resultados al cerrar el torneo y los duelos caducados. Así la
    primera pasada de cada semana, que puede preparar el torneo nuevo, cerrar el anterior y preparar el reto del día,
    queda holgada por debajo de los 10 ms de CPU.
14. **Un riesgo que se mide al publicar.** Cloudflare cuenta las lecturas de R2 como subpeticiones. En el plan gratuito da
    50 por petición y, aparte, 1.000 «a servicios internos», y no dice en cuál caen las de R2 (lo normal es que en las
    1.000). Si cayeran en las 50, un examen con mala suerte (unas 37 lecturas o más) fallaría. Se verá en la beta.

## Lo que queda para más adelante

Lo vieron los revisores y no hace falta antes de compartir la app (detalle en el plan y en el historial de la rama):

- **En la beta, medir** el tiempo de CPU de montar un examen y de la primera pasada de la tarea programada de cada lunes, y
  si las lecturas de R2 cuentan en el tope de 50 subpeticiones (decisión 14).
- **El examen de quien juega muchos**: los setups con el spread alto nunca se sirven ni cuentan como vistos, así que a quien
  agota los difíciles le van quedando sobre todo esos, y cada examen nuevo lee más (hacia 60 + 32). El arreglo de verdad es
  recordar cuáles son altos: con el punto 1c del informe (que la fábrica los descarte, si algún día se regenera el
  catálogo) o con una marca en la base (necesitaría una migración).
- **El Competitivo** sin filtrar (decisión 6): la misma vía, el 1c.
- **Precalentar Firebase y Turnstile** al marcar la edad, si «Entrando…» se hace largo en producción (decisión 3).
- **Turnstile con el panel de registro abierto.** Si Cloudflare pide un toque justo entonces (casi nunca: solo cuando
  sospecha), la casilla ya sale por encima del panel y se puede tocar, pero con teclado o lector de pantalla no se llega a
  ella mientras el panel siga abierto. Se recupera: al caducar sale «Reintentar», que la vuelve a pedir sin el panel. El
  arreglo sería meter la casilla dentro del panel abierto. Conviene probarlo en un móvil (393×852) con la clave de prueba de
  Cloudflare que siempre pide toque (`3x00000000000000000000FF`).
- **Las respuestas de juego** (Entrenar, el fondeo, el reto, el torneo, los duelos y el examen) siguen leyendo el resultado
  entero y fallarían con un fichero roto (solo esa petición, como hasta ahora).
- Detalles de pruebas: una de dos retos creándose a la vez con un setup alto, y una copia repetida de un acceso de prueba
  en `Cuenta.test.tsx`.
- Del informe de la prueba en el navegador, los puntos 9 a 15 (hechos el 2026-12-08: [arreglos-9-a-15.md](arreglos-9-a-15.md)).

## Cómo repetir las medidas

1. `npm run build:local -w @app/app` y el servidor local (`npm run dev:local -w @app/api`).
2. La visita que solo mira: un navegador limpio que abre `http://localhost:8787/`, espera en la bienvenida y suma las
   cabeceras `x-medida-*` de cada respuesta de `/api/` (o `GET /api/dev/medidas` tras un `DELETE` del mismo sitio). La
   prueba de extremo a extremo «una visita que solo mira la bienvenida (y lee la privacidad) no llama a la API»
   (`app/e2e/invitado.spec.ts`) vigila que siga en cero.
3. Las competiciones: una cuenta de prueba (`POST /api/dev/token` con `proveedor: "google.com"`, `POST /api/alta`), un
   examen (`POST /api/sesiones` con `{"tipo":"examen"}`) y, con apodo, un duelo (`POST /api/duelos`); sus cabeceras
   `x-medida-r2b` son las lecturas de R2.
4. Antes, con el servidor parado, copiar `api/.wrangler/state/v3/d1`, y devolverla al acabar: cada medida deja
   invitados y cuentas de prueba en la base local.
