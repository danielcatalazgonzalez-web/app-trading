# Hito 6 — Reto diario, racha y notificaciones: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- 5 setups iguales para todos cada día, sacados de una reserva propia.
- Sin revelar nada hasta acabar los 5.
- Al terminar: los resultados, lo que hicieron los demás, la racha y una tarjeta para compartir (texto e imagen).
- Avisos push a la hora elegida y un recordatorio a las 20:00.

**Architecture:**
- **Núcleo:** las reglas son funciones puras en `nucleo/src/diario.ts` (fechas, número, racha, casillas, tarjeta, elección de los 5 y próximo aviso).
- **Datos:** la migración 0005 añade el tipo de sesión `diario`, las tablas del reto, la cola de la reserva y las suscripciones push. Un script idempotente pasa a `reserva = 2` el bloque final de cada activo.
- **API:**
  - rutas nuevas `/api/diario…`; las respuestas siguen por `POST /api/respuestas`;
  - Web Push está en `api/src/push.ts`, con WebCrypto y `jose` (ya es dependencia);
  - la tarea programada cada 15 minutos prepara retos y envía avisos.
- **App:** las pantallas nuevas van en `app/src/diario/`. El service worker añade `push` y `notificationclick` con `importScripts`.

**Tech Stack:** TypeScript, Cloudflare Workers (D1, R2, Cron Triggers), zod, jose, WebCrypto, Vitest con `@cloudflare/vitest-plugin`, React 19 + react-router + Radix, vite-plugin-pwa (workbox), Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-10-08-hito-6-reto-diario-design.md` (aprobada el 2026-10-12)

## Global Constraints

- **Rama `hito-6`** (ya tiene la spec), en la carpeta normal, sin worktree.
- **El reto:**
  - 5 setups de nivel 1, de 5 activos distintos: 1 fácil, 3 medios y 1 difícil (`facil`, `media`, `dificil`), con intradía y swing mezclados;
  - el mismo para todos en cada fecha;
  - número = días desde `DIARIO_INICIO` + 1.
- **Fechas:** la API solo acepta las de ayer, hoy y mañana respecto a la fecha UTC del servidor (400 `fecha_fuera`).
- **Nada revelado antes de responder el 5.º:** ni resultados, ni «después», ni `momento`, ni `cierre`.
- **El «después» del reto** lleva solo el lado de la estrategia y va recortado en el siguiente setup del bloque del mismo activo.
- **Racha:** fechas seguidas con el reto completado, que terminan hoy o ayer; 0 si la última es anterior. Sin comodines.
- **Invitados:** juegan el reto fuera de su límite de 20 setups de prueba y tienen racha.
- **Avisos:**
  - a la hora elegida (por defecto 9:00);
  - recordatorio a las 20:00 locales solo con racha de 2 o más y sin haber jugado hoy;
  - como mucho 2 al día por suscripción;
  - el permiso solo se pide al pulsar un botón;
  - lotes de 50 envíos por ejecución y tipo.
- **Reserva:** 220 setups por activo (`POR_ACTIVO_DIARIO`). Nunca vuelven al catálogo general.
- **D1:** como mucho 100 parámetros por consulta y unas 50 consultas por petición. CPU del Worker: 10 ms en el plan gratuito.
- **Secretos:** la clave privada VAPID solo en `api/.dev.vars` (local, ignorado por git) o como secreto del Worker (3b). Nunca en el repositorio ni en el chat.
- **Textos:** en español, en `app/src/textos.ts` (sección `T.diario`). En pantalla, entre una cifra y su unidad (R, %, €, $, min) va `UNIDAD` (`graficos/formato.ts`, el espacio que no se parte; los formateadores ya lo ponen). El texto de la tarjeta para compartir va con espacios normales.
- **Ancho:** las pantallas de una columna (la del reto antes de empezar y la de después) usan la utilidad `pagina` de `estilos.css` (mismo ancho y centradas en el ordenador), nunca `max-w-xl` / `max-w-2xl`; la de jugar va a todo el ancho, como el ejercicio.
- **Sin dependencias nuevas.**
- **Commits:** cada uno termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisiones del plan (donde la spec no llega)

1. **Web Push propio**, con WebCrypto (cifrado RFC 8291, `aes128gcm`) y `jose` (firma VAPID ES256, RFC 8292). Sin librería nueva: las de Node no funcionan en Workers. Se verifica con el ejemplo del apéndice A de la RFC 8291.
2. **Solo se aceptan endpoints de servicios push conocidos:**
   - `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.push.apple.com` y `*.notify.windows.com`;
   - siempre por `https:`.
   - Así nadie puede usar la tarea programada para mandar peticiones a cualquier dirección.
3. **No se puede empezar una fecha anterior a otra ya empezada** (409 `fecha_pasada`). Si alguien jugara antes el reto de «mañana», sus gráficos le enseñarían cómo acaban los setups del mismo activo del reto de «hoy».
4. **Los retos se crean en orden de fecha:** `prepararHasta` crea los que falten desde el último. La creación de cada uno es atómica: un `intento` aleatorio y sentencias condicionadas a que ese intento ganó. Así dos peticiones a la vez no gastan la cola dos veces.
5. **El margen con el último público es por estilo: 12 h en intradía y 16 días en swing.** No sirve `momento + cierre`, porque el «después» llega hasta el fin del lado más largo más 20 velas (`fabrica/src/fabrica/generar.py:154`), que suele ser más que `cierre`.
6. **Las sesiones a medias se quedan `en_curso`:** no cuentan ni en Progreso ni en la racha. Responder fuera de la ventana da 409 `fecha_fuera`.
7. **Historial:** `GET /api/diarios?antes=` (20 por página). La spec lo pide en Perfil sin dar la ruta.
8. **Service worker:** se mantiene `generateSW` y se añade `importScripts: ["sw-push.js"]` (`app/public/sw-push.js`), en vez del `injectManifest` de la spec §8. No añade dependencias ni rehace la configuración del hito 5 (la lista de rutas excluidas `/api/` y `/__/`).
9. **Textos de los avisos:**
   - Aviso: «El reto #N está listo», con el cuerpo «5 setups nuevos. ¿Tú entrarías?».
   - Recordatorio: «No pierdas tu racha de N días», con el cuerpo «Juega el reto de hoy antes de medianoche.».
   - Los dos abren `/diario`.
10. **R total** = suma de la R de la estrategia en los setups donde entró. En la tarjeta: «+2,4 R» o «−0,8 R», con un decimal y coma.
11. **Como mucho 5 suscripciones por usuario** (dispositivos). La sexta sustituye a la más antigua.
12. **El aviso del 5.º setup:** la respuesta lleva `completado: true` y, en el mismo lote:
    - la sesión pasa a terminada;
    - `diarios_jugados.completado` toma la hora;
    - sube `progreso_version`.
13. **Los invitados sin actividad en 30 días se borran solos** (decisión del autor del 2026-10-13, spec del hito 5): el invitado ya no puede borrar sus datos (empezaría otra cuenta con 20 setups), y así ejerce su derecho de supresión. «Sin actividad»: creado hace más de 30 días y sin sesiones ni respuestas en los últimos 30. Lo hace la tarea programada, de 50 en 50, con las mismas sentencias que «Borrar mi cuenta» (más las tablas de este hito). La cuenta anónima de Firebase no se toca desde el Worker: en 3b se activa la limpieza automática de cuentas anónimas de Identity Platform.

## Review Focus

1. **Empezar «hoy» después de haber empezado «mañana»:** 409 `fecha_pasada`, y no se crea ninguna sesión. Prueba en la tarea 3.
2. **Pedir el reto de mañana cuando aún no existe el de hoy:** se crean los dos, en orden, y en cada activo el setup de hoy es anterior al de mañana. Prueba en la tarea 3.
3. **Suscripción con un endpoint de un host cualquiera o `http:`:** 400, y la tarea programada nunca lo llama. Prueba en la tarea 4.
4. **Dos peticiones a la vez que crean el mismo reto:** una sola lista y ningún setup gastado de más. Prueba en la tarea 3.
5. **El invitado con sus 20 gastados:** juega el reto entero, y `GET /api/yo` sigue diciendo 20. Pruebas en las tareas 2 y 3.

---

### Task 1: Las reglas del reto en el núcleo

**Files:**
- Create: `nucleo/src/diario.ts`
- Modify: `nucleo/src/index.ts` (`export * from "./diario";`)
- Test: `nucleo/test/diario.test.ts`

**Interfaces:**
- Consumes: `crearAleatorio(semilla: number): () => number` (`aleatorio.ts`); `aciertoDe`, `rMostrada` y `DecisionRevelada` (`progreso.ts`).
- Produces (desde `@app/nucleo`):

```ts
export const SETUPS_DIARIO = 5;
export const MEZCLA_DIARIO = { facil: 1, media: 3, dificil: 1 } as const;
export const PROFUNDIDAD_DIARIO = 10;          // cuántos de cada cola se miran
export const HORA_AVISO_DEFECTO = "09:00";
export const HORA_RECORDATORIO = "20:00";
export const MAX_AVISOS_DIA = 2;
export type Casilla = "acierto" | "fallo" | "duda";
export const EMOJI_CASILLA: Record<Casilla, string>;   // 🟩 🟥 ⬜
export interface CandidatoDiario { setup: string; activo: string; momento: string; dificultad: "facil" | "media" | "dificil" }
export function sumarDias(fecha: string, n: number): string;            // "YYYY-MM-DD"
export function fechaUtc(instante: number): string;
export function fechasValidas(ahora: number): [string, string, string]; // ayer, hoy, mañana (UTC)
export function numeroReto(fecha: string, inicio: string): number;      // inicio → 1
export function racha(fechas: readonly string[], hoy: string): { actual: number; maxima: number };
export function casillaDe(d: DecisionRevelada): Casilla;
export function rTotalDiario(ds: readonly DecisionRevelada[]): number;
export function textoTarjeta(t: { numero: number; casillas: Casilla[]; rTotal: number; enlace: string }): string;
export function elegirDiario(colas: Record<string, CandidatoDiario[]>, fecha: string): { setups: string[]; quemados: string[] } | null;
export function zonaValida(zona: string): boolean;
export function fechaLocal(zona: string, instante: number): string;
export function proximoInstante(zona: string, hora: string, desde: number): number;   // estrictamente después de `desde`
```

- [ ] **Step 1: Escribe las pruebas que fallan** en `nucleo/test/diario.test.ts`:
  - **«fechas y número»:**
    - `fechasValidas(Date.parse("2026-10-12T23:30:00Z"))` → `["2026-10-11", "2026-10-12", "2026-10-13"]`;
    - `sumarDias("2026-02-28", 1)` → `"2026-03-01"`;
    - `numeroReto("2026-10-12", "2026-10-12")` → 1 y `numeroReto("2027-10-12", "2026-10-12")` → 366.
  - **«racha»** (con `hoy = "2026-10-12"`):
    - `[]` → `{ actual: 0, maxima: 0 }`;
    - `["2026-10-10", "2026-10-11", "2026-10-12"]` → `{ actual: 3, maxima: 3 }`;
    - sin la de hoy pero con la de ayer, `["2026-10-11", "2026-10-10"]` → `actual: 2`;
    - `["2026-10-09", "2026-10-10"]` → `actual: 0, maxima: 2`;
    - fechas repetidas y desordenadas cuentan una vez;
    - un hueco reinicia: `["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-11", "2026-10-12"]` → `{ actual: 2, maxima: 3 }`.
  - **«casillas, R y tarjeta»:**
    - entró y la estrategia ganó → `acierto`; no entró y perdía → `acierto`; dudó → `duda`; entró y perdía → `fallo`;
    - `rTotalDiario` suma solo las que entró (2,0 + 0,4 = 2,4);
    - `textoTarjeta({ numero: 123, casillas: ["acierto","fallo","acierto","duda","acierto"], rTotal: 2.4, enlace: "https://x" })` → `"¿Tú entrarías? · Reto #123 🟩🟥🟩⬜🟩 +2,4 R\nhttps://x"`;
    - con `rTotal: -0.75` acaba en `"−0,8 R"`, con el signo menos U+2212.
  - **«elegir los 5»**, con colas de 8 activos de 10 setups cada uno, con dificultades variadas y momentos crecientes:
    - devuelve 5 setups de 5 activos distintos, con la mezcla 1/3/1;
    - la misma fecha da siempre lo mismo y otra fecha da otra cosa;
    - en cada activo, el elegido es posterior a todos sus quemados, y los quemados son exactamente los anteriores a él en su cola;
    - con colas que no llegan a la mezcla (todo `facil`), devuelve `null`.
  - **«zona, fecha local y próximo aviso»:**
    - `zonaValida("Europe/Madrid")` → true y `zonaValida("Marte/Base")` → false;
    - `fechaLocal("America/Los_Angeles", Date.parse("2026-10-12T05:00:00Z"))` → `"2026-10-11"`;
    - `proximoInstante("Europe/Madrid", "09:00", Date.parse("2026-03-28T10:00:00Z"))` → `Date.parse("2026-03-29T07:00:00Z")`, porque ese día empieza el horario de verano;
    - desde `2026-10-24T10:00:00Z` → `2026-10-25T08:00:00Z`, porque ese día acaba;
    - desde las 07:00:00Z exactas de un día en que tocaba a esa hora → el día siguiente.

- [ ] **Step 2:** `npm test -w @app/nucleo -- diario`. Expected: FAIL (el módulo no existe).
- [ ] **Step 3: Implementa `nucleo/src/diario.ts`.**
  - Las fechas se calculan con `Date.UTC` y la aritmética en días.
  - `fechaLocal` y `proximoInstante` usan `Intl.DateTimeFormat("en-CA", { timeZone, … })`. Para `proximoInstante`:
    1. supón la hora local como si fuera UTC;
    2. corrige con el desfase de la zona en ese instante;
    3. vuelve a corregir una vez, para los cambios de hora;
    4. si no queda después de `desde`, haz lo mismo con el día siguiente.
  - **`elegirDiario`** (la semilla es el número `AAAAMMDD` de la fecha):
    1. baraja los activos con `crearAleatorio`;
    2. por cada activo y mientras falte alguna dificultad, busca en sus primeros `PROFUNDIDAD_DIARIO` el primero de una dificultad que falte;
    3. si lo encuentra, lo elige, quema los anteriores de esa cola y pasa al siguiente activo; si no, salta el activo sin quemar nada;
    4. al final, baraja los 5 con el mismo generador; si falta algo, devuelve `null`.
- [ ] **Step 4:** `npm test -w @app/nucleo` y `npm run tipos -w @app/nucleo`. Expected: todo PASS, tipos limpios.
- [ ] **Step 5: Commit** — `feat(nucleo): reglas del reto diario (fechas, número, racha, casillas, tarjeta, elección y próximo aviso)`.

---

### Task 2: Datos: migración 0005, la reserva del reto, el límite del invitado y la cuenta

**Files:**
- Create: `api/migraciones/0005_diario.sql`, `api/src/reserva-diario.ts`, `api/scripts/reserva-diario.ts`
- Modify:
  - `api/src/catalogo.ts` (`reserva: 0 | 1 | 2`);
  - `api/src/acceso.ts` (`contarRespondidas`);
  - `api/src/cuenta.ts` (borrar y fusionar);
  - `api/scripts/cargar-local.ts` (llama a la reserva al acabar una carga completa);
  - `api/package.json` (script `reserva-diario:local`);
  - `api/README.md`.
- Test: `api/test/migracion.test.ts`, `api/test/reserva-diario.test.ts`, `api/test/invitado.test.ts`, `api/test/cuenta.test.ts`

**Interfaces:**
- Produces:
  - **Tablas de la 0005:**
    - `retos_diarios (fecha TEXT PK, numero INTEGER, intento TEXT, creado TEXT)`;
    - `retos_diarios_setups (fecha, orden, setup UNIQUE)`, con PK (`fecha`, `orden`);
    - `reserva_diario (setup PK, activo, momento, estado CHECK IN ('libre','usado','quemado'))`, con el índice `reserva_diario_cola (activo, estado, momento)`;
    - `diarios_jugados (usuario, fecha, sesion REFERENCES sesiones(id), completado TEXT)`, con PK (`usuario`, `fecha`);
    - `suscripciones_push (endpoint PK, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso, proximo_recordatorio, envios_fecha, envios, creada)`, con índices por `proximo_aviso` y por `proximo_recordatorio`.
  - **En `sesiones`:** `tipo` admite `'diario'`. Se reconstruyen `sesiones` y `sesion_setups` como en la 0004, con los mismos índices.
  - **`api/src/reserva-diario.ts`:**
    - `POR_ACTIVO_DIARIO = 220`;
    - `MARGEN_DIARIO = { intradia: 0.5, swing: 16 }` (días);
    - `sentenciasReservaDiario(porActivo = POR_ACTIVO_DIARIO): string[]`.
  - **`contarRespondidas(db, usuarioId)`** deja fuera las respuestas de sesiones `diario`. La usan el límite del invitado, `tamanoPermitido` y `GET /api/yo`.

- [ ] **Step 1: Escribe las pruebas que fallan.**
  - **`migracion.test.ts`**, «la 0005 conserva sesiones y respuestas y admite el tipo diario»: con datos de las migraciones anteriores, tras aplicar la 0005 siguen las sesiones, sus `sesion_setups` y sus respuestas, y se puede insertar una sesión `tipo = 'diario'`.
  - **`reserva-diario.test.ts`:**
    - «pasa a reserva 2 los 220 públicos más recientes de cada activo, con los dos estilos»: siembra 300 setups con `momento` por activo (intradía y swing alternos). Tras las sentencias, 220 tienen `reserva = 2` y fila en `reserva_diario`, y son los de `momento` mayor. Los de `reserva = 1` siguen igual.
    - «es idempotente»: ejecutarlas dos veces deja lo mismo, y un `usado` no vuelve a `libre` ni pasa a `quemado`.
    - «quema los del bloque que caen dentro del margen del último público»: el último público es swing y hay 3 setups del bloque en los 16 días siguientes. Esos 3 quedan `quemado` y el resto `libre`.
    - «un activo sin tiempos no entra».
    - «la reserva 2 no sale en Entrenar, examen ni fondeo»: un activo con todos sus setups en `reserva = 2` da `sin_setups` en Entrenar, 422 en el examen y `sin_meses` en el fondeo.
  - **`invitado.test.ts`**, «las respuestas del reto diario no cuentan para los 20» (Review Focus 5): con 20 respuestas de Entrenar y 3 de una sesión `diario` insertadas a mano, `GET /api/yo` da `respondidos: 20` y una sesión más de Entrenar da 403 `limite_invitado`.
  - **`cuenta.test.ts`:**
    - «borrar la cuenta borra sus retos diarios y suscripciones» (sin fallo de clave ajena);
    - «la fusión pasa los retos diarios del invitado salvo las fechas que ya tenía la cuenta, y sus suscripciones».
- [ ] **Step 2:** `npx vitest run test/migracion.test.ts test/reserva-diario.test.ts test/invitado.test.ts test/cuenta.test.ts --testTimeout=30000` en `api/`. Expected: FAIL.
- [ ] **Step 3: Implementa.**
  - **La 0005:** con `PRAGMA defer_foreign_keys = true`, como la 0004.
  - **`sentenciasReservaDiario`**, en este orden:
    1. inserta en `reserva_diario` los `ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento DESC) <= porActivo` de `reserva = 0 AND momento IS NOT NULL`, solo de activos sin filas en `reserva_diario`;
    2. pasa esos setups a `reserva = 2`;
    3. pasa a `quemado` los `libre` con `momento` menor que el mayor `momento + MARGEN_DIARIO[estilo]` de los públicos que quedan en su activo (con `julianday` y `strftime('%Y-%m-%dT%H:%M:%SZ', …)`).
  - **`contarRespondidas`:** `JOIN sesiones s ON s.id = r.sesion … AND s.tipo <> 'diario'`.
  - **`borrarCuenta`:** borra `diarios_jugados` y `suscripciones_push` antes que las sesiones.
  - **`fusionar`:**
    - `UPDATE diarios_jugados SET usuario = ?2 WHERE usuario = ?1 AND fecha NOT IN (SELECT fecha FROM diarios_jugados WHERE usuario = ?2)` y después `DELETE` de lo que quede del invitado;
    - `UPDATE suscripciones_push SET usuario = ?2 WHERE usuario = ?1`.
  - **`api/scripts/reserva-diario.ts`:** con `getPlatformProxy`, como `cargar-local.ts`, ejecuta las sentencias en un `batch` e imprime cuántos `libre` y `quemado` hay por activo. `cargar-local.ts` lo llama al acabar una carga completa.
- [ ] **Step 4:** las pruebas del paso 2, después `npx vitest run --testTimeout=30000` y `npx tsc --noEmit` en `api/`. Expected: todo PASS.
- [ ] **Step 5: Commit** — `feat(api): migración 0005 y reserva del reto diario; el reto no cuenta para el límite del invitado`.

---

### Task 3: La API del reto diario

**Files:**
- Create: `api/src/diario.ts`
- Modify:
  - `api/src/app.ts` (rutas);
  - `api/src/respuestas.ts` (sesiones `diario`);
  - `api/src/setups.ts` (`DatosSetupSesion.tipo` admite `"diario"`);
  - `api/src/examenes.ts` (`verResultado` de un `diario`);
  - `api/src/http.ts` (códigos `fecha_fuera`, `fecha_pasada` y `sin_reto`);
  - `api/src/env.ts` (`DIARIO_INICIO: string`);
  - `api/wrangler.jsonc` y `api/wrangler.local.jsonc` (`"DIARIO_INICIO": "2026-10-12"`);
  - `api/README.md`.
- Test: `api/test/diario.test.ts`, con una ayuda `sembrarReserva(activos, n)` en `api/test/ayudas.ts`: setups con `momento`, `reserva = 2`, fila `libre` en `reserva_diario` y sus ficheros.

**Interfaces:**
- Consumes: la tarea 1 (`fechasValidas`, `numeroReto`, `racha`, `casillaDe`, `rTotalDiario`, `textoTarjeta`, `elegirDiario`, `recorteDespues`, `recortarVelas`) y la tarea 2 (tablas).
- Produces:

```ts
export interface EstadoDiario { fecha: string; numero: number; setups: string[]; sesion: string | null; respondidos: number;
  completado: boolean; racha: number; rachaMaxima: number }
export interface FilaResultadoDiario { setup: string; decision: string; casilla: Casilla; r: number; entraron: number; jugadores: number }
export interface ResultadoDiario { fecha: string; numero: number; sesion: string; setups: FilaResultadoDiario[]; casillas: Casilla[];
  rTotal: number; racha: number; rachaMaxima: number; texto: string }
export interface FilaHistorialDiario { fecha: string; numero: number; casillas: Casilla[]; rTotal: number }
export async function prepararHasta(db: D1Database, fecha: string, inicio: string): Promise<number>;   // retos creados
export async function rachaDe(db: D1Database, usuarioId: string, hoy: string): Promise<{ actual: number; maxima: number }>;
export async function verDiario(env: Env, usuario: Usuario, fecha: string | null): Promise<Response>;           // GET /api/diario?fecha=
export async function empezarDiario(request: Request, env: Env, usuario: Usuario): Promise<Response>;          // POST /api/diario {fecha}
export async function responderDiario(env: Env, usuario: Usuario, datos: DatosSetupSesion, setup: string, decision: string): Promise<Response>;
export async function resultadoDiario(env: Env, usuario: Usuario, fecha: string): Promise<Response>;           // GET /api/diario/:fecha/resultado
export async function historialDiarios(env: Env, usuario: Usuario, antes: string | null): Promise<Response>;   // GET /api/diarios?antes=
export async function despuesDeDiario(env: Env, setup: string, direccion: "compra" | "venta"): Promise<ResultadoReto>;
```

- [ ] **Step 1: Escribe las pruebas que fallan** en `api/test/diario.test.ts`, con `sembrarReserva` sobre 8 activos con 20 setups cada uno y dificultades variadas.
  - «el mismo reto para todos»: dos usuarios piden `GET /api/diario?fecha=<hoy>` → 200 con los mismos `setups` (5) y `numero`. No hay `momento`, `cierre` ni `"compra":{`/`"venta":{` en el texto.
  - «fuera de la ventana»: con la fecha de anteayer o de pasado mañana, 400 `fecha_fuera`.
  - «una sesión por usuario y fecha»: `POST /api/diario` dos veces → la misma `sesion`, con 5 `sesion_setups`.
  - «no se puede volver atrás» (Review Focus 1): tras `POST` de mañana, el `POST` de hoy da 409 `fecha_pasada` y no crea sesión.
  - «se crean en orden» (Review Focus 2): pedir mañana sin que exista hoy crea los dos. En cada activo que salga en los dos, el `momento` del setup de hoy es menor que el de mañana. Los quemados de cada activo son anteriores a sus elegidos.
  - «creación a la vez» (Review Focus 4): dos `prepararHasta` a la vez para la misma fecha → un solo `retos_diarios`, 5 filas en `retos_diarios_setups`, y en `reserva_diario` solo 5 `usado`.
  - «responder no revela nada hasta el 5.º»:
    - las 4 primeras respuestas dan 201 `{ ok: true }`, sin `despues`;
    - repetir una da 409 `respondido` sin resultado;
    - la 5.ª da 201 `{ ok: true, completado: true }`, y quedan la sesión `terminada`, `diarios_jugados.completado` no nulo y `progreso_version` + 1.
  - «antes y resultado»: el «antes» de los 5 se entrega desde el principio. `GET /api/sesiones/:id/setups/:s/resultado` da 404 hasta completar; después devuelve `{ resultado }` (solo el lado de la estrategia), recortado en el siguiente setup del bloque del mismo activo.
  - «resultado del día»: 404 sin completar. Completado, cada fila lleva `casilla`, `r`, `entraron` y `jugadores`, que suman las respuestas de todos los usuarios. Además, `rTotal`, `racha: 1` y `texto` con `Reto #${numeroReto(hoy, env.DIARIO_INICIO)}`. Las pruebas nunca dan por hecho que hoy es `DIARIO_INICIO`.
  - «no crea fechas viejas»: con `retos_diarios` vacío y `DIARIO_INICIO` 40 días atrás, pedir hoy crea solo ayer y hoy.
  - «racha»: completar ayer y hoy → `racha: 2, rachaMaxima: 2` en `GET /api/diario`.
  - «invitado» (Review Focus 5): un invitado con 20 respuestas de Entrenar juega y completa el reto, y `GET /api/yo` sigue con 20.
  - «responder fuera de la ventana»: con la sesión de una fecha que ya salió de la ventana (fecha cambiada a mano en `filtros` y `diarios_jugados`), 409 `fecha_fuera`.
  - «historial»: tras dos retos completados, `GET /api/diarios` devuelve los dos, del más reciente al más antiguo, con `casillas` y `rTotal`. Con `?antes=<fecha>` pagina.
  - «reserva agotada»: sin colas suficientes, `GET /api/diario` da 503 `sin_reto`.
- [ ] **Step 2:** `npx vitest run test/diario.test.ts --testTimeout=30000` en `api/`. Expected: FAIL.
- [ ] **Step 3: Implementa `api/src/diario.ts` y las conexiones.**
  - **`prepararHasta`:**
    1. empieza en la mayor de tres fechas: el día después de la última de `retos_diarios`, la de ayer (UTC) e `inicio`. Nunca crea fechas que ya salieron de la ventana, porque nadie puede jugarlas;
    2. crea en orden cada fecha que falte hasta `fecha`;
    3. por cada una, lee las colas de los primeros `PROFUNDIDAD_DIARIO` `libre` de cada activo con una sola consulta (`ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento)`);
    4. llama a `elegirDiario` y, en un `batch`: `INSERT OR IGNORE` en `retos_diarios` con un `intento` aleatorio; después las filas de `retos_diarios_setups` y los `UPDATE` de `reserva_diario` a `usado`/`quemado`, todos con `WHERE EXISTS (SELECT 1 FROM retos_diarios WHERE fecha = ? AND intento = ?)`.
  - **`verDiario` y `empezarDiario`:** una fecha anterior a `env.DIARIO_INICIO` da 400 `fecha_fuera`. Antes de nada, llaman a `prepararHasta(fecha)` con `env.DIARIO_INICIO`. La sesión es `tipo 'diario'`, `nivel 1`, `tamano 5` y `filtros {"fecha": …}`, y se crea en el mismo lote que su fila en `diarios_jugados`, con `INSERT OR IGNORE`.
  - **`responderDiario`:**
    - comprueba que la fecha de `filtros` está en `fechasValidas`;
    - no aplica el límite del invitado y sí `comprobarLimites`;
    - guarda como el examen (`ON CONFLICT DO NOTHING`, un 409 `respondido` sin nada);
    - con la 5.ª, el lote de la decisión 12.
  - **`resultadoDiario`:** las decisiones salen de `decisionesDeSesion` y las estadísticas, de una consulta `GROUP BY r.setup` con `JOIN sesiones s … s.tipo = 'diario'` sobre los 5 setups.
  - **`verResultado` (`examenes.ts`):** un `diario` exige `estado = 'terminada'` y devuelve `despuesDeDiario`. Ahí el siguiente setup es el siguiente de `reserva_diario` del mismo activo por `momento`, sea cual sea su estado.
  - **Rutas en `app.ts`:** `GET /diario`, `POST /diario`, `GET /diario/:fecha/resultado` (con `RUTA_DIARIO = /^\/diario\/(\d{4}-\d{2}-\d{2})\/resultado$/`) y `GET /diarios`.
- [ ] **Step 4:** `npx vitest run --testTimeout=30000` y `npx tsc --noEmit` en `api/`. Expected: todo PASS.
- [ ] **Step 5: Commit** — `feat(api): reto diario (mismo para todos, sin revelar hasta el final, resultados con los demás, racha e historial)`.

---

### Task 4: Avisos: Web Push, suscripciones y tarea programada

**Files:**
- Create: `api/src/push.ts`, `api/src/avisos.ts`, `api/src/limpieza.ts`, `api/scripts/claves-push.ts`
- Modify:
  - `api/src/app.ts` (rutas, y `scheduled` en `crearApp`);
  - `api/src/env.ts` (`VAPID_PUBLICA?: string; VAPID_PRIVADA?: string; VAPID_SUJETO: string`);
  - `api/wrangler.jsonc` y `api/wrangler.local.jsonc`:
    - `"VAPID_SUJETO": "mailto:avisos@example.com"`;
    - `"triggers": { "crons": ["*/15 * * * *"] }`;
  - `api/vitest.config.ts` (`miniflare.bindings` con un par de claves VAPID de prueba, generadas una vez y marcadas «solo pruebas»);
  - `api/package.json`:
    - `"claves-push": "tsx scripts/claves-push.ts"`;
    - `dev:local` con `--test-scheduled`;
  - `api/src/http.ts` (código `sin_avisos`);
  - `api/src/cuenta.ts` (`sentenciasBorrarUsuario`, que comparten `borrarCuenta` y la limpieza; incluye `suscripciones_push` y `diarios_jugados`);
  - `api/README.md`.
- Test: `api/test/push.test.ts`, `api/test/avisos.test.ts`, `api/test/limpieza.test.ts`

**Interfaces:**
- Consumes: `prepararHasta` y `rachaDe` (tarea 3); `proximoInstante`, `fechaLocal`, `zonaValida`, `HORA_RECORDATORIO`, `MAX_AVISOS_DIA` y `numeroReto` (tarea 1).
- Produces:

```ts
// push.ts
export const HOSTS_PUSH: readonly (string | RegExp)[];
export function endpointValido(url: string): boolean;
export async function cifrarAviso(texto: string, s: { p256dh: string; auth: string },
  prueba?: { sal: Uint8Array; servidor: CryptoKeyPair }): Promise<Uint8Array>;      // RFC 8291, un registro de 4096
export async function cabeceraVapid(endpoint: string, claves: { publica: string; privada: string }, sujeto: string, ahora: number): Promise<string>;
export interface Aviso { titulo: string; cuerpo: string; url: string }
export async function enviarAviso(env: Env, s: { endpoint: string; p256dh: string; auth: string }, aviso: Aviso,
  hacerFetch: typeof fetch, ahora: number): Promise<"enviado" | "caducada" | "fallo">;
// avisos.ts
export async function claveAvisos(env: Env): Promise<Response>;                                       // GET /api/push/clave
export async function guardarSuscripcion(request: Request, env: Env, usuario: Usuario): Promise<Response>;   // PUT /api/push/suscripcion
export async function borrarSuscripcion(request: Request, env: Env, usuario: Usuario): Promise<Response>;    // DELETE /api/push/suscripcion
export const LOTE_AVISOS = 50;
export const MAX_SUSCRIPCIONES = 5;
export async function tareaProgramada(env: Env, ahora: number, hacerFetch: typeof fetch):
  Promise<{ preparados: number; avisos: number; recordatorios: number; borradas: number; invitadosBorrados: number }>;
// cuenta.ts
export function sentenciasBorrarUsuario(env: Env, usuarioId: string): D1PreparedStatement[];
// limpieza.ts
export const DIAS_INVITADO = 30;
export async function borrarInvitadosInactivos(env: Env, ahora: number, lote?: number): Promise<number>;   // lote = 50; devuelve cuántos borró
```

- [ ] **Step 1: Escribe las pruebas que fallan.**
  - **`push.test.ts`:**
    - «cifra como el ejemplo de la RFC 8291»: con las claves, la sal, el texto y el resultado del apéndice A, copiados de https://www.rfc-editor.org/rfc/rfc8291#appendix-A, `cifrarAviso` da exactamente el cuerpo esperado en base64url.
    - «el navegador lo descifra»: con un par de claves de suscripción generado en la prueba y una función `descifrar` de prueba (RFC 8291 al revés), sale el mismo texto.
    - «cabecera VAPID»:
      - tiene la forma `vapid t=<jwt>, k=<clave pública>`;
      - `jwtVerify` de `jose` con la clave pública la acepta;
      - `aud` es el origen del endpoint, `sub` es el sujeto y `exp` cae dentro de las 24 h.
    - «hosts permitidos»:
      - `endpointValido` acepta `https://fcm.googleapis.com/fcm/send/x` y `https://web.push.apple.com/x`;
      - rechaza `http://fcm.googleapis.com/x`, `https://ejemplo.com/x` y `https://fcm.googleapis.com.ejemplo.com/x`.
  - **`avisos.test.ts`**, con un `fetch` falso que apunta cada envío (URL, cabeceras y cuerpo) y devuelve 201, o 410 para un endpoint concreto:
    - «sin claves VAPID»: con un `env` sin `VAPID_PUBLICA`, `GET /api/push/clave` da 503 `sin_avisos`.
    - «suscribirse valida»:
      - 400 con un endpoint de otro host o `http:` (Review Focus 3), con una zona inválida o con una hora que no sea `HH:MM`;
      - 204 con uno bueno, y queda `proximo_aviso` igual a `proximoInstante(zona, hora, ahora)`;
      - repetir con el mismo endpoint actualiza la hora;
      - la sexta suscripción del mismo usuario borra la más antigua.
    - «la tarea manda el aviso una vez y lo pasa al día siguiente»: con `proximo_aviso` vencido, `tareaProgramada` hace 1 envío a ese endpoint, con `Content-Encoding: aes128gcm`, `TTL` y `Authorization: vapid …`. `proximo_aviso` pasa al día siguiente a las 9:00 locales. Una segunda ejecución no envía nada.
    - «recordatorio solo con racha de 2 o más y sin haber jugado hoy»: hay tres suscripciones vencidas, una por caso (racha 1, racha 2 con el reto de hoy completado, racha 2 sin jugar hoy); solo envía a la tercera, con «No pierdas tu racha de 2 días».
    - «como mucho 2 al día»: con `envios = 2` y `envios_fecha` = hoy local, no envía y reprograma.
    - «borra las caducadas»: un 410 borra la suscripción y `borradas` = 1.
    - «lotes»: con 60 avisos vencidos, la primera ejecución envía 50 y la segunda 10.
    - «prepara 7 días»: con la reserva sembrada, la tarea deja creados los retos de hoy a hoy + 7 (UTC).
    - «avisa antes de agotarse»: con menos de 150 setups `libre` (30 días), la tarea hace un `console.warn` con el recuento (con un espía).
  - **`limpieza.test.ts`** (decisión del plan 13):
    - «borra al invitado sin actividad en 30 días, con todo lo suyo»: creado hace 31 días, con una sesión, respuestas y una suscripción de hace 31 días → `borrarInvitadosInactivos` devuelve 1 y no queda nada suyo en `usuarios`, `sesiones`, `sesion_setups`, `respuestas`, `suscripciones_push` ni `diarios_jugados`;
    - «no toca al invitado con actividad reciente»: creado hace 40 días, con una respuesta de hace 10 → sigue;
    - «no toca a los registrados»: uno registrado sin actividad en 60 días → sigue;
    - «de 50 en 50»: con 60 invitados inactivos, la primera llamada borra 50 y la segunda 10;
    - «la tarea programada lo hace»: `tareaProgramada` devuelve `invitadosBorrados: 1` con un invitado inactivo.
- [ ] **Step 2:** `npx vitest run test/push.test.ts test/avisos.test.ts --testTimeout=30000`. Expected: FAIL.
- [ ] **Step 3: Implementa.**
  - **`cifrarAviso`** (RFC 8291 con el formato de RFC 8188):
    - ECDH P-256 entre la clave efímera del servidor y `p256dh`;
    - IKM = HKDF(auth, ecdh, "WebPush: info\0" ‖ ua_public ‖ as_public, 32);
    - CEK = HKDF(sal, IKM, "Content-Encoding: aes128gcm\0", 16) y NONCE = HKDF(sal, IKM, "Content-Encoding: nonce\0", 12);
    - AES-128-GCM sobre texto ‖ 0x02;
    - cabecera = sal (16) ‖ rs = 4096 (4 bytes) ‖ idlen = 65 ‖ as_public.
  - **`cabeceraVapid`:** `SignJWT` de `jose`, con `alg: "ES256"`, `aud` (origen), `exp` (+12 h) y `sub`. La clave privada se importa como JWK P-256, con `d` sacado de `VAPID_PRIVADA` y `x`/`y` de `VAPID_PUBLICA`, que es el punto sin comprimir en base64url.
  - **`enviarAviso`:**
    - hace `POST` al endpoint con `TTL: 43200`, `Urgency: normal`, `Content-Type: application/octet-stream`, `Content-Encoding: aes128gcm` y `Authorization`;
    - el cuerpo es `JSON.stringify(aviso)` cifrado;
    - 404 o 410 → `"caducada"`; otro error → `"fallo"`.
  - **`tareaProgramada`:**
    1. `prepararHasta(sumarDias(fechaUtc(ahora), 7))`;
    2. avisos (`WHERE proximo_aviso <= ? ORDER BY proximo_aviso LIMIT 50`);
    3. recordatorios (`recordatorio = 1 AND proximo_recordatorio <= ?`), con `rachaDe` y la fecha local para decidir;
    4. cada suscripción se reprograma siempre con `proximoInstante` y se cuentan los envíos del día local;
    5. si quedan menos de 150 `libre` en `reserva_diario`, `console.warn`;
    6. `borrarInvitadosInactivos(env, ahora)` (`anonimo = 1 AND creado < corte`, sin sesiones ni respuestas con fecha `>= corte`, `LIMIT 50`; cada uno con `sentenciasBorrarUsuario` en un lote).
  - **En `crearApp`:** `scheduled(controller, env, ctx) { ctx.waitUntil(tareaProgramada(env, controller.scheduledTime, dependencias.fetchExterno ?? fetch)) }`.
  - **`claves-push.ts`:** genera el par ECDSA P-256 con `crypto.subtle` y escribe o actualiza `VAPID_PUBLICA` y `VAPID_PRIVADA` en `api/.dev.vars`. Nunca las imprime.
- [ ] **Step 4:** `npx vitest run --testTimeout=30000` y `npx tsc --noEmit` en `api/` (con `test/limpieza.test.ts`). Después, `npm run claves-push -w @app/api`, y comprueba que `git status` no enseña `.dev.vars`. Expected: todo PASS y nada que subir.
- [ ] **Step 5: Commit** — `feat(api): avisos del reto diario (Web Push con VAPID, suscripciones y tarea programada cada 15 minutos)`.

---

### Task 5: La app: cliente, rutas, Inicio y textos

**Files:**
- Create: `app/src/diario/fecha.ts`, `app/src/diario/TarjetaDiario.tsx`, `app/src/diario/TarjetaDiario.test.tsx`
- Modify:
  - `app/src/api/tipos.ts`, `app/src/api/cliente.ts` (con su prueba) y `app/src/test/renderizar.tsx` (`clienteQuieto`);
  - `app/src/App.tsx` (rutas);
  - `app/src/pantallas/Marco.tsx` (sin barra en `/diario`);
  - `app/src/pantallas/Inicio.tsx` (la tarjeta arriba; sale de `PROXIMAMENTE`);
  - `app/src/textos.ts` (`T.diario`).
- Test: `app/src/api/cliente.test.ts`, `app/src/diario/TarjetaDiario.test.tsx`, `app/src/pantallas/Inicio.test.tsx`

**Interfaces:**
- Consumes: las rutas de las tareas 3 y 4.
- Produces:
  - **Tipos:** `EstadoDiario`, `ResultadoDiario`, `FilaResultadoDiario` y `FilaHistorialDiario`, iguales a los de la tarea 3; `Casilla` se reexporta.
  - **`Cliente`:**

```ts
diario(fecha: string): Promise<EstadoDiario>;
empezarDiario(fecha: string): Promise<{ sesion: string; setups: string[] }>;
responderDiario(sesion: string, setup: string, decision: "entraria" | "no_entraria" | "dudo"): Promise<{ completado: boolean }>;   // 409 respondido = ok
resultadoDiario(fecha: string): Promise<ResultadoDiario>;
diarios(antes?: string): Promise<FilaHistorialDiario[]>;
claveAvisos(): Promise<string>;
guardarSuscripcion(s: { endpoint: string; keys: { p256dh: string; auth: string }; zona: string; horaAviso: string; recordatorio: boolean }): Promise<void>;
borrarSuscripcion(endpoint: string): Promise<void>;
```

  - **`app/src/diario/fecha.ts`:** `hoyLocal(): string` (con `fechaLocal` y la zona del dispositivo) y `zonaDispositivo(): string`.
  - **`T.diario`:** textos exactos:
    - `titulo: "Reto diario"`, `tarjeta: (n) => \`Reto #${n} · 5 setups\``;
    - `jugar: "Jugar"`, `seguir: (n) => \`Seguir · ${n} de 5\``, `hecho: "Hecho · ver resultados"`;
    - `racha: (n) => n === 1 ? "1 día" : \`${n} días\``, `rachaMaxima: (n) => \`Máxima: ${n}\``;
    - `setupDe: (i) => \`Setup ${i} de 5\``;
    - `entro: (p) => \`El ${p} % entró\``, `jugadores: (n) => n === 1 ? "1 jugador" : \`${n} jugadores\``;
    - `compartir: "Compartir"`, `copiar: "Copiar texto"`, `copiado: "Copiado"`, `descargar: "Descargar imagen"`;
    - `activarAvisos: "Activar avisos"`, `registrateRacha: "Regístrate gratis para no perder tu racha"`;
    - `fechaPasada: "Ya has empezado un reto posterior."`, `sinReto: "Hoy no hay reto. Vuelve mañana."`, `errorCargar: "No se pudo cargar el reto."`;
    - `historialTitulo: "Retos diarios"`, `vacio: "Aún no has completado ningún reto diario."`;
    - y los de los avisos (tarea 7).

- [ ] **Step 1: Escribe las pruebas que fallan.**
  - **`cliente.test.ts`:** `responderDiario` trata el 409 `respondido` como `{ completado: false }` y lanza `ErrorApi` con `fecha_fuera`; `diario("2026-10-12")` pide `/api/diario?fecha=2026-10-12`.
  - **`TarjetaDiario.test.tsx`:**
    - sin empezar: «Reto #3 · 5 setups», «Jugar» lleva a `/diario` y sale la racha «2 días»;
    - con 3 respondidos: «Seguir · 4 de 5»;
    - completado: «Hecho · ver resultados» lleva a `/diario/<fecha>`;
    - si el cliente falla, no rompe Inicio (la tarjeta no sale).
  - **`Inicio.test.tsx`:** la tarjeta sale antes de «Haz un examen», y «Próximamente» ya no tiene el reto diario.
- [ ] **Step 2:** `npx vitest run src/api src/diario src/pantallas/Inicio.test.tsx` en `app/`. Expected: FAIL.
- [ ] **Step 3: Implementa** lo de **Files**.
  - Rutas: `diario` (`JugarDiario`), `diario/:fecha` (`ResultadoDiario`), `diarios` (`HistorialDiario`) y `diarios/:id/:setup` (`Repaso de="diario"`). Los componentes que aún no existen, como marcadores que exportan `null`, se rellenan en las tareas 6 y 7.
  - `Marco`: `conBarra` excluye `/diario`.
- [ ] **Step 4:** `npx vitest run` y `npx tsc --noEmit` en `app/`. Expected: todo PASS.
- [ ] **Step 5: Commit** — `feat(app): reto diario en Inicio, cliente y rutas`.

---

### Task 6: La app: jugar, resultado, repaso y compartir

**Files:**
- Create:
  - `app/src/diario/JugarDiario.tsx` y `ResultadoDiario.tsx`;
  - `app/src/diario/compartir.ts` e `imagenTarjeta.ts`;
  - sus pruebas: `JugarDiario.test.tsx`, `ResultadoDiario.test.tsx` y `compartir.test.ts`.
- Modify: `app/src/pantallas/Repaso.tsx` (`de: "examen" | "fondeo" | "diario"`; el `diario` usa `resultadoReto`, como el fondeo); `app/src/textos.ts`.

**Interfaces:**
- Consumes: el cliente de la tarea 5; `BarraDecision` (nivel 1), `PanelGraficos`, `DatosSetup`, `useEnLinea`, `aResultadoSetup` (`fondeo/resultado.ts`) y `textoTarjeta`.
  - Desde el 2026-10-13 (main), la pantalla de jugar se ve como el ejercicio y el fondeo: «Setup 2 de 5», la barra de progreso y la ✕ para salir en una fila; debajo, `DatosSetup` (tarjeta con stop, objetivo y ratio), `MenuIndicadores` (con `invitado` para el invitado: uno a su elección) y `PanelGraficos` (en el móvil, un solo gráfico que mide su alto hasta la barra con `data-barra-abajo`, que `BarraDecision` ya lleva).
- Produces:
  - `compartir(r: ResultadoDiario, enlace: string): Promise<"compartido" | "copiado" | "cancelado">`;
  - `dibujarTarjeta(r: ResultadoDiario, enlace: string): Promise<Blob>` (PNG de 1080 × 1080).

- [ ] **Step 1: Escribe las pruebas que fallan.**
  - **`JugarDiario.test.tsx`:**
    - «empieza la sesión y enseña "Setup 1 de 5"»;
    - «con 2 respondidos sigue por el 3.º»;
    - «decidir con las teclas de `BarraDecision` (nivel 1) manda la decisión y pasa al siguiente, sin enseñar resultado»;
    - «la 5.ª lleva a `/diario/<fecha>`»;
    - «409 `fecha_pasada` enseña su aviso»;
    - «sin conexión, la barra se desactiva»;
    - «el invitado también juega (sin candado)».
  - **`ResultadoDiario.test.tsx`:**
    - las 5 casillas, en el orden de los setups;
    - en cada fila, la decisión, la R y «El 64 % entró» (16 de 25, redondeado), con «25 jugadores»;
    - la R total y «2 días · Máxima: 5»;
    - «Compartir» llama a `compartir`;
    - el invitado ve «Regístrate gratis para no perder tu racha»;
    - «Activar avisos» sale solo si se pueden recibir avisos y no están activos (`soporteAvisos` y `avisosActivos` de la tarea 7, sustituidos en la prueba). Hasta la tarea 7, el botón lleva a `/ajustes`;
    - si no está completado (404), redirige a `/diario`;
    - cada fila enlaza a `/diarios/<sesion>/<setup>`.
  - **`compartir.test.ts`:**
    - con `navigator.canShare` que acepta ficheros, se llama a `navigator.share({ text, files: [png] })`, con el texto de `textoTarjeta`;
    - sin `canShare`, se copia el texto con `navigator.clipboard.writeText` y devuelve `"copiado"`;
    - un `AbortError` de `share` → `"cancelado"`.
    - `dibujarTarjeta` se sustituye por uno falso: jsdom no tiene canvas.
- [ ] **Step 2:** `npx vitest run src/diario src/pantallas/Repaso.test.tsx` en `app/`. Expected: FAIL.
- [ ] **Step 3: Implementa.**
  - **`JugarDiario`** sigue el patrón de `JugarReto`: estados `cargando`, `lista` y `error`; solo con conexión; la cabecera «Reto #N · Setup i de 5».
  - **`ResultadoDiario`:** la barra del % es un `<div>` con `role="img"` y la etiqueta «El 64 % entró».
  - **`imagenTarjeta`:** `document.fonts.load` de la tipografía del título antes de dibujar. Fondo `--suelo`, título, número, casillas como cuadrados de color (no emoji), R total y el enlace. `canvas.toBlob("image/png")`.
  - **`compartir`** devuelve `"descargado"` si el usuario elige «Descargar imagen», con un enlace con `URL.createObjectURL`.
- [ ] **Step 4:** `npx vitest run` y `npx tsc --noEmit` en `app/`. Expected: todo PASS.
- [ ] **Step 5: Commit** — `feat(app): jugar el reto diario, resultados con los demás y compartir (texto e imagen)`.

---

### Task 7: La app: avisos en Ajustes, service worker, guía de iPhone, Perfil e historial

**Files:**
- Create:
  - `app/src/diario/avisos.ts` y `AvisosDiario.tsx`;
  - `app/src/diario/HistorialDiario.tsx`;
  - `app/public/sw-push.js`;
  - sus pruebas: `avisos.test.ts`, `AvisosDiario.test.tsx` y `HistorialDiario.test.tsx`.
- Modify:
  - `app/vite.config.ts` (`workbox.importScripts: ["sw-push.js"]`);
  - `app/src/pantallas/Ajustes.tsx` (la sección de avisos);
  - `app/src/pantallas/Perfil.tsx` (la fila «Retos diarios», con la racha);
  - `app/src/textos.ts`.
- Test: las de **Create**, más `app/src/pantallas/Perfil.test.tsx`.

**Interfaces:**
- Consumes: `claveAvisos`, `guardarSuscripcion`, `borrarSuscripcion` y `diarios` (tarea 5).
- Produces:

```ts
export type SoporteAvisos = "si" | "instalar_iphone" | "ios_viejo" | "no";
export function soporteAvisos(entorno?: { ua: string; standalone: boolean; push: boolean }): SoporteAvisos;
export async function activarAvisos(cliente: Cliente, o: { horaAviso: string; recordatorio: boolean }): Promise<"activados" | "denegado" | "no_soportado">;
export async function desactivarAvisos(cliente: Cliente): Promise<void>;
export async function avisosActivos(): Promise<boolean>;
```

- **Textos de `T.diario`:**
  - `avisosTitulo: "Avisos del reto diario"`, `horaAviso: "Hora del aviso"`;
  - `recordatorio: "Recordarme a las 20:00 si no he jugado y tengo racha"`;
  - `avisosDenegados: "Has bloqueado los avisos. Puedes activarlos en los ajustes del navegador."`;
  - `iosViejo: "Tu iPhone necesita iOS 16.4 o posterior para recibir avisos."`;
  - `guiaIphone: ["Toca Compartir en Safari.", "Elige «Añadir a pantalla de inicio».", "Abre la app desde el icono y activa los avisos aquí."]`.

- [ ] **Step 1: Escribe las pruebas que fallan.**
  - **`avisos.test.ts`:**
    - `soporteAvisos`: Safari de iPhone 17 no instalado → `instalar_iphone`; iOS 16.0 → `ios_viejo`; Chrome de escritorio con `PushManager` → `si`;
    - `activarAvisos`:
      - con el permiso concedido, llama a `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` con la clave del cliente y a `guardarSuscripcion`, con `zona` = la del dispositivo y la hora elegida;
      - con el permiso denegado, devuelve `"denegado"` y no suscribe;
    - `Notification.requestPermission` solo se llama dentro de `activarAvisos`, nunca al montar nada.
  - **`AvisosDiario.test.tsx`:**
    - el interruptor activa con la hora 09:00 por defecto;
    - cambiar la hora vuelve a guardar;
    - desactivar llama a `desactivarAvisos`;
    - con «denegado» enseña el texto y no vuelve a pedir;
    - en un iPhone sin instalar, la guía en lugar del interruptor;
    - al abrir Ajustes con los avisos activos y el permiso concedido, si la zona del dispositivo cambió o la suscripción ya no existe, se vuelve a suscribir y a guardar (spec §8 y §10).
  - **`HistorialDiario.test.tsx`:** la racha y la máxima arriba; filas con fecha, casillas y R; «Ver más» pagina de 20 en 20 y avisa si falla; vacío con su texto.
  - **`Perfil.test.tsx`:** la fila «Retos diarios» lleva a `/diarios`, también para el invitado.
- [ ] **Step 2:** `npx vitest run src/diario src/pantallas/Perfil.test.tsx src/pantallas/Ajustes.test.tsx` en `app/`. Expected: FAIL.
- [ ] **Step 3: Implementa.**
  - **`sw-push.js`:**
    - `push` → `showNotification(titulo, { body, icon: "/pwa-192x192.png", badge: "/pwa-64x64.png", data: { url } })`;
    - `notificationclick` → enfoca una ventana de la app y navega a `url`, o abre una nueva.
  - **`activarAvisos`:** `Notification.requestPermission()` → `navigator.serviceWorker.ready` → `subscribe` → `guardarSuscripcion(sub.toJSON() + zona + hora + recordatorio)`. La hora y el recordatorio elegidos se recuerdan en las preferencias locales, para el interruptor.
- [ ] **Step 4:** `npx vitest run`, `npx tsc --noEmit` y `npm run build:local` en `app/`. Comprueba que `dist-local/sw.js` contiene `importScripts("sw-push.js")` y que `dist-local/sw-push.js` existe. Expected: todo PASS.
- [ ] **Step 5: Commit** — `feat(app): avisos del reto diario (Ajustes, service worker y guía de iPhone), racha e historial en Perfil`.

---

### Task 8: El reto de verdad: reserva local, navegador, accesibilidad, capturas y resultado

**Files:**
- Create: `app/e2e/diario.spec.ts`, `app/e2e/capturas-hito-6.spec.ts`, `docs/guias/avisos-en-local.md`
- Modify:
  - `app/e2e/ayudas.ts` (`vigilarDiario`, `jugarDiario`);
  - `app/e2e/accesibilidad.spec.ts` (`/diario`, `/diario/:fecha`, `/diarios` y Ajustes con avisos);
  - la spec del hito 6 (§14 «Resultado»).
- Test: lo de **Create** y **Modify**.

- [ ] **Step 1:** `npm run reserva-diario:local -w @app/api` sobre la base local real. Apunta en la spec, por activo, los `libre` y `quemado`, y el total. Expected: 22 activos, 220 por activo y unos pocos quemados en cada uno.
- [ ] **Step 2: Escribe las pruebas del navegador** (proyectos `ordenador` y `movil`).
  - **`diario.spec.ts`:**
    - un registrado juega el reto de hoy con el teclado y ve el resultado: 5 casillas, «El … % entró» y «1 día»;
    - el invitado lo juega y ve «Regístrate gratis para no perder tu racha»;
    - el vigilante de fugas: antes de la 5.ª respuesta, ninguna respuesta de la API lleva `momento`, `cierre`, `"compra":{`, `"venta":{` ni `"resultado"`;
    - «Compartir» sin Web Share copia el texto con `Reto #`.
    - Para la imagen, `page.evaluate` sobre `dibujarTarjeta` comprueba un PNG de 1080 × 1080.
  - **`accesibilidad.spec.ts`:** axe en claro y oscuro de las 4 pantallas.
  - **`capturas-hito-6.spec.ts`:** Inicio con la tarjeta, jugar, resultado, historial y Ajustes con avisos; en ordenador y móvil, claro y oscuro (20 jpg, calidad 70), en `docs/capturas/hito-6/`.
- [ ] **Step 3:** `npx playwright test` en `app/`. Expected: todo PASS (además de las saltadas a propósito). Revisa las capturas.
- [ ] **Step 4: Escribe `docs/guias/avisos-en-local.md`**, para que el autor pruebe un aviso real en Chrome del PC:
  1. `npm run claves-push -w @app/api`;
  2. `npm run dev:local -w @app/api`;
  3. abrir `http://localhost:8787`, Ajustes → activar avisos;
  4. con la hora del aviso puesta un minuto antes, lanzar la tarea con `curl` a la ruta que da `wrangler dev --test-scheduled` (`/__scheduled` o `/cdn-cgi/handler/scheduled`, según la versión: compruébala al escribir la guía).
- [ ] **Step 5:** todas las suites: `npm test -- --testTimeout=30000` en la raíz, `npm run tipos --workspaces` y la fábrica (sin cambios: `uv run pytest -q` desde `fabrica/`). Escribe la §14 «Resultado» de la spec: pruebas, reserva real, capturas, desvíos (decisiones 1–12) y lo que queda para el 3b (claves VAPID de producción y el cron en remoto). Expected: todo PASS.
- [ ] **Step 6: Commit** — `test(app): reto diario en el navegador, accesibilidad y capturas; guía de avisos en local y resultado del hito 6`.
