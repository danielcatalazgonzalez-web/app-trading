# Hito 7 — Reto de fondeo simulado (documento de diseño)

- **Fecha:** 2026-09-26
- **Estado:** aprobada por el autor (2026-10-01)
- **Parte de:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (hito 7 de §16; tercero del orden 5 → 10 → 7 → 6 → 8 → 9 → 4 → 11). Amplía y concreta su §4.12. Se apoya en el hito 5 (`2026-09-26-hito-5-examen-progreso-cuentas-design.md`) y lo usarán el hito 8 (ranking de fondeo) y el 9 (fondeo competitivo), según `2026-09-26-rangos-rankings-competiciones-design.md`. Donde este documento y los anteriores difieran, manda este.

## 1. Objetivo

Una cuenta de fondeo simulada, como las de las empresas que financian a traders: capital virtual, reglas de pérdida y un objetivo. Se juega sobre un **mes real** de mercado, que no se revela hasta el final, con los setups en su orden cronológico. El usuario decide en cada setup si entra y cuánto arriesga. Al terminar ve cuánto habría ganado o perdido ese mes y la revisión de sus decisiones.

**Éxito:** un usuario registrado puede empezar un reto, jugarlo en varias sesiones y dispositivos, abandonarlo o terminarlo, y ver el final con el mes, la curva del saldo y la revisión. Todo lo que cuenta lo calcula el servidor, y en ningún momento la app recibe algo que le permita saber de antemano cómo acaba un setup.

## 2. Decisiones

| Fecha | Decisión | Por qué |
|---|---|---|
| 2026-09-26 | **Solo registrados.** El invitado ve la tarjeta con candado y «Regístrate gratis para desbloquear». | El reto es largo, se guarda en la cuenta y contará para el ranking. |
| 2026-09-26 | **Abandonar = no superado**, con el % que llevaba. Cerrarse solo por 30 días sin jugar, igual. | Nadie esquiva el ranking abandonando lo que va mal. Abandonar equivale a no entrar en lo que queda. |
| 2026-09-26 | **Tras decidir, como en Entrenar:** la proyección del «después», el resultado en R y en $, y el saldo nuevo. | Se aprende de cada setup. |
| 2026-09-26 | **El reto no tiene setups ya vistos** (respondidos en cualquier modo). El mes elegido es el que menos tiene. | Justo para el ranking: quien ha jugado mucho no puede reconocerlos. |
| 2026-09-26 | **Al terminar se revela el mes:** «Del 14 de marzo al 12 de abril de 2023 · Oro y EUR/USD». Durante el reto, solo «Día 7 de 22». | Da realismo al «habrías ganado X $». |
| 2026-09-26 | **El servidor lleva el reto** (enfoque A): elige el mes y fija la lista al crearlo, y aplica las reglas en cada decisión. | Lo más seguro para el ranking; los meses no se precalculan porque los vistos cambian con cada usuario. |
| 2026-09-26 | **Riesgo por setup: No entrar, 0,25 %, 0,5 %, 1 % o 2 %** del saldo actual. Cambia la §4.12 (0,5, 1 o 2 %). | Botones rápidos, también con teclado; el tope del 2 % evita que el reto sea una lotería. El tamaño libre sigue en la fase 3. |
| 2026-09-26 | **Saltar solapes:** del mismo activo, un setup solo entra si empieza después de que se cierre la operación anterior; y el «después» que se enseña se recorta en el inicio del siguiente setup de ese activo. | Si no, el «después» de uno enseñaría el futuro del siguiente. Con el «después» entero quedaban un tercio de los setups (medido con 12.000 por activo). **Medido de nuevo el 2026-10-01** con los 6.000 por activo del hito 10 y las reglas de la §5: un activo da unos 35 setups al mes en intradía y 25 en swing, no la mitad que se esperaba, porque con menos setups hay menos solapes. En swing llegan a 20 entre el 78 % y el 99 % de las ventanas de 30 días de cada activo (el DAX, el 56 %); con los 12 candidatos de la §5 siempre sale un mes. Por eso se mantiene el mínimo de 20 y basta un activo. |
| 2026-09-26 | **Entrenar, el examen y los retos nunca sacan setups de tu examen o tu reto abiertos.** | Evita ver en Entrenar cómo acaba un setup y encontrárselo después (resuelve también un menor del hito 5). |
| 2026-09-26 | **El día del reto es el día UTC del setup.** | Sencillo y sin ambigüedad; el límite diario y los 5 por día usan ese día. |
| 2026-09-26 | **Sin conexión no se juega el reto.** No hay cola de respuestas. | El saldo decide los $ de cada operación y el final; lo calcula el servidor. |
| 2026-10-13 | **El reto se ve como el ejercicio:** arriba, «Día 7 de 22 · 3 de 5 hoy» y una ✕ para abandonar (con su confirmación) en una fila; debajo, el saldo, la barra y la tarjeta del setup. Abajo, «No entrar» y los cuatro riesgos en **una sola fila**. En el móvil, un gráfico con el alto que queda libre. | Petición del autor: que quede igual en todos los sitios y quepa en la pantalla del móvil sin bajar. |
| 2026-10-15 | **La tarjeta del setup del reto, en R:** «Stop −1 R (+1,49 $)» y «Objetivo +1,5 R (−2,24 $)»: el número grande es lo que se pierde o se gana (en R, porque los $ dependen del riesgo que se elija) y entre paréntesis la distancia, con el signo hacia donde va el precio, como en el ejercicio. | Decisión del autor: en una venta, «Stop +1,49 $» se leía como dinero ganado, y la cuenta del reto también va en dólares. |
| 2026-10-16 | **El resultado del reto, en $ como el del ejercicio en €:** en grande lo que cambió el saldo («+103 $», contando), debajo la R («+1,03 R») y lo que se llevó el spread («Incluye el spread: −17 $»); debajo de la tarjeta, «Saldo 10.103 $». Sin entrar no había dinero en juego: la cifra grande sigue en R («Te has librado de −1,15 R»). El repaso de un setup del reto, igual, con los $ que hizo. El saldo y el «Hoy» de arriba cambian al revelarse el resultado, no al decidir. | Decisión del autor: la tarjeta en R quedaba vacía al lado de la del ejercicio; y el saldo de arriba, al cambiar al decidir, chafaba el final de la animación. |
| 2026-10-16 | **Riesgo libre, del 0,1 % al 10 %** del saldo, en pasos de 0,05 % (cambia la fila del 2026-09-26: los cuatro botones y el tope del 2 %). La barra de abajo: «Riesgo 1 % · 100 $», un deslizador con «−» y «+» (pasos de 0,05 % hasta el 1 %, de 0,25 % hasta el 5 % y de 0,5 % hasta el 10 %), los lotes exactos y el margen aproximado («0,24 lotes · margen ≈ 480 $»: la app no sabe el precio real, así que usa un precio de referencia fijo por activo y el apalancamiento típico de una cuenta de fondeo: 1:100 divisas, 1:50 metales, 1:20 índices, 1:10 petróleo, 1:2 cripto) y «No entrar» / «Entrar con 1 %». Recuerda el último riesgo (1 % la primera vez). Avisa en rojo si el stop (−1 R) te llevaría al límite diario o al total, y en ámbar si el margen pasa del saldo (avisa, no bloquea: es aproximado). Teclas: ← y → mueven el riesgo, Enter entra, N no entra. La tarjeta del setup del reto pasa a $ con la R entre paréntesis («−100 $ (−1 R)», «+150 $ (+1,5 R)»; cambia la fila del 2026-10-15) y se recalcula al mover el riesgo; en la barra del saldo, el relleno acaba donde te dejaría el stop, con un tramo rojo hasta el saldo y uno verde hasta donde te llevaría el objetivo. En el repaso, la tarjeta del setup en $ con el riesgo que se usó. | Decisión del autor: que cada uno arriesgue lo que quiera y vea al momento lo que se juega, el margen y lo que le queda hasta los límites. Los rankings (hito 9) tendrán que tener en cuenta que se puede arriesgar hasta el 10 %. |

## 3. Alcance

**Incluye:** la fecha y el cierre de cada setup en la base de datos (privados), las reglas en el núcleo, la API del reto, la migración 0004 (la 0003 es del hito 10), las pantallas (configurar, jugar, final e historial), la tarjeta de Inicio, las decisiones del reto en Progreso y la exclusión de setups de exámenes y retos abiertos.

**No incluye:** el ranking de fondeo (hito 8), el fondeo competitivo con los mismos setups para todos (hito 9), stop, objetivo o tamaño de posición libres (fase 3) y los solapes entre operaciones (una operación se resuelve entera antes de la siguiente).

## 4. Reglas del reto (núcleo)

- **Capital inicial:** 10.000, 25.000, 50.000, 100.000 o 200.000 $.
- **Estado:** capital, saldo, saldo al empezar el día, día en curso (fecha UTC) y posición en la lista. Los importes se guardan en **céntimos enteros**.
- **Decisión en cada setup:**
  - **No entrar:** el saldo no cambia.
  - **Entrar con 0,25, 0,5, 1 o 2 %:** cambio = redondeo(R × riesgo × saldo) en céntimos. R es la de la dirección de la estrategia (como en el nivel 1). El riesgo es un % del saldo del momento, así que el resultado se acumula.
- **Cambio de día:** si el setup es de un día UTC posterior al del anterior, antes de aplicarlo el saldo al empezar el día pasa a ser el saldo actual.
- **Comprobaciones tras cada operación, en este orden:**
  1. saldo ≤ 90 % del capital → **no superado, límite total**;
  2. saldo ≤ 95 % del saldo al empezar el día → **no superado, límite diario**;
  3. saldo ≥ 110 % del capital → **superado**.
- **Otros finales:** sin más setups → **no superado, se acabó el mes**; abandonar o 30 días sin jugar → **no superado, abandonado**.
- **% final** = (saldo ÷ capital − 1) × 100, con dos decimales. Se guarda con la fecha de cierre (para el ranking del hito 8).
- **Para la revisión y el progreso:** entrar con cualquier riesgo es «Entraría» y no entrar es «No entraría», de nivel 1.
- **Funciones del núcleo:** `aplicarDecision(estado, { riesgo, r, dia })` devuelve el estado nuevo y el final si lo hay; `construirListaReto(candidatos, vistos, semilla)` hace la lista de la §5; `recorteDespues(setup, siguienteMismoActivo)` da los segundos del «después» que se pueden enseñar.

## 5. El mes y la lista de setups (servidor)

- **Datos privados por setup:** `momento` (fecha y hora UTC) y `cierre` (minutos hasta que se cierra la operación en la dirección de la estrategia). La fábrica los exporta en `privado/tiempos.json` y la carga los mete en D1. Nunca aparecen en ninguna respuesta de la API ni en los ficheros públicos.
- **Crear un reto:** capital, estilo (intradía o swing) y de 1 a 3 activos.
- **Candidatos:** 12 inicios al azar entre la primera fecha de los setups públicos de esos activos y estilo y la última menos 30 días. Cada candidato es una ventana de 30 días naturales.
- **Lista de cada candidato,** con `construirListaReto`:
  1. setups públicos (no de la reserva) de esos activos y estilo en la ventana, por `momento`;
  2. quita los ya vistos (respondidos en cualquier modo) y los de tu examen abierto;
  3. del mismo activo, salta el que empieza antes de `momento + cierre` del último que se quedó;
  4. como mucho 5 por día UTC: si hay más, se quedan 5 al azar sin cambiar el orden.
- **Elección:** entre los candidatos con **20 setups o más** en su lista, el que tenía menos setups ya vistos; si empatan, uno al azar. Si ninguno llega a 20: 422 `sin_meses`, «No quedan meses con setups sin ver para esos activos; prueba con otros».
- **Se guarda:** la lista en `sesion_setups` (con su orden), la ventana (para revelarla al final) y el estado inicial.
- **Un reto abierto a la vez** (409 `reto_abierto`). Crear un reto cuenta para el tope de sesiones (20 por hora, 100 al día). Si no hay mes posible, el intento cuenta igual, como en el examen.
- **Inactividad:** al pedir el reto abierto o al crear otro, si la última jugada (o la creación) es de hace más de 30 días, se cierra como abandonado, con fecha de cierre = última jugada + 30 días.

## 6. Contra los chivatazos

- **Solo el setup que toca:** el «antes» de un setup del reto se entrega solo si es el siguiente sin responder. El de más adelante enseñaría en su gráfico cómo acabó el actual. La app nunca recibe la lista.
- **«Después» recortado:** tras decidir, se enseñan solo las velas que se cierran antes de que empiece el siguiente setup del mismo activo en la lista (si lo hay). Las del resto de activos, enteras.
- **Nada de fechas:** la app ve «Día 7 de 22 · 3 de 5 hoy», nunca la fecha, hasta que el reto termina.
- **Exclusión:** `elegirSetups` (Entrenar), `elegirNoVistos` (examen) y la creación del reto descartan los setups de los exámenes y retos abiertos del usuario.

## 7. API

Todas las rutas son solo para registrados (403 `solo_registrados`).

- **`POST /api/fondeo`** `{ capital, estilo, activos }` → 201 `EstadoReto`. Errores: 400, 409 `reto_abierto`, 422 `sin_meses`, 429 `limite_sesiones`.
- **`GET /api/fondeo/actual`** → 200 `EstadoReto` o 204 (tras cerrar por inactividad si toca).
- **`EstadoReto`:** `{ id, capital, estilo, activos, saldo, saldoInicioDia, dia, dias, hoy, hoyTotal, respondidos, total, setupActual }` (importes en céntimos; `setupActual` es el id del setup que toca).
- **`GET /api/sesiones/:id/setups/:s/antes`** (la de siempre): en un reto, 404 si `:s` no es el que toca.
- **`POST /api/respuestas`** `{ sesion, setup, decision: "entraria" | "no_entraria", riesgo? }` en un reto:
  - `riesgo` (0.25, 0.5, 1 o 2) es obligatorio al entrar y no se admite al no entrar (400);
  - 409 `fuera_de_turno` si no es el setup que toca; 409 `reto_cerrado` si ya terminó;
  - responde `{ despues (recortado), r, cambio, reto: EstadoReto, final? }`, con `final = { motivo, pct }` si el reto terminó;
  - la misma respuesta repetida (409 `respondido`) devuelve lo mismo, sin volver a cobrar;
  - el avance es condicional (`UPDATE … WHERE respondidos = ?`): de dos dispositivos a la vez, solo cuenta uno.
- **`POST /api/fondeo/:id/abandonar`** → 200 `{ final }` (idempotente).
- **`GET /api/fondeo/:id`** → el final: capital, activos, estilo, ventana (`desde`, `hasta`), motivo, %, saldo final, curva (saldo tras cada operación) y la revisión del núcleo (`construirRevision`) con el riesgo y el cambio en $ de cada setup. 404 mientras está abierto.
- **`GET /api/fondeo?antes=<fecha>`** → historial de 20 en 20: fecha, capital, activos, estilo, estado, motivo y %.

## 8. Base de datos y datos de la fábrica

- **Migración 0004:**
  - `setups` gana `momento TEXT` y `cierre INTEGER` (nulos hasta cargarlos), con el índice `setups_fondeo (activo, estilo, momento)`;
  - `sesiones` admite `tipo = 'fondeo'`; se reconstruye junto con `sesion_setups`, como en la 0002, y se prueba con los datos locales reales;
  - tabla nueva `retos_fondeo`: `sesion` (clave, a `sesiones`), `usuario`, `capital`, `estilo`, `activos` (JSON), `saldo`, `saldo_dia`, `dia`, `respondidos`, `desde`, `hasta`, `ultima`, `motivo`, `pct`, `terminada`;
  - `respuestas` gana `riesgo REAL` (nulo fuera del reto).
- **Fábrica:** `generar` escribe además `privado/tiempos.json` (con la salida por activo del hito 10, en `salida/<id>/privado/tiempos.json`) (`{ v: 1, setups: { id: [momento, cierre] } }`), de todos los setups, también los de la reserva (los usará el hito 9). La prueba antichivatos sigue comprobando que los ficheros públicos no llevan la fecha.
- **Carga:** el cargador del hito 10 se amplía para leer `tiempos.json` y rellenar `momento` y `cierre` en la misma carga (en vez de un script nuevo). Los setups sin esos datos no entran en ningún reto.
- **El catálogo actual** (132.000 setups, sin `tiempos.json`) se genera y se carga de nuevo entero: unos 35 y 33 minutos sin atender. Es más sencillo que una carga aparte que rellene solo los tiempos.

## 9. Pantallas

- **Inicio:** la tarjeta «Cuenta de fondeo» deja de ser «Próximamente» y pasa a ser **«Reto de fondeo»**. Con un reto abierto: «Continuar reto · 10.420 $ · Día 7 de 22». Para el invitado, con candado.
- **Configurar (`/fondeo`):** capital en chips, estilo, de 1 a 3 activos y un recuadro con las reglas (objetivo +10 %, límite diario 5 %, total 10 %, riesgo de 0,25 a 2 % y «el mes es real y no sabrás cuál hasta el final»). «Empezar reto». Si ya hay uno abierto, se muestra ese con «Continuar» y «Abandonar».
- **Jugar (`/fondeo/jugar`):** el ejercicio de siempre (gráfico, pestañas, indicadores) con:
  - arriba, el saldo, el resultado del día, una barra hacia el +10 % con los dos límites marcados, y «Día 7 de 22 · 3 de 5 hoy»;
  - abajo, «No entrar» en una fila y «0,25 % · 0,5 % · 1 % · 2 %» en otra, cada uno con sus $; teclado N, 1, 2, 3 y 4 *(desde el 2026-10-13, los cinco en una sola fila: ver decisiones)*;
  - tras decidir, la proyección del «después» recortado, «+2,0 R · +200 $ · Saldo 10.200 $» y «Siguiente» (Intro o →); si el reto termina, «Ver el resultado»;
  - en el menú, «Abandonar reto» con confirmación *(desde el 2026-10-13, la ✕ de la cabecera)*;
  - sin conexión, los botones se desactivan con «Sin conexión» y el setup se queda.
- **Final (`/fondeo/:id`):** «Superado» o «No superado» y el motivo; el mes revelado; «Si hubieras operado así ese mes, habrías ganado (o perdido) X $ (±Y %)»; la curva del saldo con las líneas del objetivo y los límites; la revisión como la del examen (veredicto frente al azar si hay datos, puntos fuertes y débiles, lista de setups con decisión, riesgo, R y $, y repaso); y el aviso «En real influyen además la psicología y la ejecución».
- **Historial (`/fondeos`)**, desde Perfil: «Retos de fondeo», con fecha, capital, activos, estado y %. Al tocar uno se abre su final (o el reto, si está abierto).
- **Progreso:** las decisiones del reto cuentan como nivel 1, como las de Entrenar.
- Estados de «cargando», vacío y error en cada pantalla, como en el resto de la app.

## 10. Errores y casos raros

- **Invitado:** 403 `solo_registrados` en la API; candado en la app.
- **Segundo reto:** 409 `reto_abierto`; la app lleva al que ya existe.
- **Sin mes posible:** 422 `sin_meses`, con el mensaje de la §5.
- **Respuesta repetida tras perder la conexión:** mismo resultado y mismo saldo.
- **Dos dispositivos a la vez:** solo cuenta una decisión; el otro recibe 409 y recarga el estado.
- **Pedir un setup que no toca o de un reto cerrado:** 404 o 409, sin revelar nada.
- **Recargar a mitad:** se sigue en el setup que toca; el resultado del anterior se ve en el final.
- **CPU:** crear un reto lee unas 12 × 110 filas (unos 37 setups al mes por activo y estilo antes de las reglas, con 3 activos) y hace cálculos lineales; cada decisión trabaja con un solo setup. Cabe en los 10 ms del plan gratuito.

## 11. Pruebas

- **Núcleo:** interés compuesto y céntimos, cambio de día, cada límite justo en el borde y a un céntimo, el orden de las comprobaciones, el objetivo, el % final; la lista (orden, vistos, solapes por `cierre`, 5 por día sin cambiar el orden, mínimo de 20) y el recorte del «después».
- **API:** crear (mes con menos vistos, 403, 409, 422, 429), solo el «antes» del que toca, el «después» recortado, que `momento` y `cierre` no salen en ninguna respuesta, riesgo obligatorio y válido, respuesta repetida sin doble cobro, avance condicional, cada final (objetivo, límite diario, límite total, fin del mes, abandono e inactividad), historial, y que Entrenar y el examen no sacan setups de un reto o examen abiertos. La migración 0004 con los datos locales reales.
- **Fábrica:** `tiempos.json` con todos los setups y la prueba antichivatos.
- **App:** configurar, jugar con ratón y teclado, «Sin conexión», abandonar, el final, el historial, la tarjeta de Inicio y el candado del invitado.
- **Navegador (ordenador y móvil):** empezar un reto, jugar varios setups, recargar a mitad, abandonar y ver el final; accesibilidad con axe en las pantallas nuevas; capturas en `docs/capturas/hito-7/`.

## 12. En local

- El servidor local carga `tiempos.json` como el resto del catálogo, así que el reto se prueba con los meses reales.
- Todo lo demás, igual que en el hito 5: cuentas simuladas y el mismo Worker.

## 13. Resultado (2026-10-01)

- **Pruebas:** núcleo 88, API 167 (más la prueba real 3/3), app 299, fábrica 164 y navegador 83 en ordenador y móvil (5 saltadas a propósito, como antes). En el navegador hay 16 nuevas: el reto de principio a fin, el candado del invitado y la accesibilidad (axe) de configurar, jugar, el resultado, el final y el historial, en los dos modos.
- **Migración 0004 con los datos locales reales:** se aplicó sobre la base con 132.000 setups y conservó las 51 sesiones, sus 810 setups, las 345 respuestas y los 130 usuarios.
- **Generación con los tiempos:** 132.000 setups, 6.000 por activo, cada uno con su momento y su cierre en `privado/tiempos.json`, sin avisos. Ocupa 4,8 GB (5,4 GB en disco), igual que antes. El EUR/USD se generó en un proceso y los otros 21 activos en unos 70 minutos con 4 procesos, con el equipo ocupado a la vez por las pruebas.
- **Carga local:** completa en 34 minutos. Los 132.000 setups tienen momento y cierre, y hay 264.000 ficheros.
- **Listas reales:** los 12 retos de las pruebas del navegador (oro, intradía, usuarios nuevos) tuvieron de 29 a 47 setups, con una mediana de 35. Coincide con la medición de la §2.
- **Revisión final** (Opus, con la rama entera): 1 fallo crítico y 3 importantes, todos arreglados con su prueba.
  - En el móvil, la barra de navegación tapaba los botones de riesgo; ahora no sale al jugar el reto.
  - El mes revelado perdía su último día si la ventana no empezaba a medianoche.
  - Faltaban estados de carga y error: configurar sin el catálogo, el final sin el mes y el invitado en el final o el repaso.
  - El vigilante de fugas de la prueba del navegador confundía la sesión de mercado «cierre» con el campo `cierre`.
- **Dos retos abiertos a la vez** (un menor de la revisión, arreglado antes de fusionar para no necesitar otra migración): si el reintento del cliente se adelantaba a la primera creación, se abrían dos retos. Ahora el índice único `retos_fondeo_abierto` (un reto sin motivo por usuario) lo impide y la creación que pierde responde 409 `reto_abierto` sin dejar nada a medias.
- **Menores de la revisión, arreglados después** (rama `menores-hito-7`, 2026-10-08), cada uno con su prueba:
  - un abandono a la vez que una decisión ya no guarda el saldo anterior: el cierre solo se aplica si `respondidos` no ha cambiado, y el abandono vuelve a leer;
  - las respuestas del reto llevan el riesgo guardado, también el 409 «respondido», y la tarjeta se rotula con él;
  - abandonar y «Ver más» avisan si fallan, y un fallo del servidor o un límite ya no dice «no hay conexión»;
  - los atajos de teclado no actúan detrás del diálogo de abandonar;
  - tras decidir, la cabecera sigue en el día del setup hasta «Siguiente»;
  - los setups del examen y el reto abiertos se piden una vez por selección, no una vez por cada trozo de candidatos;
  - abandonar un reto ya caducado guarda la fecha de la caducidad;
  - los chips desactivados se ven desactivados.
- **Distinto de la spec** (decisiones del plan):
  - el índice es `(reserva, activo, estilo, momento)`;
  - el reto nunca envía el resultado del lado contrario a la estrategia;
  - las decisiones del reto cuentan en Progreso al cerrarse;
  - el repaso también entrega el «antes» de los setups ya respondidos;
  - la curva no dibuja el límite diario, que cambia cada día.
- **Capturas** en `docs/capturas/hito-7/`: configurar, jugar antes y después de decidir, Inicio con el reto a medias, el final y el historial, en ordenador y móvil, en claro y oscuro (24).
