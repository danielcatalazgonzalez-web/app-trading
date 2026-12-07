# El invitado al entrar y el spread de las competiciones (plan)

> **Para quien lo ejecute:** superpowers:subagent-driven-development (un implementador y un revisor por tarea). Los pasos
> llevan casillas (`- [ ]`).

- **Fecha:** 2026-12-07 · **Rama:** `worktree-invitado-y-spread` (desde main bd0568b), en la copia aparte
  `C:\Users\danie\Proyectos\App Trading\.claude\worktrees\invitado-y-spread`.
- **Spec:** `docs/simulacion-en-navegador.md` (informe del paso 4), puntos **8** y **1b** de «Antes de compartirla en grupos
  grandes». Lo demás (del 9 al 15) no se toca.
- **Objetivo:** que una visita que solo mira la bienvenida no cree nada (ni invitado ni filas), y que las competiciones
  compartidas no elijan setups cuyo spread se coma más de medio stop.
- **Forma de trabajo:** un implementador y un revisor por tarea (subagentes). Las tareas 1 y 2 van **en paralelo**: no
  comparten ficheros (la 1 solo toca `app/`; la 2, `api/`). Al final, un revisor de toda la rama, la batería completa y los
  e2e. Capturas de antes y después de lo que se ve en el móvil (393×852) y en el portátil (1280×800).
- **Medido antes** (servidor local, cabeceras `x-medida-*`, 3 visitas limpias que abren `/` y se quedan en la bienvenida):
  `POST /api/dev/token` (la entrada anónima) + `GET /api/yo` 403 + `POST /api/alta` + `GET /api/yo` = 3 peticiones a la API,
  7 consultas, 4 filas leídas, **11 escritas**.

## Global Constraints

- Trabajar solo en la copia aparte (ruta de arriba). La carpeta principal se queda en main y sin tocar: la tarea nocturna de
  subida corre desde ella hasta el ~13 de diciembre. Nada de cambiar de rama.
- **Sin migraciones**: nada nuevo en `api/migraciones/` (Daniel no ha dicho otra cosa).
- Ningún subagente compila la app (`build:local`), arranca o para el servidor local, ni lanza los e2e: el controlador tiene
  el servidor en marcha y lanza los e2e al final.
- Todo texto visible va en `app/src/textos.ts` (`T`), en español y con la primera letra en mayúscula. Ojo: `textos.ts`
  mezcla espacios de no separación (U+00A0) y normales; testing-library no los normaliza en los nombres accesibles.
- Pruebas primero (vitest; en la app con testing-library). Antes de cada commit, las del paquete tocado:
  `npm test -w @app/app -- --testTimeout=30000` y `npm run tipos -w @app/app`, o `npm test -w @app/api -- --testTimeout=30000`
  y `npm run tipos -w @app/api`. Con la CPU ocupada, una prueba ajena puede fallar por una espera corta de `findBy`: se
  repite ese fichero solo.
- Commits en español con el prefijo de siempre (`fix(app): …`, `fix(api): …`, `test(e2e): …`), terminados en
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Ni push ni fusión. Como las dos tareas van a la vez en la
  misma copia, cada una añade **solo sus ficheros** (`git add <rutas>`, nunca `-A` ni `.`) y, si git dice que
  `index.lock` existe, espera unos segundos y repite.
- Comentarios del código en español, cortos y con el porqué, como los que ya hay.

## Review Focus

- Un dispositivo nuevo que nunca toca nada: ni Firebase (en local, `POST /api/dev/token`) ni ninguna petición a `/api/`,
  tampoco al leer las páginas legales ni al volver a la pestaña otro día.
- El registro desde la bienvenida en un dispositivo nuevo: la ventana de Google tiene que poder abrirse en el mismo toque
  (el botón sigue esperando a `preparada`, y algo tiene que preparar la cuenta mientras tanto).
- El enlace del email abierto en otro navegador (dispositivo nuevo): tiene que preparar la cuenta, vincular y, al acabar,
  traer el «yo» nuevo (el `refrescar` de un pintado anterior no puede quedarse en «no hay cuenta»).
- Una competición que ya existía (el reto de hoy, el torneo de esta semana, un duelo abierto) sigue igual: el filtro solo
  vale al montar las nuevas.
- Ninguna respuesta al cliente lleva el coste exacto del spread antes de decidir (revelaría el factor secreto del stop).

---

## Task 1: El invitado nace al entrar, no al abrir la app (arreglo 8)

**Problema.** En un dispositivo nuevo, tras el primer pintado, `ProveedorCuenta` (`app/src/cuenta/Cuenta.tsx`) entra en
Firebase como anónimo y da de alta la cuenta (`GET /api/yo` → 403 «sin_alta» → `POST /api/alta` con Turnstile →
`GET /api/yo`) aunque el visitante solo mire la bienvenida y se vaya. Medido hoy en local (3 visitas limpias, siempre
igual): 3 peticiones a la API más la entrada anónima (`POST /api/dev/token`; en producción, un usuario anónimo de
Firebase), 7 consultas, 4 filas leídas y **11 escritas** por visita.

**Ficheros:** `app/src/cuenta/Cuenta.tsx`, `app/src/cuenta/PanelRegistro.tsx`, `app/src/pantallas/Bienvenida.tsx`,
`app/src/textos.ts`; pruebas en `app/src/cuenta/Cuenta.test.tsx`, `app/src/pantallas/Bienvenida.test.tsx`,
`app/src/cuenta/PanelRegistro.test.tsx`; e2e en `app/e2e/invitado.spec.ts`.

**Interfaces:**
- Produce: `ValorCuenta.prepararCuenta(): void` (en `useCuenta()`).
- `ProveedorCuenta` sigue aceptando `obtenerAcceso` y `crearClienteCon` como hoy (las pruebas los sustituyen).

**Qué hacer.**
1. Cada arranque (el `useMemo` por `intento`) lleva una «puerta»: `arrancar()` espera a que se abra antes de
   `obtenerAcceso()`. Se abre:
   - al montar, si el dispositivo ya tiene cuenta o ya eligió en la bienvenida: `cuentaYaPreparada() || bienvenidaVista()`
     (de `./bienvenida`; los e2e de cuentas registradas marcan la bienvenida como vista y así siguen igual), o si es un
     reintento tras un error (`intento > 0`);
   - si no (dispositivo nuevo), la primera vez que algo necesita la cuenta: cualquier método del cliente de la app
     (`esperandoAlAlta`, antes de esperar al alta: es «al empezar a jugar», y también la confirmación de la edad de «Entrar
     sin cuenta»), cualquier método asíncrono del acceso diferido (`accesoDiferido`: `con` y `conAlta`; `datos()` no, que
     se llama al pintar) y `prepararCuenta()` (punto 3).
   Abrirla es idempotente. Nada más cambia en el arranque: mismo acceso, misma alta, mismo `guardarCuentaPreparada()`,
   mismo «yo» provisional (`YO_NUEVO` en un dispositivo nuevo), mismo `trasPintar` y misma pantalla de error.
2. `refrescar()` no hace nada mientras la puerta siga cerrada (sin cuenta no hay «yo» que traer, y pedirlo la crearía): así
   el contador del invitado de las páginas legales y la vuelta a la app otro día no crean el invitado. Lo lee en el
   momento de la llamada (una función del arranque o una ref), no del pintado en que se creó el `useCallback`:
   `completarEnlace` en un navegador nuevo abre la puerta y, al acabar, llama al `refrescar` de un pintado anterior.
3. `ValorCuenta` gana `prepararCuenta(): void` («que la cuenta se prepare ya si aún no se ha pedido»). `PanelRegistro` la
   llama al montarse (`useEffect`): registrarse vincula Google o el email a la cuenta del dispositivo y la ventana de Google
   tiene que abrirse en el mismo toque (el botón espera a `preparada`, como hoy), así que la cuenta se prepara mientras se
   marca la edad.
4. En la bienvenida, mientras «Entrar sin cuenta» espera (ahora espera también al alta), el botón dice `Entrando…`
   (`T.bienvenida.entrando`) con `aria-busy`, como «Preparando la sesión…» en Entrenar. Sin otros cambios de aspecto.
5. Comentarios cortos con el porqué (prueba en el navegador del 2026-12-07, punto 8: 11 filas por visita que solo mira).

- [ ] **Paso 1: pruebas en rojo.**
  - `Cuenta.test.tsx`:
    - dispositivo nuevo: tras pintar y esperar (p. ej. 50 ms), ni `obtenerAcceso` ni `yo` se han llamado, `preparada` es
      false y se ve el invitado provisional («- invitado 0 falta-edad»);
    - dispositivo nuevo: la primera petición del cliente (`examenes`) prepara la cuenta una sola vez (`obtenerAcceso` y
      `yo` una vez) y después se hace;
    - dispositivo nuevo: `prepararCuenta()` la prepara sin otra petición (`preparada` pasa a true; llamarla dos veces, un
      solo `obtenerAcceso`);
    - dispositivo nuevo: `refrescar()` no llama a `obtenerAcceso` ni a `yo`;
    - con `bienvenida-vista` = "1" (sin `cuenta-preparada`), se prepara al abrir, como hoy;
    - dispositivo nuevo: la preparación pedida falla → error con «Reintentar» → reintentar la prepara sin otro toque;
    - dispositivo nuevo: `completarEnlace` prepara la cuenta, vincula y acaba con el «yo» nuevo (registrado).
    Las pruebas de hoy que esperan el arranque solo en un dispositivo nuevo se adaptan (marcar `bienvenida-vista` o pedir
    la cuenta), sin cambiar lo que prueban.
  - `Bienvenida.test.tsx` (con `bienvenida: true`): antes de tocar nada, `yo` no se ha llamado; con la casilla y «Entrar
    sin cuenta», se prepara la cuenta (`yo`), se confirma la edad y va a Inicio; mientras la confirmación espera, el botón
    dice «Entrando…» con `aria-busy="true"`; en `/legal/privacidad` de un dispositivo nuevo, `yo` no se llama.
  - `PanelRegistro.test.tsx`: en un dispositivo nuevo (bienvenida sin ver), abrir el panel prepara la cuenta y «Continuar
    con Google» se puede pulsar tras marcar la edad.
- [ ] **Paso 2:** `npm test -w @app/app -- --testTimeout=30000 src/cuenta src/pantallas/Bienvenida.test.tsx` → las nuevas
  fallan por lo que prueban (no por errores de sintaxis).
- [ ] **Paso 3:** el cambio en `Cuenta.tsx`, `PanelRegistro.tsx`, `Bienvenida.tsx` y `textos.ts`.
- [ ] **Paso 4:** toda la app (`npm test -w @app/app -- --testTimeout=30000`) y `npm run tipos -w @app/app`, en verde.
- [ ] **Paso 5:** e2e nuevo en `app/e2e/invitado.spec.ts` (sin lanzarlo: lo lanza el controlador): «una visita que solo
  mira la bienvenida (y lee la privacidad) no llama a la API; «Entrar sin cuenta» crea el invitado». Apunta cada petición
  cuya ruta empiece por `/api/`, abre `/`, espera a `/bienvenida` y 3 s, abre «Privacidad», vuelve atrás, espera 1 s y
  comprueba que no hubo ninguna; después `entrarSinCuenta(page)`, llega a `/` y entre las peticiones está `POST /api/alta`.
- [ ] **Paso 6:** commit (`fix(app): el invitado se crea al entrar sin cuenta o al hacer falta, no al abrir la app`).

## Task 2: Las competiciones no eligen setups con el spread por encima de medio stop (arreglo 1b)

**Problema.** La fábrica pone el stop a 1,5 ATR de 5 minutos: con el mercado parado son 1 o 2 pips, menos que el spread. En
el catálogo local, con el spread por encima de medio stop (coste > 0,5 R): la cola libre del reto diario, el **10,2 %**; la
del torneo semanal, el **8,9 %**; la reserva del examen (difíciles y medios), el **6,4 %**; la pública (duelos), el **5,7 %**
(casi todo intradía: EUR/CHF, EUR/GBP, NZD/USD, USD/CHF, plata). Hoy ninguna competición lo mira al montarse.

**Qué se sabe (mapa de la API, 2026-12-07):**
- Reto diario: `crearReto` y `prepararHasta` (`api/src/diario.ts:46-92`) con el elector puro `elegirDiario`
  (`nucleo/src/diario.ts`), cola `reserva_diario` (`uso = 'diario'`); lo llaman `verDiario`, `empezarDiario` y la tarea
  programada (`api/src/avisos.ts:196`, 2 retos por pasada).
- Torneo semanal: `prepararSemanal` (`api/src/semanal.ts:42-67`), el libre más antiguo de cada activo (`uso = 'semanal'`) y
  20 al azar con la semilla de la semana; lo llaman `exigirTorneo` (`verSemanal`, `empezarSemanal`) y la tarea programada
  (`avisos.ts:240-244`, `COSTE.prepararSemanal = 6`).
- Duelo: `crearDuelo` (`api/src/duelos.ts:66-92`, también la revancha) con `elegirNoVistos` (`api/src/examenes.ts:54-93`),
  reserva 0, 10 setups.
- Examen: `crearExamen` → `elegirExamen` (`examenes.ts:102-148`) → `elegirNoVistos` con `RESERVA_COMPETICION`, 30 setups
  (difíciles y, si no llegan, medios), por jugador.
- R2 guarda por setup `antes/<id>.json.gz` y `despues/<id>.json.gz`. El «después» acaba en
  `…,"compra":{"r":-2.395,"toca":"stop","minutos":24},"venta":{"r":0.105,"toca":"objetivo","minutos":27}}` (JSON compacto,
  `fabrica/src/fabrica/exportar.py:102`). La R ya lleva el spread descontado (`resultado.py:44`: `r − spread/dist_stop`).
- Coste exacto del spread en R, solo con el «después» (comprobado con 237 setups contra el «antes», la escala y la tabla):
  si algún lado tocó el stop, `−1 − r` de ese lado; si los dos acabaron por tiempo (cierran en la misma vela),
  `−(r_compra + r_venta) / 2`. Un lado en el objetivo implica el otro en el stop (todos los ratios pasan de 1). Vale también
  para Bitcoin y Ethereum.
- Leer un «después»: 4,4 KB comprimido de mediana, 28 KB sin comprimir; descomprimir y leer el JSON entero cuesta unos
  0,23 ms de CPU (Node), y descomprimir y leer solo la cola desde el último `"compra":`, unos 0,085 ms. El plan gratuito da
  10 ms de CPU por petición: el examen (unos 32 ficheros) tiene que leer solo la cola.

**Decisiones.**
- Umbral: se descarta si el coste es **> 0,5 R** (0,5 justo vale), el mismo «más de medio stop» del aviso de la tarjeta (1a).
- Se miran solo los elegidos (y sus sustitutos), nunca todos los candidatos; en paralelo dentro de cada tanda.
- Sin fichero «después» (no pasa en producción; sí en pruebas que solo siembran D1): no se descarta, como hasta ahora.
  Un error de R2 que no sea «no está» se propaga (la petición o la pasada fallan y se repiten después).
- El Competitivo (fondeo, 500 setups por jugador al inscribirse) **no** se filtra: miraría unos 750 ficheros de golpe.
  Entrenar y el reto de fondeo libre tampoco (no son competiciones).
- Nada nuevo en las respuestas al cliente.

**Ficheros:** nuevo `api/src/spread.ts` y `api/test/spread.test.ts`; `api/src/diario.ts`, `api/src/semanal.ts`,
`api/src/examenes.ts`, `api/src/duelos.ts`, `api/src/avisos.ts` (llamadas); pruebas en `api/test/diario.test.ts`,
`api/test/semanal.test.ts`, `api/test/duelos.test.ts`, `api/test/examen.test.ts` (y las que llamen a las funciones con la
firma vieja: `api/test/reserva-diario.test.ts`, …).

**Interfaces (las produce esta tarea):**
- `api/src/spread.ts`:
  - `export const MAX_SPREAD_COMPETICION = 0.5;`
  - `export function costeDelSpread(lados: Pick<SetupDespues, "compra" | "venta">): number` (la fórmula de arriba).
  - `export async function resultadosDe(bucket: R2Bucket, id: string): Promise<Pick<SetupDespues, "compra" | "venta"> | null>`:
    `despues/<id>.json.gz`, descomprimido; `JSON.parse("{" + cola)` desde el último `"compra":` y, si no está o no trae
    `r` y `toca` de los dos lados, el JSON entero; `null` si el fichero no existe (sin `console.error`).
  - `export async function conSpreadAlto(bucket: R2Bucket, ids: readonly string[]): Promise<Set<string>>`: los de `ids`
    con `costeDelSpread > MAX_SPREAD_COMPETICION`, leídos en paralelo.
- `crearReto(db, bucket, fecha, inicio)` y `prepararHasta(db: D1Database, bucket: R2Bucket, fecha, inicio, ahora?, maximo?)`.
- `prepararSemanal(db: D1Database, bucket: R2Bucket, semana: string)`.
- `elegirNoVistos(db, usuarioId, filtros, tamano, inicio, reserva = 0, sinSpreadAlto?: R2Bucket)` y
  `elegirExamen(db, usuarioId, inicio, sinSpreadAlto?: R2Bucket)`; `crearExamen` y `crearDuelo` pasan `env.SETUPS`.

**Qué hacer.**
1. `spread.ts` con lo de arriba, comentado con el porqué (informe del 2026-12-07, punto 1b) y la fórmula.
2. **Reto diario** (`crearReto`): con las colas de hoy, se repite: `elegirDiario` sobre las colas sin los ya descartados →
   se leen los elegidos aún no comprobados (`conSpreadAlto`) → si ninguno es alto, se crea; si no, los altos pasan a
   descartados y otra vuelta. Al crear, los descartados se queman junto con los que ya quema el elector (la misma
   sentencia `estado = 'quemado'`, con `gano`): nunca salen, así que quemarlos fuera de orden no deja ver el futuro de
   nadie, y no se vuelven a leer. Tope: **15 lecturas** por reto; si se pasa, o si el elector ya no llega (`null`) con los
   descartados fuera, se queman los descartados (una sentencia aparte, si hay) y se devuelve `null`, como cuando la reserva
   no llega (la siguiente pasada o petición sigue desde ahí, sin volver a leerlos).
3. **Torneo semanal** (`prepararSemanal`): se traen los **4** primeros libres de cada activo (`n <= 4`, en orden de
   activo y momento). El orden de los activos sale de la misma semilla con un Fisher-Yates completo (sus 20 primeros son
   los de hoy). Se toman los 20 primeros activos con su primer libre; se leen; el que sea alto se descarta y ese activo pasa
   a su siguiente libre; un activo sin ninguno bueno entre sus 4 sale y entra el siguiente de la lista. Menos de 20 → false
   (503 `sin_semanal`, como hoy). Los descartados (siempre a la cabeza de su cola) se queman en el mismo lote, con `gano`.
   Tope: **40 lecturas**. Sin descartados, el torneo sale igual que hoy (mismos setups y orden).
4. **Duelos y examen** (`elegirNoVistos` con `sinSpreadAlto`): dentro de cada tramo, los candidatos ya ordenados se miran por
   tandas del tamaño que falta (`tamano − elegidos.length`): los altos se saltan y la siguiente tanda los repone. Tope:
   **2 × tamano** lecturas en total; si se acaba, devuelve los que tenga (menos de los pedidos → el 422 `sin_setups` de
   siempre). Sin `sinSpreadAlto`, nada cambia (Entrenar no la usa).
5. Las llamadas: `verDiario`, `empezarDiario` y la tarea programada pasan `env.SETUPS`; `exigirTorneo` y la tarea
   programada, también; `crearExamen` y `crearDuelo` (y con él la revancha), también. Si el lote del reto o del torneo gana
   una sentencia, que el presupuesto de la tarea programada siga cuadrando (`COSTE`, `mantenimiento.test.ts` ≤ 50
   consultas por pasada, `avisos-competir.test.ts`).

- [ ] **Paso 1: pruebas en rojo.** Los «después» altos de las pruebas, con la física de la fábrica: lado en el stop con
  `r = −1.6` (coste 0,6) y el otro en el objetivo con `ratio − 0,6`; p. ej. `despuesDe(f, 0.6, -1.6)`.
  - `spread.test.ts`: `costeDelSpread` — venta en el stop con −1,6 → 0,6; compra en el stop con −1,03 → 0,03 (redondeo a
    4 decimales); los dos por tiempo con 0,3 y −1,1 → 0,4; coste justo 0,5 no es alto; `resultadosDe` lee la cola de un
    fichero con velas delante, cae al JSON entero si la cola no trae los dos lados, y da `null` sin fichero;
    `conSpreadAlto` devuelve solo los altos (con uno sin fichero entre ellos, que no sale).
  - `diario.test.ts`: con un alto entre los que el elector tomaría, el reto no lo lleva, lleva 5 buenos de 5 activos con
    la mezcla, y el alto queda `quemado`; el reto siguiente no lo vuelve a leer (cuenta de `get` de R2 con un envoltorio
    del bucket); sin altos, el reto de una fecha es el mismo que con el código de antes (mismos 5 y mismo orden); si con
    los altos fuera no se llega a la mezcla, `null` y los altos quemados. Ningún usado tiene libres anteriores en su
    activo (lo que evita las fugas), aunque haya quemados por el spread después de libres.
  - `semanal.test.ts`: un activo con la cabeza alta juega con su siguiente libre y la alta queda `quemada`; un activo con
    sus 4 altos sale y entra otro (siguen 20 de activos distintos); sin altos, los mismos 20 y el mismo orden que hoy; con
    solo 20 activos y uno sin buenos, false.
  - `duelos.test.ts` y `examen.test.ts`: con altos en el catálogo (sembrados con R2), ni el duelo (por `POST /api/duelos`)
    ni el examen (por `POST /api/sesiones`) los llevan, y siguen saliendo 10 y 30; en el examen, un difícil alto se
    sustituye por otro difícil.
  - Las cotas de siempre siguen: `coste.test.ts` (filas del examen y del duelo), `semanal.test.ts` y `duelos.test.ts`
    (consultas), `mantenimiento.test.ts` y `avisos-competir.test.ts` (presupuesto por pasada).
- [ ] **Paso 2:** `npm test -w @app/api -- --testTimeout=30000 test/spread.test.ts test/diario.test.ts test/semanal.test.ts test/duelos.test.ts test/examen.test.ts`
  → las nuevas fallan por lo que prueban.
- [ ] **Paso 3:** el cambio (`spread.ts`, los cuatro electores y sus llamadas).
- [ ] **Paso 4:** toda la API (`npm test -w @app/api -- --testTimeout=30000`) y `npm run tipos -w @app/api`, en verde; y
  `npm test -w @app/nucleo` si se toca el núcleo (no debería: `elegirDiario` no cambia).
- [ ] **Paso 5:** commit (`fix(api): el reto diario, el torneo, los duelos y el examen no eligen setups con el spread por encima de medio stop`).

## Task 3 (controlador): medir, fotografiar y documentar

- Medir otra vez la visita que solo mira la bienvenida con el servidor local y las cabeceras `x-medida-*` (mismo guion
  que el «antes»), y lo que cuestan en R2 un examen y un duelo nuevos, antes y después.
- Capturas de antes y después de lo que se ve (el botón de «Entrar sin cuenta» mientras espera) en el móvil (393×852) y en
  el portátil (1280×800): guion `app/e2e/capturas-invitado.spec.ts` y su config, como el de los arreglos.
- Resumen para Daniel en `docs/invitado-y-spread.md` (qué cambia, medidas, capturas, decisiones) y enlace desde
  `docs/simulacion-en-navegador.md`.
- Revisor final de toda la rama; batería completa y e2e desde la copia aparte; base local devuelta byte a byte.

## Resultado (2026-12-08)

- **Commits:** 87f22a6 (plan), 4c27c90 (Task 1, arreglo 8), 722dc3a (Task 2, arreglo 1b), ef40c84 (capturas), 778c6ec
  (resumen), 6468df7 y 68fe8c2 (tanda de arreglos de la revisión final), y el del resumen final.
- **Revisiones:** cada tarea, aprobada por su revisor sin críticos ni importantes. Revisión final de toda la rama: «con
  arreglos» (tres importantes: un «después» ilegible atascaba el reto y el torneo; la CPU de la pasada del lunes; Turnstile
  debajo de la hoja de registro en el móvil), resueltos en una sola tanda y comprobados en una revisión acotada.
- **Pruebas:** núcleo 308, API 580, app 777; e2e 173 bien y 13 omitidas, dos vueltas sin fallos.
- **Medidas:** la visita que solo mira la bienvenida pasa de 3 peticiones, una entrada anónima y 11 filas escritas a 0; quien
  entra gasta lo mismo que antes (12 filas). El examen nuevo pasa de 0 a 31-36 lecturas de R2 y el duelo de 0 a 10-11, con
  el mismo coste de D1. Detalle en `docs/invitado-y-spread.md`.
- **Decisiones del controlador:**
  - Tareas 1 y 2 en paralelo en la misma copia (no comparten ficheros).
  - «El torneo» del punto 1b es el torneo semanal; el Competitivo no se filtra (unos 750 ficheros al inscribirse).
  - La puerta del arranque se abre al montar con `cuentaYaPreparada() || bienvenidaVista()` (o al reintentar).
  - El panel de registro prepara la cuenta al abrirse (la ventana de Google tiene que salir del mismo toque).
  - Un «después» que falta no se descarta; uno ilegible sí (y se quema en el reto y el torneo).
  - Las lecturas de R2 por enlace cuentan en las 1.000 «a servicios internos» del plan gratuito, no en las 50: a medir en
    la beta.
  - Precalentar Firebase y Turnstile al marcar la edad, para más adelante.
- **Aparcado** (en «Lo que queda para más adelante» del resumen): Turnstile con el panel abierto para teclado y lector de
  pantalla; el examen de quien juega mucho lee cada vez más (recordar los altos: 1c o una marca); las respuestas de juego
  aún leen el «después» entero; detalles de pruebas (concurrencia con un alto, un acceso de prueba repetido, el espía de
  `console.error` sin `afterEach` en `diario.test.ts`).
