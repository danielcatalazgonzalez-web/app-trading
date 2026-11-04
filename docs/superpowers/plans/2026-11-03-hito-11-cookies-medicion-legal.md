# Hito 11: cookies, píxeles, medición y textos legales — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **En este proyecto:** executing-plans, con todas las tareas en la sesión principal y un único revisor al final (preferencia del autor).

**Objetivo:** dejar la app gratuita lista para abrir: aviso de cookies con píxeles de Meta y TikTok (apagados mientras no haya identificadores), Cloudflare Web Analytics preparado, medición propia con cierre diario y un comando, textos legales como plantilla y los invitados borrados a los 90 días.

**Arquitectura:** en la API, una tabla `eventos` (dos disparadores de SQLite y tres llamadas en el código) y una tabla `metricas_dia` que rellena un paso nuevo del mantenimiento de la tarea programada. Un script de `api/scripts` las lee. En la app, un módulo `cookies/` (configuración, consentimiento, carga de scripts y aviso) montado en `Marco`, y un módulo `legal/` (huecos, contenido y páginas) con sus rutas.

**Tecnología:** Cloudflare Worker + D1 (SQLite), React 19 + React Router 8 + Vite, Vitest (pool de Workers en la API, jsdom en la app) y Playwright.

**Spec:** `docs/superpowers/specs/2026-11-03-hito-11-cookies-medicion-legal-design.md`

## Restricciones globales

- Rama `hito-11`. Nada se publica ni se sube (push) sin que el autor lo pida.
- Invitados: se borran tras **90 días** sin actividad (`DIAS_INVITADO = 90`).
- Eventos: `apertura`, `visita`, `primer_ejercicio`, `reto_diario`, `registro`. `apertura`, `primer_ejercicio` y `registro`, uno por usuario; `visita` y `reto_diario`, uno por usuario y día. Día = fecha UTC `AAAA-MM-DD`.
- Si apuntar un evento falla, la petición del usuario no falla.
- Cierre de un día D: se escribe cuando empieza su **octavo día** (D ≤ hoy − 8), como mucho **un día por pasada**, y después no se toca. Eventos con usuario: se borran a los **30 días** (`dia < hoy − 30`), siempre después de cerrar sus días.
- Cifras de un día D: `nuevos` = aperturas de D; `jugaron` / `se_registraron` = de esos nuevos, cuántos tienen `primer_ejercicio` / `registro` con día entre D y D+6; `registros`, `retos` y `activos` = totales de `registro`, `reto_diario` y `visita` del día D; `vuelven_1` / `vuelven_7` = de esos nuevos, cuántos tienen `visita` el día D+1 / D+7.
- D1: unas 50 consultas por ejecución; cada sentencia de un lote cuenta.
- Variables de la build: `VITE_PIXEL_META`, `VITE_PIXEL_TIKTOK` y `VITE_CF_ANALYTICS`. Sin ninguna de las dos de píxeles, no hay aviso ni se carga ningún píxel. Nunca se crea `.env.local`.
- Consentimiento en `localStorage["consentimiento-cookies"]` = `{ decision, fecha, version }`. Se vuelve a preguntar si cambia la versión (la lista de píxeles configurados) o si pasan **365 días**. Sin almacenamiento, se pregunta en cada visita y cuenta como rechazo.
- «Aceptar» y «Rechazar»: el mismo componente `Boton`, con la misma variante y el mismo tamaño.
- Píxeles: visita de página al cargar y en cada cambio de ruta, y `CompleteRegistration` al crear la cuenta. Sin coincidencia avanzada: nunca se envían el email ni otros datos de la cuenta.
- Web Analytics se carga sin preguntar si hay token, porque no usa cookies.
- La CSP no admite scripts en línea: los «snippets» de Meta y TikTok se reproducen en TypeScript y solo se inyectan `<script src>`.
- Textos en español, tuteando. Todo texto nuevo que vea el usuario pasa por la skill `humanizer:humanizer` antes de su commit. En `app/src/textos.ts` hay espacios duros (NBSP) delante de % y $: hay que respetar los bytes exactos.
- Pruebas: `npm test --workspaces --if-present -- --testTimeout=30000`. De extremo a extremo: `npm run e2e -w @app/app` (unos 12 min; antes, parar el servidor local).
- Cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Lo que hay que vigilar en la revisión

1. **Navegador sin almacenamiento** (Safari privado, `localStorage` que lanza un error): el aviso sale, nada se rompe y no se carga ningún píxel. Prueba en la tarea 6.
2. **Bloqueadores de anuncios:** el script del píxel no carga (`onerror`). Ni la app ni `registroCompletado()` lanzan errores. Prueba en la tarea 6.
3. **Cambio de día a las 00:00 UTC:** un evento a las 23:59:59 cuenta en D y uno a las 00:00:00 en D+1, y la visita de D+1 cuenta para «vuelven el día 1». Prueba en la tarea 4.
4. **La tarea programada parada más de 30 días:** los días sin cerrar se cierran antes de borrar sus eventos. Prueba en la tarea 4.
5. **Primera visita desde un enlace de duelo** (`/duelo/:codigo`): el aviso sale ahí. Dentro de un ejercicio no sale, y vuelve al salir. Pruebas en las tareas 7 y 9.

---

### Tarea 1: invitados a los 90 días

**Archivos:**
- Modificar: `api/src/limpieza.ts` (`DIAS_INVITADO` y los comentarios que dicen 30)
- Probar: `api/test/limpieza.test.ts`

- [ ] **Paso 1: cambiar las pruebas a 90 días**

En `limpieza.test.ts`: el `describe` pasa a «…en 90 días…». Donde se crea un invitado vencido con `creado: 31` / `actividad: 31`, se usa `91`. En «de 50 en 50» y en la tarea programada, `creado: 91 + i`. Prueba nueva:

```ts
it("a los 89 días sin actividad sigue; a los 91 se borra", async () => {
  const sigue = await usuario({ creado: 89, actividad: 89 });
  const vence = await usuario({ creado: 91, actividad: 91 });
  expect(await borrarInvitadosInactivos(env, AHORA)).toBe(1);
  expect([await queda(sigue), await queda(vence)]).toEqual([true, false]);
});
```

- [ ] **Paso 2:** `npx vitest run test/limpieza.test.ts` (en `api/`). Debe FALLAR: la de 89/91 borra los dos.
- [ ] **Paso 3:** `DIAS_INVITADO = 90` y los comentarios de `limpieza.ts` dicen 90 días (decisión del autor del 2026-11-03).
- [ ] **Paso 4:** la misma orden: PASA.
- [ ] **Paso 5:** commit `feat(api): los invitados se borran a los 90 días sin actividad`.

### Tarea 2: tablas y disparadores de los eventos

**Archivos:**
- Crear: `api/migraciones/0014_metricas.sql`, `api/src/eventos.ts`, `api/test/eventos.test.ts`

**Interfaces:**
- Produce:
  - `type TipoEvento = "apertura" | "visita" | "primer_ejercicio" | "reto_diario" | "registro"`;
  - `sentenciaEvento(db: D1Database, usuario: string, tipo: TipoEvento, ahora: number): D1PreparedStatement`: `INSERT OR IGNORE INTO eventos (usuario, tipo, dia, creado)`, con `dia = fechaUtc(ahora)` y `creado = ISO(ahora)`;
  - `apuntarEvento(db: D1Database, usuario: string, tipo: TipoEvento, ahora: number): Promise<void>`: la ejecuta, y si falla escribe en `console.error` y no lanza.
- Tablas:
  - `eventos(usuario TEXT NOT NULL, tipo TEXT NOT NULL CHECK (tipo IN (…5…)), dia TEXT NOT NULL, creado TEXT NOT NULL)`, sin clave ajena: se borra a mano;
  - índice único parcial `(usuario, tipo) WHERE tipo IN ('apertura','primer_ejercicio','registro')`;
  - índice único parcial `(usuario, tipo, dia) WHERE tipo IN ('visita','reto_diario')`;
  - índice `(dia, tipo)`;
  - `metricas_dia(fecha TEXT PRIMARY KEY, nuevos, jugaron, se_registraron, registros, retos, activos, vuelven_1, vuelven_7 INTEGER NOT NULL) WITHOUT ROWID`.
- Disparadores (`unstable_splitSqlQuery` de wrangler separa bien `BEGIN … END`; comprobado el 2026-11-03):
  - `eventos_primer_ejercicio`: `AFTER INSERT ON respuestas WHEN NOT EXISTS (otra respuesta del mismo usuario con distinto id)`. Apunta `primer_ejercicio` con `dia = substr(NEW.creada, 1, 10)`;
  - `eventos_reto_diario`: `AFTER UPDATE OF completado ON diarios_jugados WHEN OLD.completado IS NULL AND NEW.completado IS NOT NULL`. Apunta `reto_diario` con `dia = substr(NEW.completado, 1, 10)`.
- En la cabecera de la migración, un aviso: una migración futura que rehaga `respuestas` o `diarios_jugados` tiene que volver a crear su disparador.

- [ ] **Paso 1: pruebas que fallan** en `eventos.test.ts`. Los `beforeEach` vacían `eventos`, `metricas_dia` y las tablas que se usan.
  - «sentenciaEvento apunta una vez por usuario los de una vez y una por día los diarios»: dos `apertura` el mismo día → 1 fila; dos `visita` el mismo día → 1; `visita` en dos días → 2;
  - «apuntarEvento no lanza si la tabla falla»: con un `db` cuyo `prepare` lanza, la promesa se resuelve y `console.error` se llama;
  - «la primera respuesta apunta primer_ejercicio, las siguientes no»: dos respuestas de un usuario con `creada` en días distintos → 1 evento, del día de la primera;
  - «una respuesta por la API también lo apunta»: con `nuevaSesion` y `responder` de `ayudas.ts` → 1 `primer_ejercicio` del usuario;
  - «completar el reto diario apunta reto_diario el día en que se completa»: un `UPDATE diarios_jugados SET completado = '2026-11-03T10:00:00.000Z'` → 1 evento con `dia = '2026-11-03'`; repetir el UPDATE con otra fecha no apunta nada más.
- [ ] **Paso 2:** `npx vitest run test/eventos.test.ts`: FALLA (no existe la tabla).
- [ ] **Paso 3:** escribir la migración 0014 y `api/src/eventos.ts`.
- [ ] **Paso 4:** `npx vitest run test/eventos.test.ts test/migracion.test.ts`: PASA. Después, `CI=1 npm run bd:local -w @app/api` aplica la 0014 en local sin errores.
- [ ] **Paso 5:** commit `feat(api): tablas de eventos y métricas con sus disparadores`.

### Tarea 3: apertura, visita y registro; fusión y borrado

**Archivos:**
- Modificar: `api/src/alta.ts` (`darDeAlta`), `api/src/yo.ts` (`datosYo`), `api/src/auth.ts` (`autenticar`), `api/src/cuenta.ts` (`fusionar`, `sentenciasBorrarUsuarios` y el comentario «23 sentencias»)
- Probar: `api/test/eventos.test.ts`

**Interfaces:**
- Consume: `apuntarEvento` y `sentenciaEvento` (tarea 2).

- [ ] **Paso 1: pruebas que fallan** (en `eventos.test.ts`):
  - «el alta de un invitado apunta apertura; repetir el alta no»: `POST /api/alta` dos veces con el mismo token y `alta: false` → 1 `apertura` y ningún `registro`;
  - «el alta ya registrada apunta apertura y registro»;
  - «GET /api/yo apunta una visita al día»: dos llamadas → 1 `visita`;
  - «pasar de invitado a registrado apunta registro una vez»: alta anónima y después peticiones con un token registrado (identidades no vacías) del mismo `sub` → 1 `registro`;
  - «la fusión descarta la apertura del invitado y pasa sus visitas sin repetir día»: el invitado tiene `apertura` y `visita` hoy y ayer, y la cuenta tiene `visita` hoy. Tras `POST /api/cuenta/fusionar`, la cuenta tiene 2 visitas (hoy y ayer) y su propia `apertura`, y no queda ningún evento del invitado;
  - «borrar la cuenta borra sus eventos» y «la limpieza de invitados borra sus eventos» (con `borrarInvitadosInactivos`).
- [ ] **Paso 2:** `npx vitest run test/eventos.test.ts`: FALLAN las nuevas.
- [ ] **Paso 3:** implementar:
  - `darDeAlta`: si `r.meta.changes === 1`, `apuntarEvento(…, "apertura")`, y también `"registro"` si no es anónimo;
  - `datosYo`: `apuntarEvento(…, "visita")`;
  - `autenticar`: solo si `fila.anonimo === 1 && anonimo === 0`, un lote con el `UPDATE` y `sentenciaEvento(…, "registro")`; el caso contrario sigue con el `UPDATE` solo;
  - `fusionar`: antes de `DELETE FROM usuarios`, `UPDATE OR IGNORE eventos SET usuario = ?2 WHERE usuario = ?1 AND tipo <> 'apertura'` y `DELETE FROM eventos WHERE usuario = ?1`;
  - `sentenciasBorrarUsuarios`: `DELETE FROM eventos WHERE usuario IN (…)` y el comentario a 24 sentencias.
- [ ] **Paso 4:** `npx vitest run` (toda la API): PASA. Si alguna prueba cuenta las sentencias del borrado o las consultas del alta, se ajusta.
- [ ] **Paso 5:** commit `feat(api): se apuntan la apertura, las visitas y el registro`.

### Tarea 4: cierre diario de las métricas

**Archivos:**
- Crear: `api/src/metricas.ts`, `api/test/metricas.test.ts`
- Modificar: `api/src/avisos.ts` (un paso de `mantenimiento`, justo antes de «puntuar el torneo semanal»)

**Interfaces:**
- Produce:
  - `interface CifrasDia { fecha: string; nuevos: number; jugaron: number; se_registraron: number; registros: number; retos: number; activos: number; vuelven_1: number; vuelven_7: number }`;
  - `SQL_CIFRAS_DIA: string`: un `SELECT` con `?1 = fecha` que devuelve una fila `CifrasDia` con las definiciones de las restricciones globales. Usa `date(?1, '+N day')`;
  - `cerrarMetricas(db: D1Database, ahora: number): Promise<boolean>`. Si existe, toma el día más antiguo con eventos que cumple `dia ≤ hoy − 8` y no está en `metricas_dia`, inserta su fila (`INSERT … SELECT` con `SQL_CIFRAS_DIA`) y devuelve `true`. Si no, borra los eventos con `dia < hoy − 30` y devuelve si borró alguno. Como mucho tres consultas.

- [ ] **Paso 1: pruebas que fallan** (`metricas.test.ts`, con `AHORA = 2026-11-20T03:00:00Z`; los eventos se siembran con SQL directo):
  - «cifras de un día»: para D = 2026-11-01 se siembran 4 aperturas (a, b, c, d). a juega el 01-01 y se registra el 01-03; b juega el 01-07 (dentro: D+6); c juega el 01-08 (fuera); a y b visitan el 01-02; a visita el 01-08; además hay 2 `reto_diario` y 3 `visita` el día D. Tras `cerrarMetricas`, la fila es `{ nuevos: 4, jugaron: 2, se_registraron: 1, registros: 0, retos: 2, activos: 3, vuelven_1: 2, vuelven_7: 1 }` (el `registro` de a cae el 01-03, no el día D);
  - «el borde de las 00:00 UTC»: apertura a las 2026-11-01T23:59:59Z y visita a las 2026-11-02T00:00:00Z → `vuelven_1: 1`;
  - «no cierra un día cuya semana no ha terminado»: solo eventos del 2026-11-13 (hoy − 7) → `false` y ninguna fila;
  - «un día por pasada, el más antiguo primero»: eventos el 11-01 y el 11-02 → la primera llamada cierra el 11-01 y la segunda el 11-02;
  - «una fila cerrada no cambia aunque luego se borre la cuenta»: se cierra el día, se borra el usuario con `sentenciasBorrarUsuarios` y la fila sigue igual;
  - «borra los eventos de más de 30 días, y nunca antes de cerrar su día»: hay eventos del 2026-10-10 (hoy − 41) sin cerrar. La primera llamada cierra el 10-10 y no borra. Las siguientes cierran lo que quede y después borran los de `dia < 2026-10-21`;
  - «la tarea programada lo hace como un paso más»: con `sinTemporadasPorCerrar` y sin otro trabajo, `tareaProgramada` cierra un día;
  - «como mucho tres consultas por llamada»: con un `db` envoltorio que cuenta las llamadas a `prepare`, ni cerrando ni borrando pasa de 3.
- [ ] **Paso 2:** `npx vitest run test/metricas.test.ts`: FALLA.
- [ ] **Paso 3:** implementar `metricas.ts` y añadir `["cerrar las métricas", () => cerrarMetricas(env.DB, ahora)]` al mantenimiento.
- [ ] **Paso 4:** `npx vitest run test/metricas.test.ts test/limpieza.test.ts test/avisos.test.ts test/avisos-competir.test.ts`: PASA.
- [ ] **Paso 5:** commit `feat(api): cierre diario de las métricas`.

### Tarea 5: el comando `metricas` y su semilla

**Archivos:**
- Crear: `api/scripts/metricas.ts`, `api/scripts/sembrar-metricas.ts`
- Modificar: `api/src/metricas.ts` (formato), `api/package.json` (scripts `metricas` y `sembrar-metricas`), `api/test/metricas.test.ts`

**Interfaces:**
- Consume: `SQL_CIFRAS_DIA` y `CifrasDia` (tarea 4).
- Produce: `tablaMetricas(dias: (CifrasDia & { provisional: boolean })[]): string`, una función pura. Es una tabla de texto, del día más reciente al más antiguo, con las columnas: fecha, nuevos, % jugaron, % se registraron, registros, retos, activos, % vuelven día 1 y % vuelven día 7. Los provisionales llevan `*`. Debajo van las medias de 7 y 30 días (sobre los días cerrados, cada porcentaje ponderado por sus nuevos) y la línea de la señal: «Retención a 7 días (30 días): X % — señal ≥ 20 %: sí/no». Sin nuevos, el porcentaje es «—».

- [ ] **Paso 1: prueba que falla** «tablaMetricas pondera las medias, marca los provisionales y da la señal». Con dos días cerrados ({nuevos 10, vuelven_7 3} y {nuevos 30, vuelven_7 5}) y uno provisional: la media a 7 días es 20 % (8/40), la salida contiene `señal ≥ 20 %: sí`, la fila provisional lleva `*` y un día con 0 nuevos muestra `—`.
- [ ] **Paso 2:** `npx vitest run test/metricas.test.ts`: FALLA.
- [ ] **Paso 3:** implementar:
  - `tablaMetricas`;
  - `scripts/metricas.ts`, que con `execSync("npx wrangler d1 execute entrenamiento --local|--remote --json --command …")` (como `puntuar-todo.ts`; `--remoto` en la línea de órdenes elige `--remote`) lee los últimos 30 días de `metricas_dia`. Para cada día de esos 30 sin fila y con eventos, usa `SQL_CIFRAS_DIA` como provisional; como `--command` no admite parámetros, `?1` se sustituye por la fecha entre comillas (la genera el script y se comprueba que sea `AAAA-MM-DD`). Imprime `tablaMetricas`;
  - `scripts/sembrar-metricas.ts` (como `sembrar-rankings.ts`, con un fichero SQL en `.wrangler/` y `--local`): borra los eventos y las métricas con usuario `semilla-metricas-*` y siembra 20 días de eventos con entre 5 y 15 aperturas diarias, una parte que juega, se registra y vuelve, con semilla fija.
- [ ] **Paso 4:** PASA la prueba. A mano: `npm run sembrar-metricas -w @app/api` y después `npm run metricas -w @app/api` → salen 20 días provisionales, y las cifras de uno coinciden con un recuento a mano por SQL. Con el servidor local en marcha, `curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*&time=<ms>"` cierra un día, y en el comando ese día pierde el `*`.
- [ ] **Paso 5:** commit `feat(api): comando de métricas y semilla local`.

### Tarea 6: configuración, consentimiento y carga de los píxeles

**Archivos:**
- Crear: `app/src/cookies/configuracion.ts`, `app/src/cookies/consentimiento.ts`, `app/src/cookies/scripts.ts`, `app/src/cookies/cookies.test.ts`
- Modificar: `app/src/vite-env.d.ts` (las tres variables)

**Interfaces:**
- Produce:
  - `interface ConfigCookies { meta?: string; tiktok?: string; analitica?: string }`;
  - `leerConfiguracion(): ConfigCookies` lee `import.meta.env.VITE_PIXEL_META`, `VITE_PIXEL_TIKTOK` y `VITE_CF_ANALYTICS`. **Solo si `import.meta.env.VITE_ACCESO === "local"`** (modo simulado, que desaparece de la build de producción) tiene preferencia `localStorage["pruebas-pixeles"]`, un JSON con la misma forma. Así se prueba de extremo a extremo sin cambiar `.env.simulado`;
  - `hayPixeles(c: ConfigCookies): boolean` y `versionPixeles(c: ConfigCookies): string` (los proveedores configurados en orden, p. ej. `"meta+tiktok"`);
  - `type Decision = "aceptar" | "rechazar"`, `leerDecision(version: string, ahora: number): Decision | null` y `guardarDecision(d: Decision, version: string, ahora: number): void`. La clave es `consentimiento-cookies`, y se vuelve a preguntar si cambia la versión o tras `CADUCIDAD_DIAS = 365`. Sin almacenamiento, `null` y no lanza;
  - `cargarPixeles(c: ConfigCookies): void` es idempotente. Crea las colas `fbq` / `ttq` como en los snippets oficiales, inyecta `https://connect.facebook.net/en_US/fbevents.js` y `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=<id>&lib=ttq`, y hace `init` y la primera visita de página;
  - `paginaVista(): void` y `registroCompletado(): void` no hacen nada si los píxeles no están cargados;
  - `borrarCookiesPixeles(): void` caduca `_fbp`, `_fbc` y `_ttp` en `path=/`, con y sin `domain`;
  - `cargarAnalitica(token: string): void` inyecta `https://static.cloudflareinsights.com/beacon.min.js` con `data-cf-beacon='{"token":"…"}'`, una sola vez.

- [ ] **Paso 1: pruebas que fallan** (`cookies.test.ts`, jsdom):
  - «sin identificadores no hay píxeles» y «versionPixeles cambia con la lista»;
  - «la decisión se guarda y caduca a los 365 días»: guardada en t, se lee en t + 364 días y es `null` en t + 366;
  - «otra versión vuelve a preguntar»;
  - «sin almacenamiento: null y sin errores» (con `localStorage.getItem` y `setItem` sustituidos por funciones que lanzan);
  - «cargarPixeles inyecta un script por proveedor configurado, una sola vez» (dos llamadas → 2 `<script>` con esos `src`);
  - «con el script bloqueado (onerror), registroCompletado no lanza»;
  - «registroCompletado sin píxeles cargados no hace nada»;
  - «cargarAnalitica inyecta el beacon con su token una vez».
- [ ] **Paso 2:** `npx vitest run src/cookies` (en `app/`): FALLA.
- [ ] **Paso 3:** implementar los tres módulos y tipar las variables en `vite-env.d.ts`.
- [ ] **Paso 4:** la misma orden: PASA.
- [ ] **Paso 5:** commit `feat(app): consentimiento y carga de píxeles y analítica`.

### Tarea 7: el aviso de cookies, Ajustes y la CSP

**Archivos:**
- Crear: `app/src/cookies/ProveedorCookies.tsx` (contexto y `useCookies`), `app/src/cookies/AvisoCookies.tsx`, `app/src/cookies/AvisoCookies.test.tsx`
- Modificar: `app/src/pantallas/Marco.tsx` (montar el proveedor dentro de `ProveedorRegistro`), `app/src/pantallas/Ajustes.tsx` (sección «Cookies»), `app/src/cuenta/PanelRegistro.tsx:56` y `app/src/pantallas/AccesoEmail.tsx:26` (`registroCompletado()` cuando `fin !== "entrada"`), `app/src/textos.ts` (`T.cookies`), `app/public/_headers` (CSP)

**Interfaces:**
- Consume: todo lo de la tarea 6.
- Produce: `useCookies(): { hayPixeles: boolean; decision: Decision | null; abrirAviso(): void }`.
- Comportamiento:
  - el proveedor lee la configuración al montarse; si hay token, `cargarAnalitica`; si la decisión es «aceptar», `cargarPixeles`; en cada cambio de `pathname`, `paginaVista()`;
  - aceptar: guardar y cargar;
  - rechazar: guardar, y si antes estaba aceptado, `borrarCookiesPixeles()` y `location.reload()`;
  - el aviso sale si `hayPixeles` y (`decision === null` o se abrió desde Ajustes);
  - **no sale en las rutas que no tienen barra de navegación por ser de juego** (`/sesion`, `/fondeo/jugar`, `/fondeo/competitivo`, `/diario`, `/competir/semanal` y `/duelo/:codigo/jugar`): así nunca tapa una barra de decisión, y vuelve al salir. Sí sale en `/bienvenida`, `/acceso/email` y `/duelo/:codigo`;
  - posición: fijo abajo, encima de la barra de navegación en el móvil (`bottom` con la altura de la barra más `env(safe-area-inset-bottom)`) y abajo a la derecha en el ordenador;
  - es una `region` con nombre «Cookies» y no mueve el foco.
- Textos `T.cookies`: el texto del aviso (dos líneas), «Aceptar», «Rechazar», «Más información», y en Ajustes el título «Cookies», «Cambiar tu elección», la elección actual y, sin píxeles, «Esta app no usa cookies que necesiten tu permiso.» con un enlace a `/legal/cookies`. La sección de Ajustes termina con un enlace a `/legal` (§8.4 del spec).
- CSP (`_headers`):
  - `script-src` añade `https://connect.facebook.net https://analytics.tiktok.com https://static.cloudflareinsights.com`;
  - `connect-src` añade `https://www.facebook.com https://analytics.tiktok.com https://cloudflareinsights.com`;
  - `img-src` añade `https://www.facebook.com`.

  Se comprueba con la documentación de cada proveedor y se ajusta lo mínimo.

- [ ] **Paso 1: pruebas que fallan** (`AvisoCookies.test.tsx`, con `renderizar` y los identificadores puestos con `vi.stubEnv("VITE_PIXEL_META", "111")`; Vitest no carga `.env.simulado`):
  - «sin píxeles no hay aviso, y Ajustes dice que no se usan cookies con permiso»;
  - «con píxeles sale en /bienvenida y en /duelo/abc; no en /sesion»;
  - «Aceptar y Rechazar tienen la misma clase»;
  - «rechazar lo cierra sin cargar ningún script»;
  - «aceptar carga los scripts y lo cierra»;
  - «Ajustes → Cambiar tu elección lo vuelve a abrir con la elección actual marcada»;
  - «de aceptar a rechazar recarga» (con `location.reload` sustituido);
  - «crear la cuenta llama a registroCompletado y entrar en una existente no».
- [ ] **Paso 2:** `npx vitest run src/cookies`: FALLA.
- [ ] **Paso 3:** implementar. Los textos nuevos pasan por `humanizer:humanizer`.
- [ ] **Paso 4:** `npm test -w @app/app`: PASA.
- [ ] **Paso 5:** commit `feat(app): aviso de cookies, su sitio en Ajustes y la CSP de los píxeles`.

### Tarea 8: páginas legales con huecos y sus enlaces

**Archivos:**
- Crear: `app/src/legal/huecos.ts`, `app/src/legal/contenido.ts`, `app/src/legal/PaginaLegal.tsx`, `app/src/legal/legal.test.tsx`, `app/scripts/huecos-legales.ts`
- Modificar: `app/src/pantallas/Legal.tsx` (índice), `app/src/App.tsx` (ruta `legal/:pagina`), `app/src/textos.ts` (quitar `T.legal.completo`, añadir los textos del índice y de los enlaces), `app/package.json` (script `huecos-legales`: `tsx scripts/huecos-legales.ts`), `app/src/pantallas/Bienvenida.tsx` (pie), `app/src/cuenta/PanelRegistro.tsx` (frase con enlaces), `app/src/competir/Competir.tsx` (enlace a las bases), `app/src/rangos/Rankings.tsx` (en el diálogo del apodo) y `app/src/rangos/PrivacidadRankings.tsx` (en Ajustes): enlace a `/legal/privacidad#apodos`

**Interfaces:**
- Produce:
  - `HUECOS: Record<ClaveHueco, string>`, con claves `titular`, `nif`, `domicilio`, `email`, `nombreApp`, `dominio`, `actualizada`, `ubicacionDatos`, `transferencias`, `cookiesTerceros` y `tribunal`, cada una con el valor `"[…]"` en mayúsculas (`"[NIF]"`…);
  - `huecosPendientes(): ClaveHueco[]` (los que siguen entre corchetes);
  - `interface PaginaLegal { id: "aviso-legal" | "privacidad" | "cookies" | "condiciones" | "competiciones"; titulo: string; resumen: string; secciones: { id: string; titulo: string; parrafos: string[]; lista?: string[] }[] }` y `PAGINAS_LEGALES: PaginaLegal[]`;
  - en el texto, un hueco se escribe `{clave}`. `PaginaLegal.tsx` lo sustituye y, si está pendiente, lo pinta como `<mark>`;
  - `/legal/:pagina` muestra la página, con la fecha `{actualizada}` arriba. Un id desconocido muestra `NoEncontrado`. Cada sección lleva su `id` para enlazarla (`#apodos`);
  - la página de cookies, si hay píxeles (`useCookies().hayPixeles`), tiene el botón «Cambiar tu elección», que abre el aviso (§6.1 del spec).
- Contenido: lo de §8.3 del spec, punto por punto. Para las bases, las reglas se sacan de `2026-10-25-hito-8…`, `2026-10-29-examen-ranking…` y `2026-11-01-hito-9…`, comprobando cada cifra con las constantes de `nucleo/src` y `api/src` (temporadas de 2 meses, examen de 30, Competitivo con −5 % diario y 50 setups en 10 días, torneo semanal, duelos y medallas). Si un documento y el código no coinciden, manda el código y se anota en el resultado del spec. Retenciones que deben aparecer en la privacidad: invitado 90 días, eventos 30 días, apodo reservado 30 días (`DIAS_RETENCION_APODO`) y copias 30 días (hito 12). El email no está en D1 y la IP no se guarda.
- Enlaces:
  - pie de la bienvenida: «Privacidad · Cookies · Legal»;
  - en el registro, junto a la casilla de edad: «Al crear la cuenta aceptas las condiciones de uso y has leído la privacidad». Pulsar un enlace cierra el panel y abre la página;
  - en Competir: «Bases de las competiciones».

- [ ] **Paso 1: pruebas que fallan** (`legal.test.tsx`):
  - «todo `{clave}` del contenido existe en HUECOS» (recorre todas las cadenas);
  - «huecosPendientes lista los que siguen entre corchetes»;
  - «/legal enseña las cinco páginas» y «/legal/privacidad enseña el hueco [EMAIL] resaltado»;
  - «/legal/otra es NoEncontrado»;
  - «la privacidad dice 90 días y tiene la sección #apodos»;
  - «con píxeles, la página de cookies abre el aviso con Cambiar tu elección»;
  - «la bienvenida enlaza la privacidad sin marcarse como vista»;
  - «el registro enlaza las condiciones y la privacidad».
- [ ] **Paso 2:** `npx vitest run src/legal src/pantallas/Bienvenida.test.tsx src/cuenta/PanelRegistro.test.tsx`: FALLA.
- [ ] **Paso 3:** implementar. Redactar los textos con `humanizer:humanizer`.
- [ ] **Paso 4:** `npm test -w @app/app` PASA, y `npm run huecos-legales -w @app/app` lista los 11 huecos y sale con el código 1.
- [ ] **Paso 5:** commit `feat(app): textos legales como plantilla y sus enlaces`.

### Tarea 9: de extremo a extremo y capturas

**Archivos:**
- Crear: `app/e2e/cookies.spec.ts`, `app/e2e/capturas-hito-11.spec.ts`
- Modificar: `app/e2e/ayudas.ts` (`conPixelesFalsos(context)`), `app/e2e/accesibilidad.spec.ts` (rutas `/legal/privacidad`, `/legal/competiciones` y el aviso abierto), `app/e2e/produccion.spec.ts` (la build de producción no contiene `pruebas-pixeles`: la sustitución de la tarea 6 solo existe en modo simulado)

**Interfaces:**
- Produce: `conPixelesFalsos(context): Promise<{ peticiones: string[]; violaciones: string[] }>`:
  - `addInitScript` que pone `pruebas-pixeles = {"meta":"111","tiktok":"AAA"}`;
  - `context.route` sobre `connect.facebook.net`, `analytics.tiktok.com` y `www.facebook.com`, que responde con JS vacío y apunta la URL;
  - `page.on("console")` apunta los mensajes de «Content Security Policy».

- [ ] **Paso 1: pruebas** (`cookies.spec.ts`, en móvil y en ordenador):
  - «sin píxeles no hay aviso»;
  - «rechazar: ninguna petición a Meta ni TikTok, ni después de navegar»;
  - «aceptar: piden su script, sin violaciones de la CSP, y una visita de página nueva al cambiar de ruta»;
  - «el aviso no sale dentro de un ejercicio y vuelve al salir»;
  - «en el móvil no tapa la barra de navegación» (las cajas de las dos no se solapan);
  - «la primera visita por un enlace de duelo enseña el aviso»;
  - «las páginas legales se abren desde la bienvenida sin elegir, y al volver sigue la bienvenida».

  `capturas-hito-11.spec.ts` (`@capturas`): el aviso en la bienvenida a 393×852 y en el ordenador, `/legal`, `/legal/privacidad`, el panel de registro con sus enlaces y la sección Cookies de Ajustes, en claro y en oscuro.
- [ ] **Paso 2:** parar el servidor local y ejecutar `npx playwright test e2e/cookies.spec.ts e2e/accesibilidad.spec.ts` (en `app/`): PASA. Si algo falla por la colocación o la CSP, se arregla en el código de las tareas 7 y 8.
- [ ] **Paso 3:** `npm run capturas -w @app/app -- capturas-hito-11` y revisar las capturas a mano: aspecto profesional, sin solapes, legible en claro y en oscuro.
- [ ] **Paso 4:** commit `test(e2e): el aviso de cookies, las páginas legales y las capturas del hito 11`.

### Tarea 10: documentos

**Archivos:**
- Modificar:
  - `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md`: §4.15 (90 días), §4.16 (la lista de espera Pro, al terminar la app gratuita), §4.17 (sin demo en la bienvenida y la medición según el spec del hito 11), §9, §13, §15 (nota sobre la señal de la lista de espera) y el hito 11 de §16;
  - `docs/superpowers/specs/2026-09-26-hito-5-examen-progreso-cuentas-design.md`: decisión del 2026-10-13, 90 días;
  - `docs/guias/hito-3b-cuentas.md`: dónde poner `VITE_PIXEL_META`, `VITE_PIXEL_TIKTOK` y `VITE_CF_ANALYTICS`; rellenar `app/src/legal/huecos.ts` y conectar `huecos-legales` a la publicación; dejar apagada la limpieza de cuentas anónimas de Firebase y comprobarlo;
  - el spec del hito 11: §14 «Resultado», con lo hecho, lo aplazado y cualquier diferencia entre documento y código encontrada en la tarea 8.

- [ ] **Paso 1:** editar los cuatro documentos (los textos de la guía para el autor, con humanizer).
- [ ] **Paso 2:** commit `docs: el hito 11 en los documentos de diseño`.

### Cierre

- [ ] Toda la batería: `npm test --workspaces --if-present -- --testTimeout=30000` y `npm run e2e -w @app/app`, con el servidor local parado. Todo PASA (la comprobación de contraste en claro en el móvil a veces falla sin motivo: se repite sola).
- [ ] Un único revisor final de toda la rama (`superpowers:requesting-code-review`), sus arreglos y el resultado en §14 del spec.
- [ ] Preguntar al autor, con AskUserQuestion, si se fusiona en `main`; después, pedir permiso para subirlo.
