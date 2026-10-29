# Los rankings salen solo del examen · plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (el autor quiere las tareas en la sesión principal y un solo revisor al final). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que solo el examen (30 setups, nivel 2, difíciles, igual para todos) mueva la puntuación y el % de aciertos; el reto diario y Entrenar quedan para jugar y practicar, y Entrenar gana una tarjeta para compartir.

**Architecture:** la regla de qué puntúa vive en `puntuarPendientes` (API) y el conteo del % en `@app/nucleo`. El examen pasa a tener reglas fijas en el servidor (la app ya no manda nivel, tamaño ni filtros). La tarjeta se dibuja en el navegador con canvas y se comparte con la Web Share API o se descarga.

**Tech Stack:** TypeScript, Cloudflare Workers + D1 (API), React 19 + Vite (app), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-10-29-examen-ranking-design.md`

## Global Constraints

- D1: ≤ 100 parámetros por consulta y ≲ 40 consultas por petición (`TOPE_CONSULTAS` en `api/test/ayudas.ts`); cada sentencia de un lote cuenta.
- Examen: `TAMANO_EXAMEN = 30`, `NIVEL_EXAMEN = 2`, dificultad `"dificil"`; repetidos tras `DIAS_REPETIR = 180` días.
- % de aciertos: respuestas buenas ÷ decisiones de examen del mes (nivel 2, `aciertoDe`), 2 decimales; `MIN_DECISIONES_ACIERTOS = 90`; referencia del azar 33 %.
- Calibración: `CALIBRACION` (20) partidas, que ahora solo son de examen.
- La tarjeta nunca sale del dispositivo: PNG local, `navigator.share({ files })` o descarga.
- Textos en `app/src/textos.ts`, en español; ojo con los NBSP antes de `%` y `R` (copiar los bytes de los textos vecinos).
- Cada parte en sus commits, mensajes en español con el prefijo de siempre (`feat(api):`, `feat(app):`…) y la línea `Co-Authored-By`.

## Review Focus

1. Un registrado sin ningún examen abre «Tu rango», Rankings o su perfil: ve que le falta hacer un examen, sin errores ni ceros raros → prueba en la tarea 4.
2. Se acaban los difíciles: el examen se completa con medios sin ver y difíciles de hace ≥ 180 días; si ni así llega a 30, 422 `sin_setups` y ningún examen abierto → prueba en la tarea 5.
3. Un difícil visto hace menos de 180 días no puntúa aunque llegue a un examen (carrera); uno de hace ≥ 180 días sí → prueba en la tarea 5.
4. Sesión de Entrenar de nivel 2, o con «Dudo» y respuestas fallidas: la tarjeta cuenta bien aciertos, % frente al azar y casillas → prueba en la tarea 7.
5. Navegador sin compartir ficheros (ordenador): la tarjeta se descarga en vez de fallar → prueba en la tarea 7.

---

## Parte 1 · Los rankings salen solo del examen

### Task 1: el % de aciertos del nivel 2 en el núcleo

**Files:**
- Modify: `nucleo/src/puntuacion.ts` (ConteoAciertos, constantes y funciones del %)
- Test: `nucleo/test/puntuacion.test.ts`

**Interfaces:**
- Produces: `interface ConteoAciertos { buenas: number; decisiones: number }`; `sumarAcierto(c, d: DecisionRevelada): ConteoAciertos` (solo nivel 2; devuelve `c` tal cual en nivel 1); `pctAciertos(c): number | null` (null con 0 decisiones); `MIN_DECISIONES_ACIERTOS = 90`; `PCT_AZAR_NIVEL2 = 33.33`. Se quitan `MIN_GANADORES`, `MIN_PERDEDORES` y `aciertoEquilibrado`, y el «cumple» de la línea ~106 pasa a `decisiones >= MIN_DECISIONES_ACIERTOS`.

- [ ] **Step 1:** pruebas `sumarAcierto` («compra» con rCompra 1,2 suma buena; «venta» con rVenta −0,8 no; «no_operar» con las dos ≤ 0 suma buena; nivel 1 no cambia nada) y `pctAciertos({ buenas: 2, decisiones: 3 }) === 66.67`, `pctAciertos({ buenas: 0, decisiones: 0 }) === null`.
- [ ] **Step 2:** `npm test -w @app/nucleo` → fallan.
- [ ] **Step 3:** implementar con `aciertoDe` de `nucleo/src/progreso.ts`; arreglar los usos que rompa el cambio de tipo dentro del núcleo.
- [ ] **Step 4:** `npm test -w @app/nucleo` y `npx tsc --noEmit -p nucleo` → pasan.
- [ ] **Step 5:** commit `feat(nucleo): el % de aciertos cuenta respuestas buenas del nivel 2`.

### Task 2: solo puntúa el examen (API)

**Files:**
- Create: `api/migraciones/0012_aciertos_examen.sql`
- Modify: `api/src/puntuacion.ts`, `api/src/diario.ts`, `api/scripts/puntuar-todo.ts`, `api/test/ayudas.ts` (si `vaciarTablasRangos` lo necesita)
- Test: `api/test/puntuacion.test.ts`, `api/test/diario.test.ts`, `api/test/migracion.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `jugarPendiente` solo juega partida si `p.tipo === "examen"`; el resto, `{ puntua: 0, puntos: null }`. `puntuarPendientes(db, usuario, ahora)` sin la opción `diarios`; se borra `recalcularSemanasDiario`. `aciertos_mes` guarda `buenas` y `decisiones` (las columnas `gan_*`/`perd_*` quedan a 0).

- [ ] **Step 1:** migración: `ALTER TABLE aciertos_mes ADD COLUMN buenas INTEGER NOT NULL DEFAULT 0;` y `DELETE FROM aciertos_mes;` (los totales viejos son del nivel 1; no hay producción). Comentario de cabecera como las demás, citando el spec.
- [ ] **Step 2:** reescribir las pruebas de `puntuacion.test.ts`: una respuesta de Entrenar, otra de fondeo y un reto diario completo quedan con `puntua = 0`, sin fila en `puntuaciones` ni en `aciertos_mes`; un examen de nivel 2 cerrado puntúa sus respuestas y suma `buenas`/`decisiones` al mes del cierre; el reto diario ya no escribe `diario_semanas`. Adaptar las que daban por hecho que Entrenar puntúa (inactividad, contra pisarse, tope de consultas, invitado, fusión) para que usen exámenes de nivel 2.
- [ ] **Step 3:** ejecutar `npx vitest run test/puntuacion.test.ts test/diario.test.ts` en `api/` → fallan.
- [ ] **Step 4:** implementar; en `diario.ts`, la 5.ª respuesta deja de pedir la semana y deja de devolver `puntuacion`; `puntuar-todo.ts` sigue las mismas reglas (solo examen; `buenas`).
- [ ] **Step 5:** toda la API (`npx vitest run --testTimeout=30000` en `api/`) y `npx tsc --noEmit -p api` → pasan; migración en la D1 local (`CI=1 npm run bd:local -w @app/api`).
- [ ] **Step 6:** commit `feat(api): solo el examen mueve la puntuación y el % de aciertos; el reto diario y Entrenar no puntúan`.

### Task 3: Rankings sin el reto diario y con el % nuevo (API)

**Files:**
- Modify: `api/src/rankings.ts`, `api/src/perfiles.ts`, `api/scripts/sembrar-rankings.ts` (o como se llame el script de `npm run sembrar-rankings`)
- Test: `api/test/rankings.test.ts`, `api/test/perfiles.test.ts`

**Interfaces:**
- Produces: `type TipoRanking = "puntuacion" | "torneo" | "aciertos"`; `TIPOS_RANKING` sin `"diario"`; el requisito de aciertos es `x.pct IS NOT NULL AND x.decisiones >= 90` y su «falta» solo mira las decisiones. `GET /api/rankings/diario` → 404 como cualquier tipo desconocido.

- [ ] **Step 1:** pruebas: el tipo `diario` da 404; aciertos ordena por `pct` con 90 decisiones y deja fuera a quien tiene 89 (`motivo: "faltan_decisiones", falta: 1`); el perfil público ya no trae `diario`.
- [ ] **Step 2:** fallan → implementar → pasan, con la semilla local rehecha (solo exámenes de nivel 2).
- [ ] **Step 3:** commit `feat(api): Rankings sin el reto diario y con el % de aciertos del examen`.

### Task 4: la app de la parte 1

**Files:**
- Modify: `app/src/api/tipos.ts`, `app/src/rangos/Rankings.tsx`, `app/src/rangos/TuRango.tsx`, `app/src/rangos/TarjetaRango.tsx`, `app/src/rangos/PerfilPublico.tsx`, `app/src/textos.ts`, la pantalla de resultado del reto (`app/src/diario/ResultadoDiario.tsx` o `JugarDiario.tsx`, donde enseñe puntos)
- Test: los `*.test.tsx` de esas pantallas, `app/e2e/rangos.spec.ts`, `app/e2e/diario.spec.ts`

**Interfaces:**
- Consumes: Tasks 2 y 3 (`TipoRanking` sin `diario`; el reto no devuelve `puntuacion`).

- [ ] **Step 1:** pruebas: Rankings tiene 3 pestañas (Puntuación, Competitivo, Aciertos); la explicación del % dice que al azar se acierta un 33 % y que hacen falta 90 decisiones de examen; «Tu rango» sin examen dice «Haz tu primer examen para tener rango» y la calibración habla de setups de examen; al acabar el reto y al responder en Entrenar no salen puntos (Review Focus 1).
- [ ] **Step 2:** fallan → implementar (textos nuevos en `T.rangos`/`T.rankings`; quitar `diario` de `pestanas`; `publicaNota` sin «tu reto diario» en rankings) → pasan.
- [ ] **Step 3:** `npm test -w @app/app` y `npx tsc --noEmit -p app` → pasan.
- [ ] **Step 4:** commit `feat(app): Rankings sin el reto diario, el % de aciertos del examen y «Tu rango» sin examen`.

## Parte 2 · El examen igual para todos

### Task 5: reglas fijas y elección de setups (API)

**Files:**
- Modify: `api/src/sesiones.ts` (esquema de la petición), `api/src/examenes.ts` (`crearExamen`, elección), `api/src/puntuacion.ts` (repetidos)
- Test: `api/test/examen.test.ts`, `api/test/examen-posicion.test.ts`, `api/test/puntuacion.test.ts`

**Interfaces:**
- Produces: la petición de examen es `{ tipo: "examen" }` (estricta: con `nivel`, `tamano` o `filtros` → 400); `TAMANO_EXAMEN = 30`, `NIVEL_EXAMEN = 2`, `DIAS_REPETIR = 180` exportadas de `examenes.ts`; `elegirExamen(db, usuarioId, inicio: number, ahora: number): Promise<string[]>`; `crearExamen(env, usuario)`. En `leer()` de `puntuacion.ts`, «ya jugado» = respuesta con `puntua IS NOT NULL` y `creada >= ahora − 180 días`.

- [ ] **Step 1:** pruebas:
  - el examen sale con 30 setups, nivel 2 y todos difíciles, de activos distintos sembrados;
  - pedir `nivel`, `tamano` o `filtros` da 400;
  - con 20 difíciles sin ver, 15 medios sin ver y 10 difíciles vistos hace 200 días, el examen mezcla las tres fuentes y nunca un difícil visto hace 100 días;
  - con menos de 30 en total, 422 `sin_setups` y `GET /api/sesiones/actual` → 204 (Review Focus 2);
  - un difícil respondido hace 200 días puntúa otra vez en el examen y uno de hace 100 días no (Review Focus 3).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** implementar `elegirExamen` reutilizando el recorrido por tramos de `elegirNoVistos` sobre `setups_azar` (sin filtro de activo, con `dificultad = 'dificil'`, y luego `'media'`); los difíciles viejos salen de las respuestas del usuario con `MAX(creada) < ahora − 180 días`. Sigue con el tope de consultas (prueba de `contarConsultas` del examen de 100, ahora de 30) y con `sesiones_examen_abierto`.
- [ ] **Step 4:** API completa y tipos → pasan.
- [ ] **Step 5:** commit `feat(api): el examen es igual para todos: 30 difíciles de nivel 2, y tras agotarlos medios y difíciles de hace 6 meses`.

### Task 6: la pantalla del examen (app)

**Files:**
- Modify: `app/src/pantallas/Entrenar.tsx`, `app/src/sesion/motor.ts` (o donde se arme la petición), `app/src/api/cliente.ts` (tipo de `crearSesion`), `app/src/preferencias.ts` (quitar `tamanoExamen`), `app/src/textos.ts`
- Test: `app/src/pantallas/Entrenar.test.tsx`, `app/src/sesion/motor.test.ts`, `app/e2e/examen.spec.ts`

- [ ] **Step 1:** pruebas: en modo examen no hay selector de nivel, tamaño ni filtros, y se ven las reglas («30 setups difíciles de nivel 2, de cualquier activo. Los indicadores, a tu gusto.»); el botón dice «Empezar examen de 30»; la petición es `{ tipo: "examen" }`; en Entrenar todo sigue igual.
- [ ] **Step 2:** fallan → implementar → pasan; `npm test -w @app/app`, tipos.
- [ ] **Step 3:** commit `feat(app): el examen sin elegir nada salvo los indicadores`.

## Parte 3 · La tarjeta de Entrenar

### Task 7: la tarjeta de cada sesión

**Files:**
- Create: `app/src/compartir/tarjetaSesion.ts` (datos y dibujo), `app/src/compartir/compartirImagen.ts`
- Modify: `app/src/pantallas/Resumen.tsx`, `app/src/textos.ts`
- Test: `app/src/compartir/tarjetaSesion.test.ts`, `app/src/compartir/compartirImagen.test.ts`, `app/src/pantallas/Resumen.test.tsx` (crear)

**Interfaces:**
- Produces:
  - `datosTarjeta(s: SesionGuardada, hoy: Date): DatosTarjeta`, con `{ fecha, eleccion: string, aciertos, decisiones, pct, pctAzar: 50 | 33, rTotal, entradas, desglose: { etiqueta: string; valor: string }[], casillas: ("acierto" | "fallo" | "dudo")[], mejorRacha }`;
  - `dibujarTarjeta(d: DatosTarjeta): Promise<Blob>` (canvas 1080×1350, fondo oscuro de la maqueta, letras de la app);
  - `compartirImagen(blob: Blob, nombre: string): Promise<"compartida" | "descargada" | "cancelada">`.

- [ ] **Step 1:** pruebas de `datosTarjeta`:
  - sesión de nivel 1 con 13 aciertos de 20 → `pct 65`, `pctAzar 50`, desglose de ganadores cogidos y perdedores evitados;
  - sesión de nivel 2 → `pctAzar 33`, desglose por compra, venta y no operar;
  - «Dudo» cuenta como casilla `dudo` y fuera del % (como `aciertoDe`), y las respuestas fallidas o pendientes no cuentan (Review Focus 4);
  - `mejorRacha` es la mayor tira de aciertos seguidos.
- [ ] **Step 2:** pruebas de `compartirImagen`: con `navigator.canShare({ files })` cierto llama a `navigator.share` y devuelve `"compartida"`; si el usuario lo cierra (`AbortError`), `"cancelada"`; sin `canShare`, crea un enlace de descarga y devuelve `"descargada"` (Review Focus 5).
- [ ] **Step 3:** fallan → implementar. Para el dibujo, `OffscreenCanvas` o `<canvas>` con las fuentes ya cargadas (`document.fonts.ready`), y `canvas.toBlob("image/png")`. En jsdom no hay canvas: probar `dibujarTarjeta` solo en el e2e.
- [ ] **Step 4:** en `Resumen.tsx`, botón «Compartir tarjeta» (solo con al menos una decisión revelada). Prueba de componente con `dibujarTarjeta` y `compartirImagen` simulados.
- [ ] **Step 5:** e2e en `app/e2e/sesion.spec.ts`: al acabar una sesión, «Compartir tarjeta» descarga un PNG (Playwright `waitForEvent("download")`) de 1080×1350.
- [ ] **Step 6:** pruebas de la app y tipos → pasan; captura del móvil a 393×852 para comprobar el aspecto.
- [ ] **Step 7:** commit `feat(app): tarjeta de la sesión de Entrenar para compartir como imagen`.

## Cierre

### Task 8: comprobación final

- [ ] **Step 1:** `npm test --workspaces --if-present -- --testTimeout=30000` y tipos de los tres paquetes → todo pasa.
- [ ] **Step 2:** `npm run sembrar-rankings -w @app/api` y `npm run e2e -w @app/app` → todo pasa.
- [ ] **Step 3:** nota en el spec del hito 8 (§2 y tabla de rankings): «cambiado por el spec del 2026-10-29».
- [ ] **Step 4:** un solo revisor sobre toda la rama; arreglar lo que encuentre en commits aparte.
- [ ] **Step 5:** preguntar al autor por la fusión en `main`.
