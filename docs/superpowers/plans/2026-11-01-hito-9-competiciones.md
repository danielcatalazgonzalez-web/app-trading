# Hito 9: temporadas, torneo semanal, duelos y medallas · plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (el autor quiere las tareas en la sesión principal y un solo revisor al final). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** temporadas de rango de 2 meses con reinicio e insignias, un torneo semanal de 20 setups iguales para todos que cuenta para el rango, duelos por enlace (también con invitados), medallas, la pestaña Competir y cinco pendientes.

**Architecture:** las reglas puras (reinicio, cifra del azar, medallas, constantes) van en `nucleo/src/competir.ts`. En la API, cada pieza tiene su módulo (`temporadas.ts`, `semanal.ts`, `duelos.ts`) y se engancha en lo que ya existe: `puntuarPendientes` puntúa también el torneo, `POST /api/respuestas` reparte por tipo de sesión, la tarea programada suma pasos aislados e idempotentes, y una sola migración (0013) trae todo el esquema. En la app, una carpeta `app/src/competir/` con la pestaña, el juego sin resultados (`JugarOculto`, a partir de `JugarDiario`) y la tabla con el azar, que comparten torneo y duelos.

**Tech Stack:** TypeScript, Cloudflare Workers + D1 + R2 (API), React 19 + Vite + Tailwind (app), vitest (con `@cloudflare/vitest-pool-workers` en la API), Playwright.

**Spec:** `docs/superpowers/specs/2026-11-01-hito-9-competiciones-design.md`

## Global Constraints

- D1: ≤ 100 parámetros por consulta y ≤ 40 consultas por petición o por pasada de la tarea programada (`TOPE_CONSULTAS`, `contarConsultas` en `api/test/ayudas.ts`); cada sentencia de un lote cuenta como una.
- Constantes del hito, todas en `nucleo/src/competir.ts`: `SETUPS_SEMANAL = 20`, `SETUPS_DUELO = 10`, `HORAS_DUELO = 48`, `MAX_DUELOS_ABIERTOS = 10`, `PUESTOS_MEDALLA = 3`, `FRACCION_REINICIO = 0.5`, `MARGEN_TEMPORADA = 200` (puede bajar en la tarea 1). En la API, `POR_ACTIVO_SEMANAL = 60`.
- Periodos en UTC con `periodoDe` del núcleo: temporada `"2026-T6"` (T1 = ene-feb … T6 = nov-dic); semana, la fecha de su lunes (`"2026-11-02"`). Lo que puntúa cuenta en la temporada y el mes en que puntúa.
- Por dentro, el torneo semanal se llama `semanal` (tablas, tipo de sesión, rutas de la API). `torneo` sigue siendo el Competitivo.
- Solo juegan partida de Glicko y suman al % las respuestas de `examen` y `semanal` (`TIPOS_QUE_PUNTUAN`), la primera vez de cada setup y ya reveladas.
- Nada del resultado de un `semanal` ni de un `duelo` sale antes de su cierre, por ninguna ruta: respuestas, resultado de un setup, revisión, Progreso, perfil, Competir.
- En las clasificaciones solo salen los visibles: con apodo y sin ocultarse; en lo cerrado, también «Cuenta borrada» (como `visible()` de `rankings.ts`).
- Textos en `app/src/textos.ts`, en español y con mayúscula inicial. Antes de `%`, `R` y `$` va un NBSP: copiar los bytes de los textos vecinos. Pantallas nuevas con `pagina`, estados de cargando, vacío y error, y revisadas en el móvil a 393×852.
- Un commit por tarea, en español, con el prefijo de siempre (`feat(nucleo):`, `feat(api):`, `feat(app):`, `test(e2e):`, `docs:`) y la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Pruebas: `npm test -w @app/<paquete> -- --testTimeout=30000 [fichero]`; tipos: `npx tsc --noEmit -p <paquete>`. Las salidas largas, a un fichero del scratchpad y se lee la cola.

## Review Focus

1. Una respuesta al torneo llega después del domingo a las 23:59 UTC, pero antes de que pase la tarea programada → 409 `semanal_cerrado` por la hora, no por la columna `cerrado` → prueba en la tarea 6.
2. El torneo de la última semana de una temporada se puntúa ya en la siguiente → primero se guarda y reinicia la temporada vieja, y luego juegan las partidas → prueba en la tarea 7.
3. Alguien se oculta o se queda sin apodo a mitad de semana → al cerrar no tiene puesto ni medalla, pero su puntuación sí se mueve → prueba en la tarea 7.
4. Dos personas aceptan el mismo duelo a la vez, o el retador abre su propio enlace → hay un solo rival, y el retador recibe 409 `propio` → prueba en la tarea 9.
5. Un invitado que ya gastó sus 20 setups de prueba llega por el enlace de un duelo → juega los 10, y Entrenar le sigue dando 403 `limite_invitado` → prueba en la tarea 9.

---

## Parte 1 · Temporadas

### Task 1: el núcleo de las competiciones

**Files:**
- Create: `nucleo/src/competir.ts`
- Modify: `nucleo/src/index.ts` (exporta `./competir`), `nucleo/src/simulacion.ts` (`Poblacion.reinicioEn`)
- Test: `nucleo/test/competir.test.ts`, `nucleo/test/simulacion.test.ts`

**Interfaces:**
- Produces: las constantes de «Global Constraints»; `TIPOS_QUE_PUNTUAN = ["examen", "semanal"] as const`;
  - `reiniciar(g: Glicko): Glicko` = `{ puntuacion: PUNTUACION_INICIAL + (g.puntuacion − PUNTUACION_INICIAL) × FRACCION_REINICIO, margen: Math.max(g.margen, MARGEN_TEMPORADA), volatilidad: g.volatilidad }`;
  - `rDe(decision: string, rCompra: number, rVenta: number): number`: compra da la R de la compra, venta la de la venta, y lo demás (incluido `sin_respuesta`) 0;
  - `cifraAzar(rs: readonly { rCompra: number; rVenta: number }[]): number`: Σ (rCompra + rVenta) ÷ 3, redondeada a 2 decimales;
  - `insigniaDe(maxima: number): { rango: Rango; division: Division }`: `rangoDe(Math.round(maxima))` sin `siguiente`;
  - `type PuestoMedalla = 1 | 2 | 3` y `medallasDe(cifras: readonly number[], azar: number): PuestoMedalla[]`: con las cifras en el orden de la clasificación, los puestos de los 3 primeros cuya cifra es mayor que la del azar;
  - `Poblacion.reinicioEn?: number`: tras esa partida, `simular` aplica `reiniciar` a cada jugador.

- [ ] **Step 1:** pruebas en `competir.test.ts`:
  - `reiniciar({ puntuacion: 2200, margen: 60, volatilidad: 0.06 })` da `{ puntuacion: 1850, margen: 200, volatilidad: 0.06 }`; 1300 da 1400; un margen de 300 se queda en 300.
  - `rDe` con (1,5; −1): «compra» 1,5, «venta» −1, «no_operar» 0 y «sin_respuesta» 0.
  - `cifraAzar([{ rCompra: 1.5, rVenta: -1 }, { rCompra: -1, rVenta: -1 }])` da −0,5, y `cifraAzar([])`, 0.
  - `insigniaDe(1850)` da `{ rango: "avanzado", division: 1 }`, e `insigniaDe(2200)`, `{ rango: "maestro", division: 3 }`.
  - `medallasDe`: `([9.8, 8.1, 7, 6], 0.6)` da `[1, 2, 3]`; `([9.8, 0.5, 0.2], 0.6)` da `[1]`; `([0.6], 0.6)` y `([], 0)` dan `[]`.

  Y en `simulacion.test.ts`, dentro de `describe("simular")`, «con un reinicio a las 300 partidas, el azar del nivel 2 sigue en Intermedio o por debajo al menos el 95 % de las veces 100 partidas después». Usa `simular(setups, { ...poblacion, decisiones: 400, puntosDeControl: [100, 300, 400], reinicioEn: 300 }, 20261101)`, comprueba `hastaIntermedio(…porTipo["azar n2"][400]) >= 0.95` y saca los `cortes` del informe de siempre.
- [ ] **Step 2:** `npm test -w @app/nucleo` → fallan.
- [ ] **Step 3:** implementar. En `simular`, el reinicio va después de apuntar el punto de control de la partida `reinicioEn`.
- [ ] **Step 4:** `npm test -w @app/nucleo` y `npx tsc --noEmit -p nucleo` → pasan. Si la prueba de la simulación falla con `MARGEN_TEMPORADA = 200`, bajarlo de 25 en 25 hasta que pase y decir en el commit qué valor quedó (spec §5.2).
- [ ] **Step 5:** commit `feat(nucleo): temporadas, azar y medallas de las competiciones`.

### Task 2: la migración 0013

**Files:**
- Create: `api/migraciones/0013_competiciones.sql`
- Modify: `api/test/ayudas.ts`: `TABLAS_RANGOS` suma `temporadas_rango`, `cierres`, `semanales`, `semanal_setups`, `semanal_participantes`, `duelos` y `medallas` (las tres últimas antes de vaciar `usuarios`, si alguna prueba lo hace). Además, `jugador(o)` pasa aquí desde `rankings.test.ts` (usuario registrado con apodo, u oculto) y se exporta.
- Test: `api/test/migracion.test.ts` (prueba nueva; en la prueba de la 0005, las columnas de `reserva_diario` pasan a acabar en `"uso"`)

**Interfaces:**
- Produces este esquema (comentarios en español, como en las migraciones anteriores):
  - **`PRAGMA defer_foreign_keys = true`.** Se reconstruyen `sesiones` con `tipo IN ('entrenamiento', 'examen', 'fondeo', 'diario', 'semanal', 'duelo')`, y con ella las tres tablas que la apuntan: `sesion_setups`, `retos_fondeo` (el esquema de la 0007, con `modo` y `fin_temporada`) y `diarios_jugados` (con `fusionado`). Se copian sus filas como en la 0005: crear las `_nueva`, copiar, borrar las hijas antes que `sesiones` y renombrar. Después se recrean los índices `sesiones_usuario_fecha`, `sesiones_usuario_tipo_estado`, `sesiones_posicion`, `sesiones_examen_abierto`, `retos_fondeo_abierto (usuario, modo) WHERE motivo IS NULL` y `diarios_jugados_sesion`.
  - **`puntuaciones`:** columnas nuevas `temporada TEXT` y `maxima REAL`. Se rellenan las filas que ya hay con `temporada = strftime('%Y', ultima) || '-T' || ((CAST(strftime('%m', ultima) AS INTEGER) + 1) / 2)` y `maxima = CASE WHEN partidas >= 20 THEN puntuacion END`. Índice `puntuaciones_temporada (temporada, puntuacion DESC, alcanzado)`.
  - **`temporadas_rango`:** `id INTEGER PRIMARY KEY`, `usuario TEXT` (sin clave ajena), `temporada TEXT NOT NULL`, `puntuacion REAL NOT NULL` (la final), `maxima REAL`, `partidas INTEGER NOT NULL`, `ultima TEXT NOT NULL` y `alcanzado TEXT NOT NULL`. Índices: único `temporadas_rango_usuario (usuario, temporada)` y `temporadas_rango_ranking (temporada, puntuacion DESC, alcanzado)`.
  - **`cierres`:** `clave TEXT PRIMARY KEY` y `hecho TEXT NOT NULL`, `WITHOUT ROWID`. Marca los cierres ya hechos: `rango:2026-T6` y `competitivo:2026-T5`.
  - **`reserva_diario`:** columna nueva `uso TEXT NOT NULL DEFAULT 'diario' CHECK (uso IN ('diario', 'semanal'))` e índice `reserva_diario_uso (uso, activo, estado, momento)`.
  - **`semanales`:** `semana TEXT PRIMARY KEY`, `intento TEXT NOT NULL`, `creado TEXT NOT NULL`, `azar REAL` y `cerrado TEXT`, `WITHOUT ROWID`.
  - **`semanal_setups`:** `semana TEXT NOT NULL`, `orden INTEGER NOT NULL`, `setup TEXT NOT NULL`, `r_compra REAL`, `r_venta REAL` y tres contadores `INTEGER NOT NULL DEFAULT 0` (`compras`, `ventas`, `no_operar`). Clave `(semana, orden)`, `WITHOUT ROWID`.
  - **`semanal_participantes`:** `id INTEGER PRIMARY KEY`, `semana TEXT NOT NULL`, `usuario TEXT`, `sesion TEXT`, `r_total REAL NOT NULL DEFAULT 0`, `contestados INTEGER NOT NULL DEFAULT 0`, `ultima TEXT`, `puesto INTEGER`, `puntuado INTEGER NOT NULL DEFAULT 0` y `avisado INTEGER NOT NULL DEFAULT 0`. Índices: único `semanal_participantes_usuario (semana, usuario)`, `semanal_participantes_puesto (semana, puesto)` y `semanal_participantes_pendientes (semana) WHERE puntuado = 0`.
  - **`duelos`:** `codigo TEXT PRIMARY KEY` y las columnas `retador TEXT`, `rival TEXT`, `para TEXT`, `sesion_retador TEXT`, `sesion_rival TEXT`, `setups TEXT NOT NULL` (JSON con los 10 ids en orden), `anulados TEXT NOT NULL DEFAULT '[]'`, `creado TEXT NOT NULL`, `caduca TEXT NOT NULL`, `estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'cerrado', 'sin_rival', 'vacio'))`, `r_retador REAL`, `r_rival REAL`, `azar REAL`, `cerrado TEXT` y `avisado INTEGER NOT NULL DEFAULT 0`; `WITHOUT ROWID`. Índices `duelos_retador (retador, estado)`, `duelos_rival (rival, estado)`, `duelos_para (para, estado)` y `duelos_caduca (estado, caduca)`.
  - **`medallas`:** `id INTEGER PRIMARY KEY`, `usuario TEXT NOT NULL REFERENCES usuarios(id)`, `tipo TEXT NOT NULL CHECK (tipo IN ('semanal', 'competitivo'))`, `periodo TEXT NOT NULL`, `puesto INTEGER NOT NULL CHECK (puesto IN (1, 2, 3))`, `cifra REAL NOT NULL`, `participantes INTEGER NOT NULL` y `creada TEXT NOT NULL`. Índices: único `medallas_puesto (tipo, periodo, puesto)` y `medallas_usuario (usuario)`.

- [ ] **Step 1:** prueba «la 0013 conserva sesiones, sus setups, los retos de fondeo y lo jugado del reto diario, y admite los tipos semanal y duelo», con el patrón de la prueba de la 0005. Se borran las tablas y se aplica lo anterior a `"0013"`. Después se siembran un usuario, un setup, un examen con su `sesion_setups` y una respuesta, un reto de fondeo en modo `torneo`, un diario con `diarios_jugados.fusionado = 1` y una puntuación (`partidas` 25, `puntuacion` 1700, `ultima` `"2026-10-15T10:00:00Z"`), y se aplica todo. Comprueba:
  - que las cuentas de esas tablas siguen iguales;
  - que la puntuación queda con `temporada` `"2026-T5"` y `maxima` 1700;
  - que se pueden insertar sesiones `semanal` y `duelo`, y que una de otro tipo falla;
  - que el índice único de `retos_fondeo` sigue siendo por usuario y modo;
  - las columnas de cada tabla nueva y los índices de arriba.
- [ ] **Step 2:** `npm test -w @app/api -- --testTimeout=30000 test/migracion.test.ts` → falla.
- [ ] **Step 3:** escribir la migración.
- [ ] **Step 4:** pasa toda `npm test -w @app/api -- --testTimeout=30000`, y `CI=1 npm run bd:local -w @app/api` aplica la 0013 a la base local sin errores.
- [ ] **Step 5:** commit `feat(api): migración 0013 de las competiciones`.

### Task 3: temporadas de rango en la API

**Files:**
- Create: `api/src/temporadas.ts`
- Modify: `api/src/puntuacion.ts`, `api/src/rankings.ts`, `api/src/avisos.ts` (paso nuevo), `api/src/cuenta.ts`; los scripts `api/scripts/sembrar-rankings.ts` y `api/scripts/puntuar-todo.ts` escriben `temporada` (y `maxima` si hay calibración)
- Test: `api/test/temporadas.test.ts` (nuevo). Se adaptan `api/test/rankings.test.ts`, `perfiles.test.ts`, `cuenta.test.ts` y `puntuacion.test.ts`: sus ayudas que insertan en `puntuaciones` ponen la `temporada` actual, y lo que esperaba `periodo: null` o el 400 del «anterior» en Puntuación espera ahora la temporada.

**Interfaces:**
- Consumes: `reiniciar`, `insigniaDe`, `FRACCION_REINICIO`, `MARGEN_TEMPORADA` (tarea 1); el esquema (tarea 2).
- Produces:
  - `sentenciasCerrarTemporada(db: D1Database, temporada: string, inicio: string, usuario?: string): D1PreparedStatement[]`, dos sentencias:
    1. guardar: `INSERT OR IGNORE INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado) SELECT … FROM puntuaciones WHERE temporada < ? AND maxima IS NOT NULL [AND usuario = ?]`. Así solo se guarda quien jugó en ella con la calibración ya hecha;
    2. reiniciar: `UPDATE puntuaciones SET puntuacion = 1500 + (puntuacion − 1500) * 0.5, margen = MAX(margen, 200), maxima = NULL, temporada = ?, alcanzado = ?inicio WHERE temporada < ? [AND usuario = ?]`. Los números salen de las constantes del núcleo, escritos en el SQL.
  - `cerrarTemporadaRango(db: D1Database, ahora: number): Promise<boolean>`: paso de la tarea programada. Si `cierres` ya tiene `rango:<temporada actual>`, devuelve false; si no, hace en un lote las dos sentencias (para todos) y la marca, y devuelve true.
  - `interface Insignia { temporada: string; rango: Rango; division: Division; leyenda: boolean }` e `insigniasDe(db, usuarioId): Promise<Insignia[]>`, de la más reciente a la más antigua. `leyenda` vale true si esa fila es de los 10 primeros visibles de su temporada en `temporadas_rango`, es al menos Experto y el usuario es visible. Una sola consulta, con una subconsulta que cuenta cuántos van delante.
  - `puntuacion.ts`:
    - `FilaPuntuacion` suma `temporada: string | null` y `maxima: number | null`;
    - `leer` marca `temporadaVieja` si la fila es de una temporada anterior, y en ese caso juega desde `reiniciar(glicko)`;
    - `Ficha` suma `maxima: number | null`, y `jugarPendiente` la sube tras cada partida con `partidas >= CALIBRACION`;
    - `escribir` antepone `sentenciasCerrarTemporada(db, actual, inicioActual, usuarioId)` si la temporada es vieja, y guarda `temporada` y `maxima` en el upsert.
  - `rankings.ts`:
    - `Definicion.desde` pasa a `(cerrado: boolean) => string`;
    - Puntuación: `periodo: "temporada"`, `columnaPeriodo: "x.temporada"`, `desde` = `temporadas_rango x LEFT JOIN usuarios u …` si está cerrado y `puntuaciones x JOIN usuarios u …` si no, y requisito `x.partidas >= 20` (cerrado) o `x.partidas >= 20 AND x.ultima >= ?hace` (actual);
    - `esLeyenda` usa `periodoActual("puntuacion")`.
  - `GET /api/yo/rango` suma `temporada: { clave: string; cierra: string }`, `mejor: { rango: Rango; division: Division } | null` (`insigniaDe(maxima)`) e `insignias: Insignia[]`; su gráfica empieza en el inicio de la temporada.
  - `cuenta.ts`: `UPDATE temporadas_rango SET usuario = NULL WHERE usuario IN (…)`.

- [ ] **Step 1:** pruebas en `temporadas.test.ts`:
  - «al cambiar de temporada, la tarea guarda la puntuación final y la máxima y reinicia a mitad de camino». Se siembra una fila de `"2026-T5"` (2200, máxima 2250, margen 60) y se llama a `cerrarTemporadaRango(env.DB, Date.parse("2026-11-01T00:15:00Z"))`. La fila de `temporadas_rango` es `(2200, 2250)`; la puntuación queda en 1850, con margen 200, `temporada` `"2026-T6"` y `maxima` null; la segunda llamada no cambia nada.
  - «quien no terminó la calibración o no jugó en la temporada no guarda insignia, pero también se reinicia».
  - «si la tarea no ha pasado, puntuar en la temporada nueva guarda y reinicia antes de jugar». Una fila T5 con un examen cerrado pendiente; `puntuarPendientes(env.DB, { id, anonimo: false }, Date.parse("2026-11-01T00:05:00Z"))` deja la fila de T5 guardada y la puntuación a menos de 60 puntos de 1850, no de 2200.
  - «el ranking de Puntuación es de la temporada: la actual en vivo y la anterior tal como acabó, con su Leyenda». `GET /api/rankings/puntuacion?periodo=anterior` lee `temporadas_rango`; una fila de una temporada vieja no sale en la actual.
  - «`GET /api/yo/rango` trae la temporada, el mejor rango y las insignias, Leyenda incluida».
  - «borrar la cuenta deja sus temporadas como «Cuenta borrada»».
- [ ] **Step 2:** `npm test -w @app/api -- --testTimeout=30000 test/temporadas.test.ts` → fallan.
- [ ] **Step 3:** implementar. El paso nuevo en `tareaProgramada` va antes de «cerrar la temporada del torneo»: `await paso("cerrar la temporada de rango", () => cerrarTemporadaRango(env.DB, ahora), false)`.
- [ ] **Step 4:** pasan toda la API y `npx tsc --noEmit -p api`.
- [ ] **Step 5:** commit `feat(api): temporadas de rango con reinicio e insignias`.

### Task 4: temporadas en la app

**Files:**
- Create: `app/src/rangos/Insignias.tsx`, `app/src/rangos/avisoTemporada.ts`
- Modify: `app/src/api/tipos.ts` (`RangoYo` con `temporada`, `mejor` e `insignias`; tipo `Insignia`), `app/src/rangos/TuRango.tsx`, `app/src/rangos/TarjetaRango.tsx`, `app/src/rangos/Rankings.tsx`, `app/src/textos.ts`
- Test: `app/src/rangos/rangos.test.tsx`

**Interfaces:**
- Consumes: `GET /api/yo/rango` y el ranking de Puntuación por temporada (tarea 3).
- Produces:
  - `<Insignias insignias={Insignia[]} />`: una lista «Temporada sept-oct 2026 · Experto II», o «Leyenda», con `nombreTemporada`. La tarea 11 la reutiliza;
  - `avisarNuevaTemporada(r: RangoYo, avisar, almacen = localStorage): void`. La clave `temporada-vista` guarda la última temporada vista. Si no existe, solo la guarda, sin aviso. Si es distinta de `r.temporada.clave` y el usuario no está calibrando, avisa en neutro con «Nueva temporada: empiezas en {rango}» y, si la primera insignia es de la temporada anterior, «· Tu insignia de {temporada}: {rango}». Envuelto en try/catch.

- [ ] **Step 1:** pruebas en `rangos.test.tsx`:
  - «Tu rango enseña la temporada, cuánto le queda, el mejor rango y las insignias de las anteriores»: «Temporada nov-dic 2026 · acaba en 23 días», «Mejor de la temporada: Avanzado II» y la lista de insignias.
  - «Rankings › Puntuación tiene la temporada actual y la anterior», con el selector que ya usan las otras pestañas.
  - «el aviso de nueva temporada sale una sola vez, con el rango de partida y la insignia ganada; la primera vez que se abre no sale» (con un almacén falso).
- [ ] **Step 2:** `npm test -w @app/app -- --testTimeout=30000 src/rangos` → fallan.
- [ ] **Step 3:** implementar. En `Rankings.tsx`, `PERIODO` suma `puntuacion: "temporada"`, y ya no se fuerza `"actual"` en Puntuación. `TarjetaRango` llama a `avisarNuevaTemporada` cuando le llega el rango.
- [ ] **Step 4:** pasan toda la app y `npx tsc --noEmit -p app`.
- [ ] **Step 5:** commit `feat(app): temporadas en «Tu rango» y en Rankings`.

---

## Parte 2 · Torneo semanal

### Task 5: la reserva del torneo

**Files:**
- Modify: `api/src/reserva-diario.ts`, `api/src/diario.ts` (`crearReto` solo saca de `uso = 'diario'`), `api/scripts/reserva-diario.ts` (muestra también lo del torneo)
- Test: `api/test/reserva-diario.test.ts`

**Interfaces:**
- Produces:
  - `POR_ACTIVO_SEMANAL = 60`;
  - `sentenciasReservaSemanal(porActivo = POR_ACTIVO_SEMANAL): string[]`: los `porActivo` setups libres más recientes de cada activo que aún no tenga ninguno de uso `semanal` pasan a uso `semanal` (`ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento DESC, setup DESC)`);
  - `marcarReservaDiario` las aplica después de las del reto, y `EstadoReservaActivo` suma `semanal: number`.

- [ ] **Step 1:** pruebas:
  - «el torneo se queda con los 60 libres más recientes de cada activo, todos posteriores a los del reto diario» (con `sembrarReserva(2, 100)` y después marcar);
  - «es idempotente»;
  - «el reto diario ya no saca setups del torneo» (`prepararHasta` y ningún `retos_diarios_setups` de uso `semanal`);
  - «el «después» del último del reto diario se recorta en el primero del torneo de su activo».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan las pruebas y los tipos de la API; en local, `npm run reserva-diario:local -w @app/api` enseña unos 60 por activo para el torneo y al menos un año de reto diario: más de 1.825 libres, contando los quemados de los 100 primeros días. Apuntar las cifras en el commit.
- [ ] **Step 5:** commit `feat(api): reserva del torneo semanal`.

### Task 6: torneo semanal (preparar, empezar y contestar)

**Files:**
- Create: `api/src/semanal.ts`
- Modify:
  - `api/src/app.ts`: `GET /semanal`, `POST /semanal`;
  - `api/src/respuestas.ts`: reparte el tipo `semanal`;
  - `api/src/setups.ts`: el tipo de `DatosSetupSesion` suma `"semanal" | "duelo"`;
  - `api/src/puntuacion.ts`: `TipoSesion` suma `"semanal" | "duelo"`;
  - `api/src/examenes.ts`: `verResultado`;
  - `api/src/diario.ts`: `despuesDeReserva`;
  - `api/src/http.ts`: los códigos `semanal_cerrado`, `sin_semanal`, `sin_apodo` y `oculto`;
  - `api/test/ayudas.ts`: `sembrarSemanal`.
- Test: `api/test/semanal.test.ts`

**Interfaces:**
- Consumes: `SETUPS_SEMANAL`, `crearAleatorio`, `periodoDe` (núcleo) y la reserva (tarea 5).
- Produces:
  - `prepararSemanal(db: D1Database, semana: string): Promise<boolean>`:
    - candidatos: el libre más antiguo de uso `semanal` de cada activo;
    - con menos de 20, devuelve false;
    - si no, elige 20 al azar con `crearAleatorio(Date.parse(semana) / 86_400_000)` y les da ese orden;
    - un lote con la guarda `intento`, como `crearReto` del reto diario: `semanales`, `semanal_setups` y los 20 a `estado = 'usado'`;
    - devuelve true si el torneo existe al acabar.
  - `GET /api/semanal` (`verSemanal`), solo registrados, devuelve `EstadoSemanal`:

    ```ts
    interface EstadoSemanal {
      semana: string; cierra: string;
      participantes: number; terminados: number;   // con alguna respuesta / con las 20
      tuyo: { sesion: string; contestados: number } | null;
      anterior: { semana: string; puesto: number | null; total: number } | null;   // la semana anterior, si jugaste y ya cerró
      bloqueo: null | "sin_apodo" | "oculto";
    }
    ```

    Sin torneo, 503 `sin_semanal`.
  - `POST /api/semanal` (`empezarSemanal`):
    - exige registrado con apodo (403 `sin_apodo`) y sin ocultarse (403 `oculto`);
    - con la semana ya acabada, 409 `semanal_cerrado`;
    - es idempotente. En un lote con guarda: `INSERT OR IGNORE` del participante con el id de sesión nuevo, y la sesión `semanal` (nivel 2, tamaño 20, filtros `{"semana": …}`) con sus `sesion_setups` en el orden del torneo, solo si ganó esa inserción;
    - devuelve `{ sesion, setups, respondidos }`: 201 al crearla y 200 si ya existía.
  - `responderSemanal(env, usuario, datos: DatosSetupSesion, setup, decision): Promise<Response>`:
    - decisión del nivel 2;
    - con la hora ya pasado el fin de su semana o con `cerrado`, 409 `semanal_cerrado`;
    - `comprobarLimites`, y guarda la respuesta con las R del «después»; repetida, 409 `respondido` sin nada del resultado;
    - si la guardó, un lote con el participante (`contestados + 1`, `r_total + rDe(…)`, `ultima`) y el setup (sus R y el contador de esa decisión);
    - devuelve `{ ok: true }` 201 y no llama a `puntuarPendientes`.
  - `despuesDeReserva(env, setup): Promise<SetupDespues>`: el «después» entero, con las velas recortadas en el siguiente setup del mismo activo de `reserva_diario` (sea del reto o del torneo). `despuesDeDiario` pasa a usarla.
  - `verResultado` no da nada de un `semanal` ni de un `duelo` con la sesión sin terminar (404). Con la sesión terminada da `despuesDeReserva` para `semanal` y el «después» de siempre para `duelo`.
  - `sembrarSemanal({ activos = 22, porActivo = 3, base } = {}): Promise<FilaSetup[]>`: `sembrarReserva` con `sentenciasReservaSemanal`.

- [ ] **Step 1:** pruebas en `semanal.test.ts`:
  - «el torneo de la semana es el mismo para todos: 20 setups de activos distintos, de la reserva del torneo y en el mismo orden»;
  - «sin apodo u oculto no se puede jugar (403 `sin_apodo` y `oculto`), ni como invitado (403 `solo_registrados`)»;
  - «empezar dos veces devuelve la misma sesión, también si llegan a la vez»;
  - «contestar no enseña nada»: la respuesta es `{ ok: true }`, el resultado del setup da 404, Progreso no la incluye y `GET /api/semanal` solo enseña los contadores;
  - «el mismo setup dos veces no cuenta dos veces» (409 y `contestados` = 1);
  - «pasado el domingo a las 23:59 UTC no se puede contestar, aunque la tarea aún no haya cerrado la semana» (Review Focus 1: torneo, participante y sesión sembrados por SQL en una semana pasada sin `cerrado`; 409 `semanal_cerrado`);
  - «con menos de 20 activos en la reserva del torneo no hay torneo: 503 `sin_semanal`»;
  - «empezar y contestar se quedan por debajo de `TOPE_CONSULTAS`».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan toda la API y los tipos.
- [ ] **Step 5:** commit `feat(api): torneo semanal, empezar y contestar sin ver resultados`.

### Task 7: cierre del torneo, clasificación, medallas y puntuación

**Files:**
- Modify:
  - `api/src/semanal.ts`;
  - `api/src/puntuacion.ts`: `jugarPendiente` usa `TIPOS_QUE_PUNTUAN`;
  - `api/src/app.ts`: `GET /semanal/:semana`;
  - `api/src/avisos.ts`: tres pasos;
  - `api/src/cuenta.ts`: participantes y medallas al borrar la cuenta.
- Test: `api/test/semanal-cierre.test.ts`

**Interfaces:**
- Consumes: `cifraAzar`, `medallasDe` y `TIPOS_QUE_PUNTUAN` (tarea 1); `sentenciasCerrarTemporada` y la temporada vieja dentro de `puntuarPendientes` (tarea 3).
- Produces:
  - `semanasPorCerrar(db, ahora): Promise<string[]>`: `semana` de `semanales` sin `cerrado` y menor que la semana actual.
  - `cerrarSemanal(env: Env, semana: string, ahora: number): Promise<boolean>`. Si ya está cerrado o aún no ha acabado, no hace nada. Si no:
    1. lee de R2 las R de los setups que aún no las tienen;
    2. calcula `azar = cifraAzar(…)`;
    3. lo hace todo en un lote:
       - termina las sesiones de los participantes (`terminada` = el fin de la semana);
       - mete una `sin_respuesta` (R 0, `creada` = el fin) por cada setup que le falte a quien tenga `contestados > 0`, como en `cerrarExamen`;
       - da los puestos con `ROW_NUMBER() OVER (ORDER BY r_total DESC, ultima ASC)` entre los visibles con `contestados > 0` (`UPDATE … FROM`);
       - mete las medallas: `INSERT OR IGNORE`, puestos 1 a 3 con `r_total > azar`, `participantes` = los clasificados;
       - marca `puntuado = 1` a quien tenga `contestados = 0`;
       - sube `progreso_version` a los que jugaron;
       - y, lo último, `semanales.azar` y `cerrado`.
  - `puntuarSemanal(db, ahora, lote = LOTE_PUNTUAR_SEMANAL /* 2 */): Promise<number>`: participantes de torneos cerrados con `puntuado = 0` y usuario. Para cada uno, `puntuarPendientes(db, { id, anonimo: false }, ahora)` y `puntuado = 1` si ya no queda nada pendiente en su sesión.
  - `GET /api/semanal/:semana` (`verClasificacion`): solo registrados. Una semana mal escrita da 400 y una sin cerrar, 404. Antes de leer tus puntos llama a `puntuarPendientes`. Devuelve:

    ```ts
    interface ClasificacionSemanal {
      semana: string; azar: number; total: number;
      filas: { puesto: number; apodo: string | null; cifra: number; medalla: PuestoMedalla | null }[];   // los 100 primeros visibles
      tu: { sesion: string; puesto: number | null; cifra: number; contestados: number; buenas: number; puntos: number | null;
            medalla: PuestoMedalla | null } | null;
      setups: { setup: string; orden: number; compras: number; ventas: number; noOperar: number }[];
    }
    ```

    `buenas` se cuenta con `decisionesDeSesion` y `aciertoDe`; `puntos` es la suma de los `puntos` de tu sesión, o null si aún no ha puntuado. La lista va en la caché del Worker 5 minutos, como los rankings.
  - Pasos de `tareaProgramada`, en este orden:
    - «preparar el torneo semanal»: `prepararSemanal` de la semana actual, si no existe;
    - «cerrar el torneo semanal»: `cerrarSemanal` de cada semana por cerrar;
    - «puntuar el torneo semanal»: `puntuarSemanal`.
  - `cuenta.ts`:
    - en las semanas ya cerradas, `UPDATE semanal_participantes SET usuario = NULL, sesion = NULL`;
    - en la actual, `DELETE` de los participantes;
    - `DELETE FROM medallas` del usuario, antes de borrarlo.

- [ ] **Step 1:** pruebas en `semanal-cierre.test.ts`. El cierre se llama con un `ahora` posterior al fin de la semana.
  - «al cerrar, cada setup sin contestar cuenta como fallado y las sesiones terminan»;
  - «la clasificación ordena por R y, si empatan, va delante quien terminó antes; el azar va aparte, con su cifra»;
  - «medallas solo para los 3 primeros que superan al azar» (si el 2.º no lo supera, solo hay oro);
  - «quien se oculta antes del cierre no tiene puesto ni medalla, pero su puntuación sí se mueve» (Review Focus 3);
  - «el cierre es idempotente»;
  - «tras el cierre, el torneo puntúa como el examen, sin puntuar dos veces»: por la tarea en tandas o por la primera petición del usuario; las `sin_respuesta` son partidas perdidas;
  - «el resultado de cada setup y Progreso se abren al cerrar, y el «después» de un setup del torneo se recorta en el siguiente de su activo»;
  - «una temporada nueva por medio: el torneo cerrado puntúa en la nueva, después de guardar y reiniciar la vieja» (Review Focus 2);
  - «`GET /api/semanal/:semana` da los 100 primeros, tu fila con aciertos y puntos, y lo que hizo la gente; sin cerrar, 404»;
  - «borrar la cuenta deja «Cuenta borrada» en los torneos cerrados y se lleva sus medallas»;
  - «`verClasificacion` y `cerrarSemanal` se quedan por debajo de `TOPE_CONSULTAS`».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan toda la API y los tipos.
- [ ] **Step 5:** commit `feat(api): cierre del torneo semanal con clasificación, azar, medallas y puntos de rango`.

### Task 8: Competir y el torneo semanal en la app

**Files:**
- Create en `app/src/competir/`: `Competir.tsx`, `TarjetaSemanal.tsx`, `JugarOculto.tsx`, `JugarSemanal.tsx`, `ResultadoSemanal.tsx`, `TablaConAzar.tsx` y `competir.test.tsx`
- Modify:
  - `app/src/App.tsx`: las rutas `/competir`, `/competir/semanal`, `/competir/semanal/:semana` y `/competir/semanal/:semana/:setup`;
  - `app/src/componentes/BarraNavegacion.tsx`;
  - `app/src/navegacion.ts`;
  - `app/src/pantallas/Marco.tsx`: sin barra en `/competir/semanal`;
  - `app/src/pantallas/Inicio.tsx`;
  - `app/src/pantallas/Repaso.tsx`: `de="semanal"`;
  - `app/src/api/cliente.ts` y `app/src/api/tipos.ts`;
  - `app/src/textos.ts`: `T.competir` y `T.semanal`.

**Interfaces:**
- Consumes: `GET` y `POST /api/semanal` y `GET /api/semanal/:semana` (tareas 6 y 7).
- Produces:
  - En el cliente: `semanal(): Promise<EstadoSemanal>`, `empezarSemanal(): Promise<{ sesion: string; setups: string[]; respondidos: string[] }>` y `clasificacionSemanal(semana: string): Promise<ClasificacionSemanal>`.
  - `<JugarOculto titulo cabecera={(i, n) => string} cargar={() => Promise<{ sesion; setups; respondidos }>} alAcabar={() => void} salir={string} />`. Se hace a partir de `JugarDiario`, pero con nivel 2: `BarraDecision nivel={2}`, `cliente.responder` y, después, el `antes` del siguiente. Sigue por el primero sin contestar y no enseña ningún resultado. La tarea 10 lo reutiliza.
  - `<TablaConAzar filas={{ puesto: number | null; apodo: string | null; cifra: number; medalla?: PuestoMedalla | null; tu?: boolean }[]} azar={number} />`. Pone la fila del azar en su sitio por cifra, sin número, con el icono de dado y el texto «El azar»; las medallas van con icono y nombre accesible. La tarea 10 la reutiliza.
  - En `/competir`, la página «Competir» con tarjetas:
    - `TarjetaSemanal`: cierre en tu hora, «37 juegan · 12 han terminado», tu progreso y «Empezar» o «Seguir»; con la semana anterior jugada, «Semana pasada: 4.º de 37» enlazado al resultado;
    - `TarjetaRango` y `TarjetaCompetitivo`, las de siempre;
    - los huecos de las tareas 10 y 11.

    Sin apodo, un aviso con el enlace a elegirlo. Oculto, el torneo explica que hay que dejar de ocultarse en Ajustes. El invitado ve `Candado` con `T.candados.competir`. No hay un resumen aparte para Competir: cada tarjeta pide lo suyo, como en Inicio (el spec deja la forma de las peticiones al plan).
  - `ResultadoSemanal` enlaza a la semana anterior, si jugaste en ella, para ver los torneos de antes.
  - La barra pasa a ser Inicio · Entrenar · Competir (icono `Swords`) · Rankings · Perfil. Cada elemento va con `flex-1` y menos relleno en el móvil, para que quepan los 5 en 393 px.
  - `destinoVolver`:
    - `/competir` es raíz y no lleva flecha;
    - `/competir/semanal` y `/competir/semanal/:semana` vuelven a `/competir`;
    - `/competir/semanal/:semana/:setup` vuelve a `/competir/semanal/:semana`.
  - Inicio: `TarjetaSemanal` va detrás de `TarjetaDiario`, solo para registrados. Se quitan la sección «Próximamente», `PROXIMAMENTE` y `T.inicio.novedades.competiciones`.

- [ ] **Step 1:** pruebas en `competir.test.tsx`, con `renderizar` y el cliente falso:
  - «la barra tiene Inicio, Entrenar, Competir, Rankings y Perfil»;
  - «Competir enseña el torneo con su cierre, cuántos juegan y tu progreso, y «Empezar» o «Seguir»»;
  - «sin apodo, Competir lo pide; oculto, el torneo explica cómo jugarlo; el invitado ve el candado»;
  - «jugar el torneo»: el aviso «Te comprometes a los 20…» antes del primero, «Torneo semanal · Setup 3 de 20» sin resultados y, al acabar, «Ya está: los resultados salen el lunes»;
  - «el resultado»: «4.º de 37», tus R, tus aciertos y tus puntos de rango; la tabla con «El azar» sin número y las medallas; y en cada setup el % que compró, vendió o no operó;
  - «Inicio enseña la tarjeta del torneo y ya no la sección «Próximamente»».
- [ ] **Step 2:** `npm test -w @app/app -- --testTimeout=30000 src/competir` → fallan.
- [ ] **Step 3:** implementar. `Repaso de="semanal"` saca la sesión de `clasificacionSemanal(semana).tu.sesion` y pide el resultado con ella.
- [ ] **Step 4:** pasan toda la app y los tipos. Se ve en local a 393×852 (servidor local y `build:local`): la barra con 5 elementos sin cortar, Competir y el juego del torneo.
- [ ] **Step 5:** commit `feat(app): la pestaña Competir y el torneo semanal`.

---

## Parte 3 · Duelos

### Task 9: duelos en la API

**Files:**
- Create: `api/src/duelos.ts`
- Modify:
  - `api/src/app.ts`: `POST /duelos`, `GET /duelos`, `GET /duelos/:codigo`, `POST /duelos/:codigo/aceptar` y `POST /duelos/:codigo/revancha`;
  - `api/src/respuestas.ts`: reparte el tipo `duelo`;
  - `api/src/acceso.ts`: `contarRespondidas` deja fuera `duelo`;
  - `api/src/sesiones.ts`: `setupsAbiertos` suma `duelo`;
  - `api/src/avisos.ts`: el paso «caducar los duelos»;
  - `api/src/cuenta.ts`: borrar y fusionar;
  - `api/src/http.ts`: los códigos `demasiados_duelos`, `propio`, `duelo_ocupado`, `duelo_cerrado` y `no_es_para_ti`.
- Test: `api/test/duelos.test.ts`

**Interfaces:**
- Consumes: `SETUPS_DUELO`, `HORAS_DUELO`, `MAX_DUELOS_ABIERTOS`, `rDe` y `cifraAzar` (tarea 1); `elegirNoVistos` (`examenes.ts`) y `sentenciasSesionSetups` (`sesiones.ts`).
- Produces:

  ```ts
  type EstadoDuelo = "abierto" | "cerrado" | "sin_rival" | "vacio";
  interface VistaDuelo {
    codigo: string; retador: string | null; rival: string | null;   // apodos; null = «Invitado» o «Cuenta borrada»
    caduca: string; estado: EstadoDuelo; rol: "retador" | "rival" | null; puedesAceptar: boolean;
    tuSesion: { sesion: string; setups: string[]; respondidos: string[] } | null;
    otroTerminado: boolean;
    resultado: null | { tu: number; otro: number | null; azar: number; ganador: "tu" | "otro" | "empate" | null; anulados: string[];
      setups: { setup: string; tu: string | null; otro: string | null; rCompra: number; rVenta: number }[] };
  }
  interface FilaDuelo { codigo: string; otro: string | null; rol: "retador" | "rival"; estado: EstadoDuelo; caduca: string;
    tuTerminado: boolean; otroTerminado: boolean; ganador: "tu" | "otro" | "empate" | null }
  ```

  - `crearDuelo(env, usuario, para: string | null): Promise<Response>` (`POST /api/duelos`):
    - registrado con apodo (403 `sin_apodo`, o `solo_registrados` si es invitado);
    - si ya tiene 10 abiertos como retador, 409 `demasiados_duelos`;
    - 10 setups de nivel 2 que no ha visto (`elegirNoVistos(db, id, {}, 10, inicio)`); si no llegan, 422 `sin_setups`;
    - código de 16 caracteres del alfabeto de los ids, con `crypto.getRandomValues`;
    - en un lote, el duelo y su sesión `duelo` (filtros `{"duelo": codigo}`) con sus `sesion_setups`;
    - devuelve 201 `VistaDuelo`.
  - `verDuelo(env, usuario, codigo)` (`GET /api/duelos/:codigo`): cualquiera con sesión, también un invitado. Antes lo caduca si toca. 404 si no existe, o si está `vacio` y quien pregunta no juega en él.
  - `aceptarDuelo(env, usuario, codigo)` (`POST …/aceptar`):
    - el retador recibe 409 `propio`;
    - si no está abierto o ya caducó, 409 `duelo_cerrado`;
    - si tiene `para` y no es él, 403 `no_es_para_ti`;
    - lee qué setups ya había visto quien acepta (los anulados);
    - en un lote con guarda: `UPDATE duelos SET rival, sesion_rival, anulados WHERE codigo = ? AND rival IS NULL AND (para IS NULL OR para = ?)`, más su sesión y sus `sesion_setups` con `WHERE EXISTS` sobre ese `sesion_rival`;
    - si no ganó, 200 si el rival ya era él y, si no, 409 `duelo_ocupado`.
  - `responderDuelo(env, usuario, datos, setup, decision, hacerFetch): Promise<Response>`:
    - decisión del nivel 2; si no está abierto o ya caducó, 409 `duelo_cerrado`;
    - `comprobarLimites`, pero no `comprobarLimiteInvitado`;
    - guarda la respuesta; si con ella han terminado los dos, `cerrarDuelo`;
    - devuelve `{ ok: true }` 201.
  - `cerrarDuelo(env, codigo, ahora): Promise<{ avisar: string | null }>`:
    - R de cada uno con `rDe` sobre lo contestado, sin los anulados; lo que alguien no contestó suma 0;
    - `azar` con `cifraAzar` de los no anulados (las R que falten, de R2);
    - estado `cerrado` si jugaron los dos, `sin_rival` si solo uno, y `vacio` si nadie;
    - termina las dos sesiones (así sus respuestas se resuelven como «no puntúa»);
    - devuelve a quién avisar: el que terminó antes, si se cerró con la última respuesta.
  - `caducarDuelos(env, ahora, lote = 5): Promise<number>`: paso de la tarea.
  - `misDuelos(env, usuario)` (`GET /api/duelos`), solo registrados: `{ duelos: FilaDuelo[]; balance: { ganados: number; empatados: number; perdidos: number } }`, con los abiertos (también las revanchas por aceptar, las que tienen `para` = él) y los 20 últimos cerrados.
  - `revancha(env, usuario, codigo)` (`POST …/revancha`): solo los dos jugadores de un duelo ya cerrado, y quien la pide tiene apodo. Crea uno nuevo con `para` = el otro; si el otro ya no existe, 409 `duelo_cerrado`.
  - `responder` le pasa `hacerFetch` desde `enrutar` (`dependencias.fetchExterno ?? fetch`) para el aviso de la tarea 12; aquí todavía no se usa.
  - `cuenta.ts`:
    - al borrar: `UPDATE duelos SET retador = NULL …`, y lo mismo con `rival` y `para`;
    - al fusionar un invitado: `UPDATE duelos SET rival = ?2 WHERE rival = ?1`, y lo mismo con `para`.

- [ ] **Step 1:** pruebas en `duelos.test.ts`:
  - «un registrado con apodo crea un duelo: 10 setups de nivel 2 que no ha visto, un código de 16 caracteres y 48 horas»;
  - «sin apodo o como invitado no se puede retar, y como mucho hay 10 abiertos»;
  - «un invitado acepta por el enlace y juega sin gastar sus 20 de prueba» (Review Focus 5: con los 20 ya gastados, juega los 10 y Entrenar sigue dando 403);
  - «el retador no puede aceptar su propio duelo, y si dos aceptan a la vez solo uno es el rival» (Review Focus 4, con `Promise.all`);
  - «nada del resultado hasta que acaban los dos: ni las R, ni el resultado de un setup, ni Progreso, ni `GET /api/duelos/:codigo`»;
  - «cuando acaba el segundo, gana quien suma más R; puede haber empate, y el azar sale con su cifra»;
  - «un setup que el rival ya había visto no cuenta para ninguno de los dos»;
  - «al caducar»: con los dos, cierra con lo contestado; con uno, «sin rival» y ese ve lo suyo; sin nadie, «vacio» y fuera de la lista;
  - «mientras está abierto, sus setups no les salen en Entrenar ni al retador ni al rival»;
  - «la revancha crea otro duelo para el mismo rival, que solo él puede aceptar»;
  - «los duelos no puntúan: al cerrar, sus respuestas quedan como «no puntúa»»;
  - «borrar la cuenta deja «Cuenta borrada» en sus duelos, y fusionar un invitado pasa sus duelos a la cuenta»;
  - «crear, aceptar y contestar el último setup se quedan por debajo de `TOPE_CONSULTAS`».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan toda la API y los tipos.
- [ ] **Step 5:** commit `feat(api): duelos por enlace, también con invitados`.

### Task 10: duelos en la app

**Files:**
- Create en `app/src/competir/`: `TarjetaDuelos.tsx`, `PaginaDuelo.tsx`, `JugarDuelo.tsx`, `ResultadoDuelo.tsx`, `compartirEnlace.ts` y `duelos.test.tsx`
- Modify:
  - `app/src/App.tsx`: `/duelo/:codigo`, `/duelo/:codigo/jugar` y `/duelo/:codigo/:setup`;
  - `app/src/navegacion.ts`;
  - `app/src/pantallas/Marco.tsx`: sin barra en `/duelo/:codigo/jugar`;
  - `app/src/competir/Competir.tsx`;
  - `app/src/pantallas/Inicio.tsx`: los duelos pendientes;
  - `app/src/pantallas/Repaso.tsx`: `de="duelo"`;
  - el cliente, los tipos y los textos (`T.duelo`).

**Interfaces:**
- Consumes: las rutas de la tarea 9, más `JugarOculto` y `TablaConAzar` (tarea 8).
- Produces:
  - En el cliente: `crearDuelo()`, `duelo(codigo)`, `aceptarDuelo(codigo)`, `misDuelos()` y `revancha(codigo)`, con los tipos de la tarea 9.
  - `compartirEnlace(url: string, texto: string, avisar): Promise<"compartido" | "copiado" | "cancelado">`:
    - con `navigator.share`, usa `{ title, text, url }`;
    - si no lo hay, `navigator.clipboard.writeText(url)` y el aviso «Enlace copiado»;
    - cerrar el diálogo no cuenta como error.
  - `/duelo/:codigo` (`PaginaDuelo`), según el estado:
    - invitación: «pepetrader te reta a 10 setups. ¿Le ganas?», una línea de reglas y «Jugar», que acepta y lleva a `/duelo/:codigo/jugar`;
    - espera: «Esperando a pepetrader · quedan 31 h»;
    - resultado (`ResultadoDuelo`): quién ganó, `TablaConAzar` con los dos, la revisión de los 10 con la decisión de cada uno y «Revancha»;
    - si quien lo ve es invitado, al acabar el panel de registro de siempre (`PanelRegistro`).

    Inicio manda a `/bienvenida`, pero `/duelo/...` no pasa por allí.
  - `TarjetaDuelos`, en Competir y en Inicio (en Inicio, solo con pendientes):
    - los pendientes («Te toca: pepetrader») y en curso;
    - el balance «5 ganados · 1 empatado · 2 perdidos»;
    - «Retar a alguien», que crea el duelo y llama a `compartirEnlace(`${location.origin}/duelo/${codigo}`, …)`.
  - `destinoVolver`:
    - `/duelo/:codigo` vuelve a `/competir`, o a `/` si es invitado;
    - `/duelo/:codigo/jugar` vuelve a `/duelo/:codigo`;
    - `/duelo/:codigo/:setup` vuelve a `/duelo/:codigo`.

- [ ] **Step 1:** pruebas en `duelos.test.tsx`:
  - «la página del enlace»: «pepetrader te reta a 10 setups. ¿Le ganas?» y «Jugar»; un invitado la ve sin pasar por la bienvenida;
  - «jugar el duelo: «Duelo · Setup 4 de 10» sin resultados y, al acabar, la espera con lo que queda»;
  - «el resultado: quién ganó, la tabla con los dos y el azar, la revisión y «Revancha»»;
  - «el invitado, al acabar, ve el panel para registrarse»;
  - «Retar a alguien: comparte el enlace en el móvil o lo copia en el ordenador»;
  - «la tarjeta de duelos, en Competir con el balance y en Inicio solo con pendientes».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan toda la app y los tipos. Se ve en local a 393×852: la invitación en una ventana privada (invitado), el juego y el resultado.
- [ ] **Step 5:** commit `feat(app): duelos por enlace`.

---

## Parte 4 · Medallas, perfiles, avisos y pendientes

### Task 11: medallas del Competitivo, su final, y medallas e insignias en los perfiles

**Files:**
- Modify (API): `api/src/torneo.ts` (`medallasCompetitivo`), `api/src/avisos.ts` (su paso, detrás de «cerrar la temporada del torneo»), `api/src/fondeo-final.ts`, `api/src/perfiles.ts`, `api/src/puntuacion.ts` (`verRango` suma `medallas`)
- Modify (app): `app/src/fondeo/FinalReto.tsx`, `app/src/pantallas/Perfil.tsx`, `app/src/rangos/PerfilPublico.tsx`, `app/src/competir/Competir.tsx` (`TarjetaMedallas`), los tipos y los textos
- Create: `app/src/competir/Medallas.tsx` (lista, y resumen «1 oro · 2 bronces»)
- Test: `api/test/torneo.test.ts`, `api/test/fondeo-final.test.ts`, `api/test/perfiles.test.ts`, `app/src/competir/competir.test.tsx`, `app/src/fondeo/FinalReto.test.tsx`

**Interfaces:**
- Consumes: la tabla `medallas` (tareas 2 y 7) e `insigniasDe` (tarea 3).
- Produces:
  - `interface MedallaVista { tipo: "semanal" | "competitivo"; periodo: string; puesto: PuestoMedalla; cifra: number; participantes: number }`.
  - `medallasCompetitivo(db, ahora): Promise<boolean>`: para la temporada anterior, si `cierres` no tiene `competitivo:<T>` y no queda ninguna cuenta `en_curso` de esa temporada, en un lote:
    - `INSERT OR IGNORE INTO medallas` de los 3 primeros clasificados visibles: `dias >= DIAS_MINIMOS_TORNEO`, `setups >= SETUPS_MINIMOS_TORNEO`, estado `en_curso` o `terminada`, ordenados por `puntos DESC, alcanzado ASC` y cada uno solo con `puntos > 0`;
    - y la marca en `cierres`.
  - `verFinalReto`, en modo `torneo`, suma `competitivo: { puesto: number | null; total: number; motivo: TuFila["motivo"]; dias: number; setups: number }`, de `posicionEn(db, "torneo", temporada, usuario)`.
  - `PerfilPublico` suma `medallas: MedallaVista[]` (las 50 más recientes) e `insignias: Insignia[]`, con cuenta privada o pública. `publico.aciertosMes` pasa a ser `{ pct: number | null; decisiones: number }`, con `pct` null por debajo de `MIN_DECISIONES_ACIERTOS` (pendiente 2).
  - `GET /api/yo/rango` suma `medallas: MedallaVista[]`.
  - App:
    - `FinalReto` enseña «3.º de 41» o «No clasificado: 7 de 10 días» (o de setups) (pendiente 5);
    - `Perfil` y `PerfilPublico` enseñan `Medallas` e `Insignias`;
    - `PerfilPublico` enseña «12 de 90 decisiones» mientras no llega;
    - Competir, `TarjetaMedallas`.

- [ ] **Step 1:** pruebas.
  - API:
    - «medallas del Competitivo: los 3 primeros clasificados con puntos positivos, solo cuando ya no queda ninguna cuenta abierta, y una sola vez»;
    - «el final de una cuenta del Competitivo trae el puesto o por qué no clasificó»;
    - «el perfil, privado o público, trae medallas e insignias; el % del mes, solo con 90 decisiones».
  - App:
    - «el final del Competitivo dice «3.º de 41» o «No clasificado: 7 de 10 días»»;
    - «el perfil propio y el público enseñan las medallas y las insignias»;
    - «el % del perfil público con pocas decisiones dice «12 de 90 decisiones»»;
    - «Competir resume las medallas».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan la API, la app y los tipos.
- [ ] **Step 5:** commit `feat: medallas del Competitivo, su puesto final, y medallas e insignias en los perfiles`.

### Task 12: avisos al móvil del torneo y de los duelos

**Files:**
- Modify: `api/src/avisos.ts`, `api/src/semanal.ts`, `api/src/duelos.ts`
- Test: `api/test/avisos.test.ts` (con el servidor push falso de `push-ayudas.ts`), `api/test/duelos.test.ts`

**Interfaces:**
- Produces:
  - `avisarUsuarios(env, usuarios: string[], aviso: Aviso, ahora: number, hacerFetch): Promise<number>`:
    - manda el aviso a las suscripciones de esos usuarios que hoy, en su día local, lleven menos de `MAX_AVISOS_DIA`;
    - suma el envío en `envios` y `envios_fecha` sin tocar `proximo_*`, con una sentencia por cada 25 filas, como `sentenciasReparto`;
    - borra las caducadas;
    - devuelve cuántos mandó.
  - `avisarSemanal(env, ahora, hacerFetch, lote = 10)`: paso de la tarea programada.
    - toma participantes del último torneo cerrado con `avisado = 0` y `contestados > 0`;
    - les manda «Ya están los resultados del torneo», con el cuerpo «Mira tu puesto y tus puntos.» y la url `/competir/semanal/<semana>`;
    - les pone `avisado = 1`, se haya podido mandar o no.
  - En el duelo, cuando `cerrarDuelo` devuelve `avisar`: «Tu rival ha terminado el duelo», con el cuerpo «Mira quién ha ganado.» y la url `/duelo/<codigo>`. Se manda en la misma petición, con `hacerFetch`, y si falla no rompe la respuesta.

- [ ] **Step 1:** pruebas:
  - «el lunes, quien jugó el torneo recibe «Ya están los resultados del torneo», sin pasar de 2 avisos al día y una sola vez»;
  - «cuando el rival termina el duelo, al otro le llega «Tu rival ha terminado el duelo»»;
  - «una pasada de la tarea programada con todo por hacer se queda por debajo de `TOPE_CONSULTAS`». Todo por hacer es: un torneo que cerrar, una temporada de rango y la del Competitivo, duelos caducados, participantes que puntuar y que avisar, y los avisos del reto. Se pasa `contarConsultas().db` en el `env`. Si no cabe, se bajan los lotes y se apunta en el commit.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan toda la API y los tipos.
- [ ] **Step 5:** commit `feat(api): avisos de los resultados del torneo y del final de un duelo`.

### Task 13: pendientes del examen y del azar

**Files:**
- Modify: `api/src/examenes.ts` (`elegirNoVistos`), `app/src/textos.ts`, `app/src/compartir/tarjetaSesion.ts`
- Test: `api/test/examen.test.ts`, `app/src/textos.test.ts`, `app/src/compartir/tarjetaSesion.test.ts`

**Interfaces:**
- Produces:
  - `elegirNoVistos`: cada tramo es una sola consulta que trae la ventana del índice con `EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = ? AND r.setup = c.id) AS visto`, por el índice `respuestas_usuario_setup`. Desaparecen las consultas `IN (…)` de 90 en 90. La firma no cambia (pendiente 4).
  - Textos:
    - `T.examen.sinSetups` pasa a «No quedan setups suficientes para un examen: has visto casi todos los difíciles y los medios.» (pendiente 1);
    - `T.inicio.examenTexto`, que aún dice «30, 60 o 100 setups», pasa a «30 setups difíciles de nivel 2 que nunca has visto y, al final, tu veredicto frente al azar.»;
    - `T.rankings.ayudaAciertos` se escribe con `Math.round(PCT_AZAR_NIVEL2)` y `MIN_DECISIONES_ACIERTOS` (pendiente 3), y habla de «decisiones de examen o del torneo».
  - `tarjetaSesion`: `pctAzar` sale de `Math.round(PCT_AZAR_NIVEL2)` en el nivel 2.

- [ ] **Step 1:** pruebas:
  - «con los difíciles agotados y casi todos los medios vistos, crear un examen se queda por debajo de 40 consultas». Con `catalogo24`, se marcan como vistos por SQL todos los difíciles y casi todos los medios; la respuesta es 201 o 422, nunca 500, y se cuenta con `contarConsultas`;
  - «los textos del examen ya no prometen repetidos ni tamaños, y la ayuda del % usa las constantes del núcleo».
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** pasan `examen.test.ts` y el resto de la API, la app y los tipos.
- [ ] **Step 5:** commit `fix: el examen no pasa del tope de consultas y los textos dicen lo que hace`.

### Task 14: semilla local, de extremo a extremo, capturas, documentos y cierre

**Files:**
- Create: `api/scripts/sembrar-competir.ts` (o ampliar `sembrar-rankings.ts`) con su script en `api/package.json`; `app/e2e/competir.spec.ts`; `app/e2e/capturas-hito-9.spec.ts`
- Modify:
  - `app/e2e/accesibilidad.spec.ts`;
  - `api/README.md`: cómo cerrar a mano en local;
  - el spec del hito 9 (§21 «Resultado»);
  - `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (§16);
  - `2026-09-26-rangos-rankings-competiciones-design.md` (nota inicial);
  - `2026-10-25-hito-8-…` (notas en §4.3 y §5);
  - `2026-10-29-examen-ranking-design.md` (notas en §2 y §4.2).

**Interfaces:**
- Produces:
  - `npm run sembrar-competir -w @app/api`, solo en local:
    - deja en blanco el torneo de la semana actual: borra sus filas y sus sesiones y respuestas, y devuelve sus setups a `libre`;
    - siembra la semana pasada cerrada, con los jugadores de `sembrar-rankings` (puestos, azar y medallas);
    - siembra insignias de la temporada anterior y dos duelos cerrados entre jugadores sembrados.
  - Cierre a mano en local: la tarea programada con hora (`--test-scheduled`):

    ```bash
    curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*&time=<ms>"
    ```

    Hay que comprobar la forma exacta con la versión de wrangler del proyecto.

- [ ] **Step 1:** `competir.spec.ts`, de extremo a extremo, contra el Worker local y `build:local`, tras `sembrar-rankings` y `sembrar-competir`:
  - un registrado con apodo juega los 20 del torneo y ve «los resultados salen el lunes»;
  - se cierra con la tarea programada a la hora del fin de la semana más un minuto, y en el resultado salen su puesto, «El azar» y la revisión;
  - un duelo: A lo crea; un invitado (otro contexto del navegador) abre el enlace y juega los 10 sin registrarse; A juega y los dos ven el resultado con «Revancha»;
  - todo en ordenador y en móvil (393×852).
- [ ] **Step 2:**
  - `accesibilidad.spec.ts` suma Competir, el torneo (jugar y resultado), el duelo (invitación, espera y resultado) y «Tu rango» con la temporada;
  - `capturas-hito-9.spec.ts` guarda esas pantallas en `docs/capturas/hito-9/`, en móvil y ordenador, en claro y en oscuro;
  - se miran las capturas del móvil.
- [ ] **Step 3:**
  - `npm test --workspaces --if-present -- --testTimeout=30000`;
  - los tipos de los tres paquetes;
  - el e2e entero (`npm run e2e -w @app/app`, unos 12 minutos, con el servidor local en una pestaña del Terminal), con su resultado apuntado. El fallo intermitente de contraste en modo claro en el móvil se repite solo; si pasa solo, se dice.
- [ ] **Step 4:**
  - los documentos de §15 del spec;
  - §21 «Resultado» del spec, con las pruebas, las cifras de la reserva, el valor final de `MARGEN_TEMPORADA` y lo aplazado;
  - commit `docs: el hito 9 en los documentos de diseño` (más `test(e2e): …` para las pruebas y capturas).
- [ ] **Step 5:**
  - un solo revisor (subagente, el modelo más capaz) de toda la rama `hito-9` frente a `main`;
  - se arregla lo que encuentre, cada arreglo con su prueba en rojo y luego en verde;
  - se pregunta la fusión con `AskUserQuestion` («Sí, fusiónala en main»), sin subir nada (no hay remoto).
