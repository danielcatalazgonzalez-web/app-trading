# Arreglos de la prueba en el navegador (plan)

- **Fecha:** 2026-12-07 · **Rama:** `worktree-arreglos-navegador` (desde main 9830ed9), en la copia aparte
  `C:\Users\danie\Proyectos\App Trading\.claude\worktrees\arreglos-navegador`.
- **Spec:** `docs/simulacion-en-navegador.md` (informe del paso 4, 2026-12-07). Daniel aprueba los arreglos de «Antes de
  publicar»: **1a, 2, 3, 4, 5, 6 y 7**. Lo demás (1b, 8 y del 9 al 15) no se toca.
- **Forma de trabajo:** un implementador y un revisor por tarea (subagentes), una tarea detrás de otra; al final, un revisor
  de toda la rama, la batería completa y los e2e. Capturas de antes y después de cada arreglo en el móvil (393×852) y en el
  portátil (1280×800), en `docs/capturas/arreglos-2026-12-07/`.

## Global Constraints

- Trabajar solo en la copia aparte (ruta de arriba). La carpeta principal `C:\Users\danie\Proyectos\App Trading` se queda en
  main y sin tocar: la tarea nocturna de subida corre desde ella hasta el ~13 de diciembre. Nada de cambiar de rama.
- **Sin migraciones**: nada en `api/migraciones/`. Todos los arreglos son de la app (`app/`); no se toca `api/src`.
- Ningún subagente compila la app (`build:local`), arranca o para el servidor local, ni lanza los e2e: el servidor local
  sirve la compilación de main para las capturas de antes. El controlador lanza los e2e al final.
- Todo texto visible va en `app/src/textos.ts` (`T`), en español y con la primera letra en mayúscula. Número y unidad, con
  los formateadores de `app/src/graficos/formato.ts` (`formatearR`, `formatearEuros`, `formatearNumero`, `UNIDAD` = espacio
  de no separación). Ojo: `textos.ts` mezcla espacios de no separación (U+00A0) y normales delante de %, $ y R, y
  testing-library no los normaliza: en las pruebas, los mismos bytes que el texto.
- Colores con las fichas de DESIGN.md: `text-aviso`/`bg-aviso-suave` para avisos, `text-gris` para lo secundario,
  `text-sube`/`text-baja` para ganancias y pérdidas.
- Pruebas primero (vitest + testing-library). Antes de cada commit: `npm test -w @app/app -- --testTimeout=30000` y
  `npm run tipos -w @app/app`. Si con la CPU ocupada falla una prueba ajena por una espera corta de `findBy`, se repite ese
  fichero solo (pasa solo).
- Commits en español con el prefijo de siempre (`fix(app): …`), terminados en
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Ni push ni fusión.
- Comentarios del código en español, cortos y con el porqué, como los que ya hay.

## Task 1: El spread en la tarjeta del setup, antes de decidir (arreglo 1a)

**Problema.** La tarjeta dice «Stop −69 €» y «Sin contar el spread: al cerrar, el resultado lo descuenta.». En la plata
intradía el spread puede llevarse 1,7 veces el stop y el resultado sale −186 € (−2,70 R). Alguien nuevo no lo entiende.

**Ficheros:** `app/src/lotes.ts`, `app/src/componentes/DatosSetup.tsx`, `app/src/textos.ts`, `app/src/pantallas/Repaso.tsx`;
pruebas en `app/src/lotes.test.ts` y `app/src/componentes/DatosSetup.test.tsx`.

**Qué hacer.**
1. En `lotes.ts`, la tabla del spread típico de cada activo, en la unidad del setup (pips, $ o puntos), copiada de
   `fabrica/src/fabrica/config.py`: eurusd 1.0, gbpusd 1.4, usdjpy 1.2, usdchf 1.5, audusd 1.2, usdcad 1.6, nzdusd 1.8,
   eurgbp 1.5, eurjpy 1.8, gbpjpy 2.5, eurchf 2.0, audjpy 2.0, xauusd 0.30, xagusd 0.03, brentusd 0.04, spx500 0.5,
   nas100 1.5, ger40 1.5, uk100 1.5, jp225 10.0. Bitcoin y Ethereum (btcusd, ethusd) no van: su spread es un % del
   precio y la app no ve el precio. Una función que dé el spread de un activo en su unidad (null si no se conoce), con un
   comentario que diga de dónde salen los valores (si cambian en la fábrica, cambiar aquí).
2. El coste estimado en R es la misma cuenta que hace la fábrica al simular (`resultado.py`: `spread / dist_stop`):
   `spread / antes.stop`. Es una estimación: el «antes» lleva el stop multiplicado por un factor secreto de cada setup
   entre 0,8 y 1,25 (`fabrica/src/fabrica/exportar.py`, auditoría del 2026-11-04, §3.2.3), así que la cifra real puede
   ser hasta un 25 % mayor o menor; por eso va con «≈». No se le pide al servidor la cifra exacta: revelaría ese factor.
3. En la tarjeta (`DatosSetup`), para un activo de la tabla, la línea del pie «Sin contar el spread: …» se cambia por la
   del spread estimado:
   - con euros (1 lote conocido): `Spread ≈ −129 € (1,9 R) al cerrar` (los euros, los del spread con 1 lote:
     `eurosDeDistancia(activo, spread)`, con `formatearEuros` como el stop: por debajo de 10 €, con céntimos, `−8,60 €`);
   - en el reto de fondeo (`dolaresPorR`): la R estimada × `dolaresPorR` en $, con `formatearDinero` como el stop del
     reto (con la plata de abajo y 100 $ por R: `Spread ≈ −188 $ (1,9 R) al cerrar`);
   - sin euros (`euros={false}` o activo sin lote): `Spread ≈ −1,9 R al cerrar`.
   La R con un decimal desde 0,1 R y con dos por debajo (`0,03 R`). Si la R estimada pasa de 0,5 (más de medio stop),
   la línea va de aviso: `text-aviso`, en negrita y con el icono `TriangleAlert` de lucide delante (`aria-hidden`), para
   que no dependa solo del color. Si no, en gris como ahora. Bitcoin, Ethereum y cualquier activo fuera de la tabla
   siguen con la frase de siempre.
4. En el nivel 2 (sin dirección) se enseña igual: el spread se paga en los dos lados.
5. `DatosSetup` acepta además el coste exacto en R cuando ya se sabe (prop opcional, p. ej. `spreadR?: number | null`):
   con él la línea va sin «≈» y con esa R (`Spread −116 € (1,7 R) al cerrar`). `Repaso.tsx` se lo pasa con
   `costeSpreadR(antes, resultado)` (`app/src/resultado.ts`), así la tarjeta cuadra con «Incluye el spread: −116 €» de la
   tarjeta del resultado en la misma pantalla. Si `costeSpreadR` da null, la estimación con «≈». En las pantallas de
   jugar (Entrenar, examen, reto diario, torneo, duelo y fondeo) la tarjeta lleva la estimación.
6. Textos nuevos en `T.ejercicio` (función que reciba la cifra ya formateada); la frase `sinSpread` se queda para los
   activos sin tabla.

**Pruebas (primero, en rojo):**
- `lotes.test.ts`: el spread de eurchf es 2 (pips), el de xagusd 0,03 ($), el de btcusd null; un activo desconocido, null.
- `DatosSetup.test.tsx`: plata (`activo: "xagusd"`, `unidad: "$"`, `decimales: 3`, `stop: 0.016`) → «Spread ≈ −129 € (1,9 R)
  al cerrar», de aviso; EUR/USD con stop de 20 pips → «Spread ≈ −8,60 € (0,05 R) al cerrar», en gris; sin euros → «Spread ≈
  −1,9 R al cerrar» (con un stop que dé 1,9 R); en el fondeo con `dolaresPorR={100}` → en $; con el coste exacto
  (`spreadR={1.7}`) → sin «≈»; Bitcoin → la frase de siempre. La prueba que hoy busca «Sin contar el spread…» con
  USD/JPY pasa a buscar la línea nueva (1,2 / 8,1 = 0,15 R).
- Lo que ya hay en `DatosSetup.test.tsx` sigue pasando.

## Task 2: El resumen de Entrenar, con la R como cifra grande (arreglo 2)

**Problema.** El resumen dice «Total +585 €» con «−0,14 R» debajo: con 1 lote, cada activo arriesga una cantidad distinta y
una ganancia en un activo «caro» tapa varias pérdidas en activos «baratos». Alguien nuevo no sabe si ganó o perdió.

**Ficheros:** `app/src/pantallas/Resumen.tsx`, `app/src/textos.ts`; pruebas en `app/src/pantallas/Resumen.test.tsx`.

**Qué hacer.**
1. Con euros y alguna operación, la cifra grande pasa a ser la R total (rótulo `R total`, `formatearR(e.rTotal)`) y debajo,
   en pequeño (el `detalle` de `Cifra`), `Con 1 lote en cada uno: +585 €` (`formatearEuros(e.eurosTotal)`). Sin euros o sin
   operaciones, como ahora (`R total`).
2. El texto nuevo en `T.resumen` (función que recibe los euros ya formateados). Si `T.resumen.total` («Total») deja de
   usarse, se borra.
3. La tarjeta para compartir (`app/src/compartir/tarjetaSesion.ts`) ya va solo en R («Resultado» con la R total): no se toca.
   Comprobar que ninguna otra pantalla enseña ese «Total» en euros del resumen.

**Pruebas (primero, en rojo):** en `Resumen.test.tsx`, una sesión con euros de signo contrario a la R (p. ej. +585 € y
−0,14 R): la cifra grande es «−0,14 R» bajo «R total» y debajo «Con 1 lote en cada uno: +585 €»; sin euros, solo la R. Las
pruebas que hoy esperan «Total» se cambian.

## Task 3: La revisión del examen dice cuánto sacó el azar, y los puntos llevan «pts» (arreglo 3)

**Problema.** La revisión dice «+0,13 R por operación frente al azar» y «R media: −0,17 R», pero no cuánto sacó el azar
(−0,30 R). Y en el repaso, cada setup lleva un número sin unidad («+238», «−76»): son puntos.

**Ficheros:** `app/src/pantallas/Revision.tsx`, `app/src/textos.ts` (y `app/src/rangos/CambioPuntos.tsx` solo si hace falta
para la unidad); pruebas en `app/src/pantallas/Revision.test.tsx`.

**Qué hacer.**
1. En «Tus números», debajo de la línea de decisiones, operaciones y R media, la línea
   `El azar, en los mismos setups: −0,30 R por operación` (`formatearR`). La R del azar es `rev.rMedia − rev.veredicto.ventaja`
   y solo sale cuando las dos existen. Es exacta en los dos niveles (`nucleo/src/estadistica.ts`): en el nivel 1 la
   ventaja es la media de lo que entraste menos la media de todos los setups, y la R media es la de lo que entraste; en el
   nivel 2, la media de lo que operaste menos la media de (compra + venta) / 2 en esos mismos setups. Comentario corto con
   ese porqué. Sin ventaja (datos insuficientes, sin filtrar), no sale.
2. En la lista del repaso, los puntos de cada setup llevan su unidad: `+238 pts`, `−76 pts`, con el color de ahora. Que el
   nombre accesible se lea bien.
3. Texto nuevo en `T.revision` (función que recibe la R ya formateada).

**Pruebas (primero, en rojo):** en `Revision.test.tsx`, una revisión con `rMedia: -0.17` y `ventaja: 0.13` enseña «El azar, en
los mismos setups: −0,30 R por operación»; sin ventaja (`null`), no sale; los puntos del repaso llevan «pts».

## Task 4: El resultado del reto diario no pinta como tuyo lo que no jugaste (arreglo 4)

**Problema.** En la lista de los 5 setups, los que no entraste llevan la R del setup en verde o en rojo, como si fuera tuya
(«Setup 2 · No entraría · +0,97 R» en verde con el cuadradito naranja). Y la barra dice «100 % · 2 jugadores» sin decir de qué.

**Ficheros:** `app/src/diario/ResultadoDiario.tsx`, `app/src/textos.ts`; pruebas en `app/src/diario/ResultadoDiario.test.tsx`.

**Qué hacer.**
1. En las filas en que no entraste (cualquier decisión que no sea `entraria`: «No entraría» o «Dudo»), la cifra es `0,00 R`
   (`formatearR(0)`, con el mismo formato que las demás filas y sin color de ganancia ni de pérdida) y debajo, en gris y
   pequeño:
   - si la R del setup es positiva: `Te has perdido +0,97 R`;
   - si es negativa: `Te has librado de −2,37 R`;
   - si es 0: nada.
   Son las mismas frases que ya usa Entrenar (`T.resultado.perdido` y `T.resultado.librado`): reutilizarlas. En las filas
   en que entraste, como ahora (la R con su color).
2. Debajo de cada fila, `Entró el 100 % · 2 jugadores` en vez de `100 % · 2 jugadores`; la barra se queda. El nombre
   accesible, una sola vez (sin leer el porcentaje dos veces).
3. Comprobar que la R total de arriba ya es solo la de lo que entraste (lo calcula el servidor; no se toca).

**Pruebas (primero, en rojo):** en `ResultadoDiario.test.tsx`: una fila «No entraría» con +0,97 R enseña «0,00 R» y «Te has perdido
+0,97 R»; una «No entraría» con −2,37 R, «0,00 R» y «Te has librado de −2,37 R»; una «Entraría» con −1 R, «−1,00 R» en rojo; la
barra dice «Entró el 100 %» y «2 jugadores».

## Task 5: En el portátil, el gráfico acaba encima de la barra de decisión (arreglo 5)

**Problema.** A 1280×800 el gráfico grande ocupa de la altura 363 a la 829 y la barra fija de decisión empieza en la 712:
117 px del gráfico (el stop o el objetivo) quedan debajo. En el móvil cabe todo porque su alto ya sale de la ventana.

**Ficheros:** `app/src/graficos/PanelGraficos.tsx`; pruebas en `app/src/graficos/componentes.test.tsx`; un e2e en
`app/e2e/disposicion.spec.ts`.

**Qué hacer.**
1. En pantallas anchas (lo que no es `useEsMovil()`), el alto del gráfico grande sale de la ventana como en el móvil
   (`ventana − arriba − MARCO − barra − AIRE`, midiendo lo mismo que `useAltoMovil`), entre **260 y 420 px** (420 es el
   alto fijo de hoy: en pantallas altas no cambia). Los dos gráficos pequeños se quedan en 240.
2. Función pura y exportada para el alto en pantallas anchas (junto a `altoGraficoMovil`), y el hook renombrado si deja de
   ser solo del móvil.
3. Comprobar que todas las pantallas de jugar usan `PanelGraficos` (Entrenar y examen en `Ejercicio`, reto diario, torneo y
   duelo en `JugarOculto`/`JugarDiario`, fondeo en `JugarReto`) y llevan su barra con `data-barra-abajo`.

**Pruebas (primero, en rojo):** la función: (800, 363, 88) → 285; (1080, 363, 88) → 420; (600, 363, 88) → 260. En
`componentes.test.tsx`, en ancho, el `alto` que recibe el gráfico grande sale de esa cuenta. Un e2e en `disposicion.spec.ts`:
a 1280×800, en una sesión de Entrenar, el borde de abajo del gráfico grande queda por encima del de arriba de la barra de
decisión (lo lanza el controlador al final con los demás e2e, salvo que diga otra cosa).

## Task 6: Entrenar se abre siempre en Entrenamiento (arreglo 6)

**Problema.** El modo (Entrenamiento o Examen) se guarda como preferencia de la cuenta. Tras entrar por «Haz un examen»,
cada vez que se toca Entrenar sale «Empezar examen de 30» como botón grande; un toque sin leer empieza un examen que puntúa.
Y cada cambio de modo es una escritura más en la cuenta.

**Ficheros:** `app/src/preferencias.ts`, `app/src/pantallas/Entrenar.tsx`, `app/src/pantallas/Inicio.tsx`,
`app/src/pantallas/Historial.tsx`, `app/src/rangos/TuRango.tsx`, `app/src/componentes/PuntosFuertes.tsx` y sus pruebas
(`preferencias.test.ts`, `Entrenar.test.tsx`, `Inicio.test.tsx`, `Ejercicio.test.tsx`, `Revision.test.tsx`, `rangos.test.tsx`,
`Historial.test.tsx`); los e2e que dependan del modo guardado.

**Qué hacer.**
1. `modoSesion` deja de ser preferencia: fuera del tipo `Preferencias`, de `PREFERENCIAS_INICIALES` y de `leerPreferencias`
   (lo que haya guardado de antes se ignora; la API guarda las preferencias tal cual y no lo valida).
2. `Entrenar` guarda el modo en su propio estado: empieza en `entrenamiento`, salvo que llegue con el estado de ruta
   `{ modo: "examen" }` (y no sea invitado). Cambiar el modo con el control no guarda nada.
3. «Haz un examen» en Inicio, «Hacer un examen» en Historial y en Tu rango navegan a `/entrenar` con ese estado de ruta, sin
   tocar las preferencias. «Practicar esto» (`PuntosFuertes`) solo cambia los filtros (ya cae en Entrenamiento).
4. Buscar en `app/e2e` los pasos que dependan del modo guardado (p. ej. elegir Examen y recargar) y adaptarlos (sin
   lanzarlos: el controlador lanza los e2e al final).

**Pruebas (primero, en rojo):** con `localStorage` `preferencias` = `{ modoSesion: "examen" }` de antes, Entrenar abre en
Entrenamiento; con el estado de ruta `{ modo: "examen" }`, en Examen; cambiar de modo no escribe `modoSesion` en
`localStorage`; «Haz un examen» lleva a Entrenar en Examen y no guarda nada; volver a Entrenar después abre en
Entrenamiento. Las pruebas que hoy esperan `modoSesion` guardado se cambian.

## Task 7: «Elige un apodo» abre la ventanita del apodo, no lo alto de Ajustes (arreglo 7)

**Problema.** En Competir y en Inicio, «Elige un apodo para jugar el torneo» lleva a Ajustes por arriba (tema, colores,
gráficos…): el campo del apodo queda más de pantalla y media más abajo. En Rankings, en cambio, sale una ventanita para
elegirlo ahí mismo.

**Ficheros:** nuevo `app/src/rangos/DialogoApodo.tsx`; `app/src/rangos/Rankings.tsx`, `app/src/competir/TarjetaSemanal.tsx`,
`app/src/competir/TarjetaDuelos.tsx`, `app/src/competir/JugarSemanal.tsx`, `app/src/rangos/ApodoPerfil.tsx`,
`app/src/textos.ts`; pruebas en `app/src/competir/competir.test.tsx`, `app/src/competir/duelos.test.tsx`,
`app/src/rangos/rangos.test.tsx`, `app/src/rangos/apodo.test.tsx`.

**Qué hacer.**
1. La ventanita de Rankings (Radix `Dialog` con `CampoApodo`, el enlace a la privacidad y «Ahora no») pasa a un componente
   propio, `DialogoApodo`, que Rankings sigue usando igual (mismo título «Elige un apodo para los rankings» en Rankings,
   la misma oferta en la primera visita). Si no recibe la privacidad, la pide al abrirse (`cliente.privacidad()`).
   Acepta un título para cada sitio.
2. Abren esa ventanita en vez de llevar a `/ajustes`:
   - el torneo (`TarjetaSemanal`, en Competir y en Inicio): «Elige un apodo para jugar el torneo»; al guardar, vuelve a
     pedir el estado del torneo y queda listo con «Empezar»;
   - los duelos (`TarjetaDuelos`): «Elige un apodo para retar a alguien»; al guardar, desaparece el aviso y se puede retar;
   - Rankings, el enlace de la lista «Elige un apodo para aparecer»: abre la ventanita que ya tiene;
   - el torneo bloqueado sin apodo (`JugarSemanal`): el botón abre la ventanita y, al guardar, sigue al aviso del torneo
     (con `oculto` se queda el «Ir a Ajustes», que es otra cosa);
   - Perfil (`ApodoPerfil`): «Elige tu apodo» abre la ventanita y, al guardar, enseña el apodo.
   El título de la ventanita, el mismo texto del enlace que la abre en cada sitio (en Perfil, «Elige tu apodo»).
3. Los disparadores pasan de enlace a botón (`type="button"`) con el mismo aspecto (texto subrayado).

**Pruebas (primero, en rojo):** en Competir sin apodo, tocar «Elige un apodo para jugar el torneo» abre un diálogo con ese
título y el campo del apodo, sin salir de Competir; al guardar, sale «Empezar»; lo mismo con el duelo y en Perfil. Las de
Rankings siguen pasando. Los e2e que buscan «Elige un apodo para los rankings» siguen valiendo.

## Resultado

Hecho el 2026-12-07; resumen para Daniel, con las capturas de antes y después, en `docs/arreglos-en-navegador.md`.

- **Tareas** (en el orden T1, T2, T3, T4, T6, T7, T5; cada una con su implementador y su revisor): T1 15a01ef, f4ec312 y
  3f6c2d9 (tras su revisión: los euros de la estimación, fijos por activo); T2 ab2dc05; T3 1867c82; T4 abe0094; T6 e376715
  y eb9cd70 (el estado de ruta del examen vale una vez); T7 2eb32c1 y 934c3e6 (tras su revisión: la ventanita, con el apodo
  ya puesto, pone al día a su dueño); T5 a738333. Capturas: 4211247 (guion y «antes») y el commit de las de «después».
- **Revisión final de la rama**: «con arreglos». Tanda única b472715, 9e8f958, 966580c, 470202c, 83ab975 y 59295aa: tras el
  resultado, la tarjeta da el spread exacto en Entrenar y en el fondeo; guardar el apodo pone al día las demás tarjetas;
  el error de creación sale solo en su modo; la R del spread se redondea una vez. Su re-revisión encontró que el fondeo
  movía el stop y el objetivo al revelar: arreglado en d5b1328 (y bc26e8d, una prueba).
- **Batería**: núcleo 308, API 551, app 764 (eran 723). **e2e**: 170 bien, 13 omitidas y 1 que falló una vez por
  tiempos con la máquina cargada (`sesion.spec.ts:55`, que pasa 5 de 5 sola). Para los e2e desde la copia aparte,
  `api/.wrangler/state` fue un enlace al de la carpeta principal (las siembras usan `wrangler d1 execute --local`).
- **Aplazado** (menores de las revisiones, ninguno antes de publicar): foco y anuncio de la ventanita del apodo; dos
  ventanitas a la vez en Rankings con la red lenta; volver a medir el gráfico si cambia lo de arriba sin cambiar de setup;
  fondeo entre 768 y 1023 px y repaso en portátiles bajos sin medir; la prueba de recargar, más robusta; huecos de
  pruebas y redondeos que casi nunca se ven.
