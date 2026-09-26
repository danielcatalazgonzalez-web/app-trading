# Hito 5 — Examen, revisión, progreso y cuentas: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Examen con veredicto frente al azar, revisión y repaso, mapa de tu ojo, invitado limitado frente a registrado gratis, registro con fusión, borrado de cuenta y barra de navegación, todo probado en local.

**Architecture:**
- **Núcleo:** funciones puras nuevas (`progreso.ts`) para categorías, ventaja, mapa, puntos fuertes, revisión y percentil. La API y la app las comparten.
- **API:** el tipo de acceso sale del pase (`sign_in_provider`). Los límites del invitado, el examen, la revisión, el progreso, las preferencias, la fusión y el borrado son módulos nuevos (`acceso.ts`, `examenes.ts`, `progreso.ts`, `yo.ts`, `cuenta.ts`). La migración `0002` reconstruye `sesiones`.
- **App:**
  - `Acceso` gana el registro y la entrada: el Google de mentira en local y Firebase en producción. `useCuenta()` expone el estado.
  - El motor de sesión aprende el modo examen.
  - Pantallas nuevas: bienvenida, Perfil, revisión, repaso, progreso e historial, más la barra de navegación.

**Tech Stack:** el del hito 3a (React 19, Vite 8, Tailwind 4, Radix, Motion, React Router 8, Lightweight Charts 5, idb-keyval, Vitest, Testing Library, Playwright y axe; Workers, D1 y R2, jose y zod) más `firebase/auth` (solo producción).

**Spec:** `docs/superpowers/specs/2026-09-26-hito-5-examen-progreso-cuentas-design.md` (y los de la fase 1, el hito 2 y el hito 3 que cita).

## Global Constraints

- **Todo en local y a 0 €:** ninguna cuenta real. `firebase.ts` se escribe y se prueba con `firebase/auth` simulado, y se comprueba de verdad en 3b.
- **Invitado:**
  - `MAX_INVITADO = 15` respuestas en total;
  - solo nivel 1;
  - `activos`, `estilos` y `dificultades`, con una opción como mucho cada uno;
  - nunca `dificil`;
  - ni `estrategias`, `tendencias`, `volatilidades` ni `sesiones`;
  - ni examen, ni progreso, ni preferencias en la cuenta.
- **Examen:**
  - tamaños 30, 60 o 100;
  - solo setups nunca respondidos;
  - un examen abierto por usuario;
  - `POST /api/respuestas` en un examen responde solo `{ ok: true }`.
- **Umbrales:**
  - examen: 30 decisiones, 10 operaciones y verde con p < 0,05;
  - mapa: 20 decisiones, 10 operaciones y verde con p < 0,01;
  - amarillo: p < 0,20 en ambos;
  - puntos fuertes y débiles: 8 decisiones;
  - posición: 50 exámenes comparables.
- **Nada de resultados antes de tiempo:** ningún `GET` ni ninguna respuesta de red trae R ni velas del «después» de un examen abierto.
- **Pases:** nunca en la dirección web ni en registros; el pase del invitado para fusionar va en el cuerpo.
- **Textos:** todo lo que ve el usuario va en español, en `app/src/textos.ts`. Frases prohibidas: «eres rentable», porcentajes de traders rentables y cualquier promesa de ganancias.
- **Estilo:** los *tokens* del estilo editorial (`--suelo`, `--papel`, `--tinta`, `--gris`, `--linea`, `--acento`, `--sube`, `--baja`…), titulares con `font-titular` sin `font-bold` y rótulos con `etiqueta`. Nunca colores sueltos.
- **Modo simulado:** el Google de mentira solo existe con `--mode simulado` y `api/wrangler.local.jsonc`; nunca crear `app/.env.local`.
- **Fábrica:** antes de cada `uv run`, `export UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python"`.
- **Commits:** en español. El mensaje termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Windows:**
  - al parar `npm run dev:local` quedan procesos `workerd.exe` y `node` (wrangler) ocupando el puerto 8787: se cierran por `Win32_Process`;
  - Playwright reutiliza el servidor que haya en el 8787, así que hay que recompilar `dist-local` antes de las pruebas de extremo a extremo.
- **Datos locales:** `api/.wrangler/` tiene los 35.988 setups. La migración `0002` se aplica con `npm run bd:local -w @app/api` y no borra nada.

## Review Focus

1. **«Terminar ahora» con respuestas aún en la cola** (sin conexión o con la red lenta): la revisión tiene que incluirlas. Prueba en la tarea 12: `terminarExamen` espera a que la cola de esa sesión se vacíe.
2. **Invitado con varias sesiones abiertas antes de llegar a 15** (dos pestañas): el servidor corta en la respuesta 16. Prueba en la tarea 3.
3. **Fusión con el mismo setup respondido en las dos cuentas:** se queda la primera, sin chocar con el índice único, y el invitado desaparece. Prueba en la tarea 6.
4. **Examen con filtros sin suficientes setups sin ver:** 422 `sin_setups` con `disponibles`, sin dejar un examen abierto que bloquee los siguientes. Prueba en la tarea 4.
5. **Registro cancelado** (el usuario cierra la ventana de Google) **o fallo de red a mitad:** la app sigue como invitado, sin estado a medias ni aviso de error. Prueba en la tarea 8 (`ErrorCancelado`).

---

### Task 1: Núcleo — categorías, ventaja, mapa, puntos fuertes, revisión y percentil

**Files:**
- Modify: `nucleo/src/estadistica.ts` (umbrales configurables)
- Create: `nucleo/src/progreso.ts`
- Modify: `nucleo/src/index.ts` (`export * from "./progreso"`)
- Test: `nucleo/test/progreso.test.ts`, `nucleo/test/estadistica.test.ts` (añadir casos)

**Interfaces:**
- Produces (en `estadistica.ts`):
  - `interface Umbrales { minDecisiones: number; minOperaciones: number; pVerde: number }`
  - `UMBRALES_EXAMEN = { minDecisiones: 30, minOperaciones: 10, pVerde: 0.05 }` y `UMBRALES_MAPA = { minDecisiones: 20, minOperaciones: 10, pVerde: 0.01 }`
  - `semaforo(ventaja, p, pVerde = 0.05)`
  - `veredictoNivel1(decisiones, repeticiones = REPETICIONES, umbrales = UMBRALES_EXAMEN)` y `veredictoNivel2(…, umbrales)`, compatibles con las llamadas actuales
- Produces (en `progreso.ts`):
  - `type Dimension = "activo" | "estrategia" | "tendencia" | "volatilidad" | "sesion" | "dificultad"` y `DIMENSIONES: readonly Dimension[]`, en ese orden
  - `type CategoriasSetup = Record<Dimension, string>`
  - `interface DecisionRevelada { id?: number; setup: string; nivel: 1 | 2; decision: string; direccion: "compra" | "venta"; rCompra: number; rVenta: number; categorias: CategoriasSetup; fecha?: string }`
  - `veredictoDe(ds: DecisionRevelada[], nivel: 1 | 2, umbrales?: Umbrales): Veredicto`. Nivel 1: `entro = decision === "entraria"` y `r` = la de `direccion`. Nivel 2: `eleccion = decision === "no_operar" ? null : decision`.
  - `ventajaDe(ds, nivel): number | null`, la misma ventaja que el veredicto pero sin mínimos ni p. Es `null` sin operaciones y, en el nivel 1, también si entró en todos.
  - `aciertoDe(d): boolean | null`:
    - nivel 1: `entraria` con r > 0, o `no_entraria` con r < 0 → true; `dudo` → null; el resto, false;
    - nivel 2: la dirección elegida con r > 0, o `no_operar` con las dos r ≤ 0 → true; el resto, false.
  - `rMostrada(d): number | null`: nivel 1, la r de `direccion`; nivel 2, la r elegida, o `null` si no operó.
  - `interface CategoriaVentaja { dimension: Dimension; valor: string; decisiones: number; ventaja: number }`
  - `MIN_FUERTE = 8`; `puntosFuertesYDebiles(ds, nivel): { fuerte: CategoriaVentaja | null; debil: CategoriaVentaja | null }`. El débil es `null` si coincide con el fuerte.
  - `interface CeldaMapa { dimension: Dimension; valor: string; decisiones: number; faltan: number; veredicto: Veredicto | null }`
  - `mapaDelOjo(ds, nivel): { global: Veredicto; celdas: CeldaMapa[] }`. Solo usa las decisiones de ese nivel. Las celdas van ordenadas por `DIMENSIONES` y, dentro, por valor. `faltan = max(0, 20 − decisiones)`, y `veredicto` es `null` si faltan.
  - `interface RevisionExamen { nivel: 1 | 2; tamano: number; respondidas: number; completa: boolean; veredicto: Veredicto; rMedia: number | null; dudas: { total: number; ganaron: number; perdieron: number } | null; fuerte: CategoriaVentaja | null; debil: CategoriaVentaja | null; setups: { setup: string; decision: string; r: number | null; acierto: boolean | null }[] }`
  - `construirRevision(ds, nivel, tamano): RevisionExamen`:
    - `completa = respondidas === tamano`;
    - `rMedia` es la media de `rMostrada` en las operaciones;
    - `dudas` solo en el nivel 1 (ganó si r > 0 y perdió si r < 0).
  - `MIN_COMPARABLES = 50`; `percentil(debajo: number, iguales: number, total: number): number | null`: `Math.round(100 * (debajo + iguales / 2) / total)`, o `null` si `total < 50`. Esta firma concreta la del spec (§10): la API cuenta en SQL y el núcleo no necesita la lista.

- [ ] **Step 1: Write the failing tests**

```ts
// nucleo/test/progreso.test.ts
const cat = (o: Partial<CategoriasSetup> = {}): CategoriasSetup =>
  ({ activo: "xauusd", estrategia: "rebote_rsi", tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", ...o });
const d1 = (decision: string, r: number, o: Partial<CategoriasSetup> = {}): DecisionRevelada =>
  ({ setup: `s${Math.random()}`, nivel: 1, decision, direccion: "compra", rCompra: r, rVenta: -r, categorias: cat(o) });

it("acierto y r mostrada en los niveles 1 y 2", () => {
  expect(aciertoDe(d1("entraria", 1.2))).toBe(true);
  expect(aciertoDe(d1("no_entraria", -1))).toBe(true);
  expect(aciertoDe(d1("dudo", 1.2))).toBeNull();
  const d2 = { ...d1("no_operar", 0), nivel: 2 as const, rCompra: -1, rVenta: -1 };
  expect(aciertoDe(d2)).toBe(true);
  expect(rMostrada(d2)).toBeNull();
  expect(rMostrada({ ...d2, decision: "venta", rVenta: 1.5 })).toBe(1.5);
});
it("ventaja: sin operaciones o entrando en todo, null", () => {
  expect(ventajaDe([d1("no_entraria", 1)], 1)).toBeNull();
  expect(ventajaDe([d1("entraria", 1), d1("entraria", -1)], 1)).toBeNull();
  expect(ventajaDe([d1("entraria", 2), d1("no_entraria", -1)], 1)).toBeCloseTo(2 - 0.5);
});
it("puntos fuertes y débiles: mínimo 8 decisiones por categoría", () => {
  const ds = [
    ...Array.from({ length: 8 }, (_, i) => d1(i < 4 ? "entraria" : "no_entraria", i < 4 ? 1.5 : -1, { activo: "xauusd" })),
    ...Array.from({ length: 8 }, (_, i) => d1(i < 4 ? "entraria" : "no_entraria", i < 4 ? -1 : 1.5, { activo: "eurusd" })),
    ...Array.from({ length: 7 }, () => d1("entraria", 3, { activo: "btcusd" })),
  ];
  const { fuerte, debil } = puntosFuertesYDebiles(ds, 1);
  expect(fuerte).toMatchObject({ dimension: "activo", valor: "xauusd", decisiones: 8 });
  expect(debil).toMatchObject({ dimension: "activo", valor: "eurusd" });
});
it("mapa: faltan decisiones por debajo de 20; celdas en el orden de DIMENSIONES", () => {
  const ds = Array.from({ length: 25 }, (_, i) => d1(i % 2 ? "entraria" : "no_entraria", i % 3 ? 1.2 : -1, { activo: i < 5 ? "eurusd" : "xauusd" }));
  const { celdas } = mapaDelOjo(ds, 1);
  expect(celdas.find((c) => c.valor === "eurusd")).toMatchObject({ decisiones: 5, faltan: 15, veredicto: null });
  expect(celdas.find((c) => c.valor === "xauusd")!.veredicto).not.toBeNull();
  expect(celdas[0].dimension).toBe("activo");
});
it("mapa: un jugador al azar apenas saca verdes (p < 0,01)", () => {
  // 1.000 jugadores al azar sobre 60 setups con r fijas: como mucho el 2 % de las celdas en verde
  let verdes = 0; let total = 0;
  const azar = mulberry32(7);
  for (let j = 0; j < 1000; j++) {
    const ds = Array.from({ length: 60 }, (_, i) => d1(azar() % 2 ? "entraria" : "no_entraria", i % 5 < 2 ? 1.2 : -1,
      { activo: i % 2 ? "xauusd" : "eurusd" }));
    for (const c of mapaDelOjo(ds, 1).celdas) if (c.veredicto) { total++; if (c.veredicto.estado === "verde") verdes++; }
  }
  expect(verdes / total).toBeLessThanOrEqual(0.02);
});
it("revisión: completa, r media, dudas y repaso", () => {
  const ds = [d1("entraria", 1.2), d1("dudo", -1), d1("dudo", 1.2), d1("no_entraria", -1)];
  const r = construirRevision(ds, 1, 30);
  expect(r).toMatchObject({ respondidas: 4, completa: false, rMedia: 1.2, dudas: { total: 2, ganaron: 1, perdieron: 1 } });
  expect(r.veredicto.estado).toBe("datos_insuficientes");
  expect(r.setups[0]).toMatchObject({ decision: "entraria", r: 1.2, acierto: true });
});
it("percentil: empates cuentan la mitad; menos de 50, null", () => {
  expect(percentil(30, 10, 60)).toBe(58);
  expect(percentil(10, 0, 49)).toBeNull();
});
```

```ts
// nucleo/test/estadistica.test.ts (añadir)
it("umbrales del mapa: 20 decisiones bastan y el verde exige p < 0,01", () => {
  const ds = Array.from({ length: 20 }, (_, i) => ({ entro: i < 10, r: i < 10 ? 1.5 : -1 }));
  expect(veredictoNivel1(ds).estado).toBe("datos_insuficientes");
  const v = veredictoNivel1(ds, REPETICIONES, UMBRALES_MAPA);
  expect(v.estado).not.toBe("datos_insuficientes");
  expect(semaforo(0.3, 0.02, 0.01)).toBe("amarillo");
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/nucleo -- progreso estadistica`
Expected: FAIL (`progreso.ts` no existe; `UMBRALES_MAPA` no está exportado).

- [ ] **Step 3: Implement the interfaces above** in `estadistica.ts` and `progreso.ts`. Agrupa por dimensión con un `Map<string, DecisionRevelada[]>` por clave `dimension:valor`. `veredictoDe` y `mapaDelOjo` reutilizan `veredictoNivel1` y `veredictoNivel2`.

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @app/nucleo && npm run tipos -w @app/nucleo`
Expected: PASS (58 anteriores + nuevas); sin errores de tipos.

- [ ] **Step 5: Commit**

```bash
git add nucleo && git commit -m "feat(nucleo): mapa de tu ojo, puntos fuertes, revisión de examen y percentil"
```

---

### Task 2: API — migración 0002 y códigos de error nuevos

**Files:**
- Create: `api/migraciones/0002_examen_cuentas.sql`
- Modify: `api/src/http.ts` (`CodigoError` y CORS con `PUT, DELETE`)
- Test: `api/test/migracion.test.ts`

**Interfaces:**
- Produces:
  - **`sesiones`:** columnas `id, usuario, tipo, nivel, filtros, creada`, más:
    - `tamano INTEGER NOT NULL DEFAULT 0`;
    - `estado TEXT NOT NULL DEFAULT 'en_curso' CHECK (estado IN ('en_curso','terminada'))`;
    - `completa INTEGER NOT NULL DEFAULT 0`;
    - `terminada TEXT`, `revision TEXT` y `ventaja REAL`;
    - `tipo` con `CHECK (tipo IN ('entrenamiento','examen'))`.
  - **Índices:**
    - `sesiones_usuario_fecha (usuario, creada)` (se conserva);
    - `sesiones_usuario_tipo_estado (usuario, tipo, estado)`;
    - `sesiones_posicion (tipo, nivel, tamano, completa, ventaja)`;
    - `respuestas_usuario_setup (usuario, setup, id)`.
  - **`usuarios`:** nuevas columnas `mayor_edad TEXT`, `preferencias TEXT` y `progreso_version INTEGER NOT NULL DEFAULT 0`.
  - **`CodigoError`:** añade `solo_registrados`, `limite_invitado`, `examen_abierto`, `examen_cerrado` y `pase_invitado`.

- [ ] **Step 1: Write the failing test**

```ts
// api/test/migracion.test.ts
it("sesiones admite examen y las columnas nuevas; usuarios tiene preferencias y versión de progreso", async () => {
  const t = await token({ proveedor: "google.com" });
  const sub = decodificarSub(t);   // ayuda: lee el «sub» del pase de prueba
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', 1, '{}', ?, 30)")
    .bind(crypto.randomUUID(), sub, new Date().toISOString()).run();
  const fila = await env.DB.prepare("SELECT estado, completa, progreso_version FROM sesiones JOIN usuarios ON usuarios.id = sesiones.usuario WHERE usuario = ?")
    .bind(sub).first();
  expect(fila).toEqual({ estado: "en_curso", completa: 0, progreso_version: 0 });
  await expect(env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'otro', 1, '{}', ?)")
    .bind(crypto.randomUUID(), sub, new Date().toISOString()).run()).rejects.toThrow();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @app/api -- migracion`
Expected: FAIL (la columna `tamano` no existe).

- [ ] **Step 3: Write the migration.** Empieza con `PRAGMA defer_foreign_keys = true;`, porque `sesion_setups` apunta a `sesiones`. Después:
  1. crea `sesiones_nueva`;
  2. copia las filas (`INSERT … SELECT id, usuario, tipo, nivel, filtros, creada`);
  3. `DROP TABLE sesiones` y `ALTER TABLE sesiones_nueva RENAME TO sesiones`;
  4. crea los índices;
  5. añade las columnas de `usuarios`.

  Añade también `decodificarSub(token)` a `api/test/ayudas.ts` y los códigos nuevos a `http.ts`.

- [ ] **Step 4: Run all API tests and apply the migration locally**

Run: `npm test -w @app/api && npm run bd:local -w @app/api`
Expected: PASS (80 + 1); en local, «Migrations applied: 0002_examen_cuentas.sql», y `SELECT COUNT(*) FROM setups` sigue en 35.988.

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): migración 0002 (examen, estado de sesión, preferencias) y códigos nuevos"
```

---

### Task 3: API — invitado frente a registrado, y `/yo`

**Files:**
- Create: `api/src/acceso.ts`, `api/src/yo.ts`
- Modify: `api/src/sesiones.ts`, `api/src/respuestas.ts`, `api/src/app.ts`, `api/test/ayudas.ts`
- Test: `api/test/invitado.test.ts`, `api/test/yo.test.ts`

**Interfaces:**
- Consumes: `Usuario { id; anonimo }` (auth.ts).
- Produces:
  - `MAX_INVITADO = 15`;
  - `contarRespondidas(db, usuarioId): Promise<number>`;
  - `exigirRegistrado(usuario): void`, que lanza 403 `solo_registrados`;
  - `tamanoPermitido(peticion: PeticionSesionValida, usuario, respondidas): number`, que lanza 403 `solo_registrados` o `limite_invitado`, o devuelve el tamaño recortado;
  - `GET /api/yo` → `{ id, anonimo, respondidos, mayorEdad }`; `PUT /api/yo` `{ mayorEdad: true }` → 204 (solo registrados).
  - **En las pruebas,** `token()` pasa a usar por defecto `proveedor: "google.com"` (registrado); las pruebas del invitado piden `proveedor: "anonymous"`.

- [ ] **Step 1: Write the failing tests**

```ts
// api/test/invitado.test.ts
const invitado = () => token({ proveedor: "anonymous" });
it.each([
  [{ nivel: 2 }], [{ tipo: "examen", tamano: 30 }], [{ filtros: { dificultades: ["dificil"] } }],
  [{ filtros: { activos: ["xauusd", "eurusd"] } }], [{ filtros: { tendencias: ["alcista"] } }], [{ filtros: { estrategias: ["rebote_rsi"] } }],
])("el invitado no puede %j → 403 solo_registrados", async (extra) => {
  const r = await pedir("POST", "/api/sesiones", { token: await invitado(), cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 10, ...extra } });
  expect(r.status).toBe(403);
  expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
});
it("el tamaño se recorta a lo que le queda y a los 15 se corta, también en respuestas", async () => {
  await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(i + 1)));
  const t = await invitado();
  const a = await nuevaSesion(t, { tamano: 12 });
  const b = await nuevaSesion(t, { tamano: 12 });   // abierta antes de responder nada: aún le quedan 15
  for (const s of a.setups) await responder(t, a.id, s, "entraria");
  expect((await nuevaSesion(t, { tamano: 12 })).setups).toHaveLength(3);
  for (const s of b.setups.slice(0, 3)) expect((await responder(t, b.id, s, "dudo")).status).toBe(201);
  const r16 = await responder(t, b.id, b.setups[3], "dudo");
  expect(r16.status).toBe(403);
  expect(await r16.json()).toMatchObject({ codigo: "limite_invitado" });
  const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 5 } });
  expect(await r.json()).toMatchObject({ codigo: "limite_invitado" });
});
```

```ts
// api/test/yo.test.ts
it("/yo cuenta las respuestas y la edad; PUT /yo solo para registrados", async () => {
  const t = await token();
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ anonimo: false, respondidos: 0, mayorEdad: false });
  expect((await pedir("PUT", "/api/yo", { token: t, cuerpo: { mayorEdad: true } })).status).toBe(204);
  expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ mayorEdad: true });
  const r = await pedir("PUT", "/api/yo", { token: await token({ proveedor: "anonymous" }), cuerpo: { mayorEdad: true } });
  expect(r.status).toBe(403);
});
```

(`responder(t, sesion, setup, decision)` es una ayuda nueva de `ayudas.ts` que hace el `POST /api/respuestas`.)

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/api -- invitado yo`
Expected: FAIL (hoy el invitado puede todo y `/yo` no trae `respondidos`).

- [ ] **Step 3: Implement.**
  - `crearSesion` llama a `tamanoPermitido` antes de elegir.
  - `responder` comprueba, solo si `usuario.anonimo`, que `contarRespondidas < 15`, antes de leer R2.
  - `/yo` pasa a `yo.ts` (`datosYo` y `confirmarEdad`), con sus rutas en `app.ts`.
  - Cambia el valor por defecto de `token()` y ajusta las pruebas antiguas que suponían un usuario anónimo (alta y auth).

- [ ] **Step 4: Run**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS; sin errores de tipos.

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): invitado limitado (15 setups, nivel 1, filtros básicos) y /yo con respondidos y edad"
```

---

### Task 4: API — examen: crear, responder sin resultado, cerrar y revisión

**Files:**
- Create: `api/src/examenes.ts`
- Modify: `api/src/sesiones.ts`, `api/src/respuestas.ts`, `api/src/app.ts`
- Test: `api/test/examen.test.ts`

**Interfaces:**
- Consumes: `construirRevision`, `percentil`, `DecisionRevelada` y `RevisionExamen` (núcleo, tarea 1); `exigirRegistrado` (tarea 3).
- Produces:
  - **`PeticionSesion`:** unión con `tipo: "entrenamiento"` (tamaño de 1 a 50) y `tipo: "examen"` (tamaño 30, 60 o 100).
  - **`elegirNoVistos(db, usuarioId, filtros, tamano, inicio): Promise<string[]>`:** recorre hasta `MAX_TRAMOS_EXAMEN = 6` tramos de `VENTANA` y se queda solo con los no respondidos.
  - **`decisionesDeSesion(db, sesionId): Promise<DecisionRevelada[]>`:** une respuestas y setups, ordenadas por `id`.
  - **`cerrarExamen(db, sesion): Promise<RevisionExamen>`:**
    - guarda `estado='terminada'`, `terminada`, `completa`, `revision` (JSON) y `ventaja` (la de la revisión);
    - suma 1 a `usuarios.progreso_version`;
    - es idempotente.
  - **`posicionDe(db, sesion, revision): Promise<{ percentil: number | null; comparables: number }>`:** cuenta los exámenes completos del mismo nivel y tamaño, sin contar este, con `COUNT(*) FILTER (WHERE …)`.
  - **Rutas:**
    - `POST /api/sesiones/:id/terminar` y `GET /api/sesiones/:id/revision` → `RevisionExamen & { posicion }`;
    - `GET /api/sesiones/actual` → `{ id, nivel, tamano, filtros, setups, respondidos: string[] }` o 204.

- [ ] **Step 1: Write the failing tests**

```ts
// api/test/examen.test.ts
it("crea un examen solo con setups no vistos y responde sin resultado", async () => {
  await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 1)));
  const t = await token();
  const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
  expect(e.setups).toHaveLength(30);
  const r = await responder(t, e.id, e.setups[0], "entraria");
  expect(r.status).toBe(201);
  expect(await r.json()).toEqual({ ok: true });
  const antes = await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[1]}/antes`, { token: t });
  expect(JSON.stringify(await antes.json())).not.toMatch(/"(compra|venta)":\{|"toca"/);
});
it("sin setups suficientes: 422 con disponibles y no queda ningún examen abierto", async () => {
  await sembrarCompletos(Array.from({ length: 10 }, (_, i) => fila(i + 1, { activo: "eurusd" })));
  const t = await token();
  const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 30, filtros: { activos: ["eurusd"] } } });
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({ codigo: "sin_setups", disponibles: 10 });
  expect((await pedir("GET", "/api/sesiones/actual", { token: t })).status).toBe(204);
});
it("un solo examen abierto; al responder el último se cierra solo; terminar es idempotente", async () => {
  await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 1)));
  const t = await token();
  const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
  const otro = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen", nivel: 1, tamano: 30 } });
  expect(await otro.json()).toMatchObject({ codigo: "examen_abierto" });
  for (const s of e.setups) await responder(t, e.id, s, "entraria");
  const r1 = await (await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).json();
  const r2 = await (await pedir("GET", `/api/sesiones/${e.id}/revision`, { token: t })).json();
  expect(r1).toMatchObject({ respondidas: 30, completa: true, posicion: { percentil: null, comparables: 0 } });
  expect(r2.veredicto).toEqual(r1.veredicto);
  const tarde = await responder(t, e.id, e.setups[0], "no_entraria");
  expect(tarde.status).toBe(409);
});
it("«Terminar ahora» con 5 respuestas: incompleto y datos insuficientes; responder después → examen_cerrado", async () => {
  await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 1)));
  const t = await token();
  const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
  for (const s of e.setups.slice(0, 5)) await responder(t, e.id, s, "dudo");
  const rev = await (await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t })).json();
  expect(rev).toMatchObject({ respondidas: 5, completa: false, veredicto: { estado: "datos_insuficientes" } });
  const r = await responder(t, e.id, e.setups[6], "dudo");
  expect(await r.json()).toMatchObject({ codigo: "examen_cerrado" });
});
it("posición con 50 exámenes comparables y aislamiento entre usuarios", async () => {
  // 50 filas de examen completo del mismo nivel y tamaño, con ventajas 0,01…0,50, insertadas directamente en D1
  const rev = await terminarExamenConVentaja(0.255);   // ayuda: crea, responde y cierra un examen de 30
  expect(rev.posicion).toEqual({ percentil: 51, comparables: 50 });
  const ajeno = await pedir("GET", `/api/sesiones/${rev.id}/revision`, { token: await token() });
  expect(ajeno.status).toBe(404);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/api -- examen`
Expected: FAIL (el esquema rechaza `tipo: "examen"`).

- [ ] **Step 3: Implement.** Añade a `ayudas.ts` la ayuda `terminarExamenConVentaja(v)` (inserta 50 exámenes comparables y cierra uno propio con ventaja `v`).
  - En el examen, `crearSesion` no inserta nada si faltan setups: da 422 con `disponibles`.
  - Guarda `tamano` en todas las sesiones.
  - `responder` distingue por `sesiones.tipo`:
    - en examen, si `estado = 'terminada'`, 409 `examen_cerrado`;
    - guarda y responde `{ ok: true }` sin leer el «después» de R2, con `r_compra` y `r_venta` leídos del fichero del «después» solo para guardarlos;
    - si con esta ya están todas, llama a `cerrarExamen`.
  - `datosDeSesion` devuelve además `tipo` y `estado`.

- [ ] **Step 4: Run**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): examen de 30/60/100 sin resultados, cierre, revisión y posición"
```

---

### Task 5: API — repaso, historial y decisiones para el progreso

**Files:**
- Create: `api/src/progreso.ts`
- Modify: `api/src/examenes.ts`, `api/src/app.ts`
- Test: `api/test/progreso.test.ts`

**Interfaces:**
- Consumes: `decisionesDeSesion` y `exigirRegistrado`.
- Produces:
  - **`GET /api/sesiones/:id/setups/:setup/resultado`** → `SetupDespues & { direccion }`, solo si la sesión es un examen cerrado, o un Entrenamiento con ese setup respondido. Si no, 404 `no_encontrado`, sin decir por qué.
  - **`GET /api/examenes?antes=<ISO>`** → hasta 20 exámenes por `creada DESC`. Cada uno trae `{ id, creada, nivel, tamano, estado, completa, respondidas, veredicto: { estado, ventaja, p } | null }`.
  - **`GET /api/progreso/decisiones?desde=<id>`** → `{ decisiones: DecisionRevelada[], siguiente: number | null, version: number }`:
    - solo las reveladas (de Entrenamiento o de exámenes terminados);
    - solo la primera por setup (`r.id = (SELECT MIN(id) FROM respuestas WHERE usuario = r.usuario AND setup = r.setup)`);
    - páginas de 1.000;
    - `version` = `usuarios.progreso_version`.

- [ ] **Step 1: Write the failing tests**

```ts
// api/test/progreso.test.ts
it("resultado del repaso: no con el examen abierto; sí cerrado; en Entrenamiento solo lo respondido", async () => {
  await sembrarCompletos(Array.from({ length: 80 }, (_, i) => fila(i + 1)));
  const t = await token();
  const e = await nuevaSesion(t, { tipo: "examen", tamano: 30 });
  await responder(t, e.id, e.setups[0], "entraria");
  expect((await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[0]}/resultado`, { token: t })).status).toBe(404);
  await pedir("POST", `/api/sesiones/${e.id}/terminar`, { token: t });
  const r = await pedir("GET", `/api/sesiones/${e.id}/setups/${e.setups[0]}/resultado`, { token: t });
  expect(await r.json()).toMatchObject({ compra: { r: 1.17 }, direccion: "compra" });
  const s = await nuevaSesion(t, { tamano: 2 });
  expect((await pedir("GET", `/api/sesiones/${s.id}/setups/${s.setups[0]}/resultado`, { token: t })).status).toBe(404);
});
it("decisiones: solo reveladas, la primera por setup, por páginas y con versión", async () => {
  // entrenamiento con 3 respuestas (una repite setup en otra sesión) + examen abierto con 1 respuesta
  const { decisiones, siguiente, version } = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: t })).json();
  expect(decisiones.map((d: DecisionRevelada) => d.setup)).toEqual([sA, sB]);   // sin el del examen abierto ni el repetido
  expect(decisiones[0]).toMatchObject({ nivel: 1, direccion: "compra", categorias: { activo: "xauusd", dificultad: "facil" } });
  expect(siguiente).toBeNull();
  expect(version).toBe(0);
  // al cerrar el examen, la versión sube y su decisión aparece
});
it("historial de exámenes de 20 en 20 y solo para registrados", async () => {
  expect((await pedir("GET", "/api/examenes", { token: await token({ proveedor: "anonymous" }) })).status).toBe(403);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/api -- progreso`
Expected: FAIL (404 en las rutas nuevas).

- [ ] **Step 3: Implement** `verResultado`, `historialExamenes` y `decisionesReveladas`, con sus rutas.

- [ ] **Step 4: Run**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): repaso de examen, historial y decisiones reveladas para el progreso"
```

---

### Task 6: API — preferencias en la cuenta, fusión y borrado

**Files:**
- Create: `api/src/cuenta.ts`
- Modify: `api/src/yo.ts`, `api/src/app.ts`
- Test: `api/test/cuenta.test.ts`

**Interfaces:**
- Consumes: `verificarToken(token, proyecto, claves)` (auth.ts) y `Dependencias.claves`.
- Produces:
  - **`GET /api/yo/preferencias`** → `{ preferencias: string | null }`.
  - **`PUT /api/yo/preferencias`** `{ preferencias: string }` → 204. Da 400 `peticion` si pasa de 8.192 caracteres o no es un objeto JSON. Solo registrados.
  - **`POST /api/cuenta/fusionar`** `{ paseInvitado }` → `{ movidas }`. Da 400 `pase_invitado` si el pase no es válido, no es anónimo, es del propio usuario o no tiene alta. En un `batch`:
    1. mueve las respuestas del invitado, salvo las de setups que la cuenta ya tiene;
    2. borra las sobrantes;
    3. mueve sus sesiones;
    4. suma 1 a `progreso_version`;
    5. borra al invitado.
  - **`DELETE /api/cuenta`** → 204. En un `batch` borra `respuestas`, `sesion_setups` (de sus sesiones), `sesiones` y `usuarios`.

- [ ] **Step 1: Write the failing tests**

```ts
// api/test/cuenta.test.ts
it("preferencias: hasta 8 KB, objeto JSON, solo registrados", async () => {
  const t = await token();
  expect(await (await pedir("GET", "/api/yo/preferencias", { token: t })).json()).toEqual({ preferencias: null });
  expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: '{"modo":"claro"}' } })).status).toBe(204);
  expect(await (await pedir("GET", "/api/yo/preferencias", { token: t })).json()).toEqual({ preferencias: '{"modo":"claro"}' });
  expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: "x".repeat(8193) } })).status).toBe(400);
  expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: "[1]" } })).status).toBe(400);
});
it("fusión: la primera respuesta gana, las sesiones se mueven y el invitado desaparece", async () => {
  await sembrarCompletos(Array.from({ length: 20 }, (_, i) => fila(i + 1)));
  const cuenta = await token();
  const inv = await token({ proveedor: "anonymous" });
  const sc = await nuevaSesion(cuenta, { tamano: 2 });
  await responder(cuenta, sc.id, sc.setups[0], "entraria");
  const si = await nuevaSesion(inv, { tamano: 5 });
  // el invitado responde el mismo setup (sc.setups[0]) y otro distinto
  const r = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
  expect(await r.json()).toEqual({ movidas: 1 });
  expect((await pedir("GET", "/api/yo", { token: inv })).status).toBe(403);   // sin_alta: ya no existe
  expect(await (await pedir("GET", "/api/yo", { token: cuenta })).json()).toMatchObject({ respondidos: 2 });
});
it("fusión rechazada: pase de registrado, del propio usuario o alterado → 400 pase_invitado", async () => { /* tres casos */ });
it("borrar: se va todo lo del usuario y nada de otro", async () => {
  // dos usuarios con sesiones y respuestas; DELETE con el primero → 204; el segundo conserva todo
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/api -- cuenta`
Expected: FAIL (404).

- [ ] **Step 3: Implement** `leerPreferenciasCuenta`, `guardarPreferenciasCuenta`, `fusionar` y `borrarCuenta`, con sus rutas. El `batch` de D1 es atómico.

- [ ] **Step 4: Run**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): preferencias en la cuenta, fusión de invitado y borrado de la cuenta"
```

---

### Task 7: API — Google de mentira ampliado y reenvío de `/__/auth/*`

**Files:**
- Modify: `api/src/indice-local.ts`, `api/src/app.ts` (`Dependencias.fetchExterno?`), `api/wrangler.local.jsonc` (`run_worker_first: ["/api/*", "/__/auth/*"]`), `app/public/_headers` (`frame-src 'self' https://challenges.cloudflare.com`)
- Create: `api/src/proxy-auth.ts`
- Test: `api/test/proxy-auth.test.ts`, `api/test/entradas.test.ts` (ampliar)

**Interfaces:**
- Produces:
  - **`reenviarAuth(request, env, fetchExterno): Promise<Response>`:** `GET` y `POST` a `https://${env.FIREBASE_PROYECTO}.firebaseapp.com${ruta}${búsqueda}`. Solo copia las cabeceras `Accept`, `Accept-Language`, `Content-Type` y `User-Agent`; nunca `Cookie` ni `Authorization`. `crearApp` la llama antes que al enrutador de `/api/`.
  - **Solo local:**
    - `POST /api/dev/token { sub, proveedor?: "anonymous" | "google.com" | "password", email? }`;
    - `POST /api/dev/cuenta { accion: "vincular" | "entrar" | "olvidar", email, sub? }` → `{ sub, existente }`. Guarda el emparejamiento email → sub en R2 local, bajo `dev-cuentas/<sha256(email)>`.

- [ ] **Step 1: Write the failing tests**

```ts
// api/test/proxy-auth.test.ts
it("reenvía /__/auth/* a firebaseapp.com sin cookies ni pases", async () => {
  const vistos: Request[] = [];
  const app = crearApp({ claves: clavesPrueba, verificarTurnstile: turnstilePrueba,
    fetchExterno: async (r) => { vistos.push(r as Request); return new Response("ok", { status: 200 }); } });
  const r = await pedir("GET", "/__/auth/handler?apiKey=x", { cabeceras: { Cookie: "a=b", Authorization: "Bearer y" } }, app);
  expect(r.status).toBe(200);
  expect(vistos[0].url).toBe(`https://${env.FIREBASE_PROYECTO}.firebaseapp.com/__/auth/handler?apiKey=x`);
  expect(vistos[0].headers.get("Cookie")).toBeNull();
  expect(vistos[0].headers.get("Authorization")).toBeNull();
});
```

```ts
// api/test/entradas.test.ts (añadir)
it("producción no contiene el acceso local de cuentas (dev/cuenta)", () => {
  expect(fuenteProduccion).not.toContain("dev/cuenta");
});
```

(`pedir` gana la opción `cabeceras`.)

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/api -- proxy-auth entradas`
Expected: FAIL.

- [ ] **Step 3: Implement** `reenviarAuth` y las ampliaciones de `indice-local.ts`. El pase lleva `firebase.sign_in_provider = proveedor` y, si hay email, la reclamación `email`.

- [ ] **Step 4: Run**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api app/public/_headers && git commit -m "feat(api): reenvío de /__/auth para Firebase y Google de mentira con registro y cuentas por email"
```

---

### Task 8: App — cliente, acceso y estado de la cuenta

**Files:**
- Modify: `app/src/api/tipos.ts`, `app/src/api/cliente.ts`, `app/src/acceso/acceso.ts`, `app/src/acceso/local.ts`, `app/src/acceso/firebase.ts`, `app/src/cuenta/Cuenta.tsx`, `app/src/test/renderizar.tsx`
- Test: `app/src/api/cliente.test.ts`, `app/src/acceso/local.test.ts`, `app/src/acceso/firebase.test.ts` (nuevo), `app/src/cuenta/Cuenta.test.tsx`

**Interfaces:**
- Consumes: las rutas de las tareas 3 a 7; los tipos del núcleo `RevisionExamen` y `DecisionRevelada`.
- Produces:
  - **`tipos.ts`:**
    - `Yo { id; anonimo; respondidos; mayorEdad }`;
    - `PeticionSesion.tipo: "entrenamiento" | "examen"`;
    - `RespuestaApi = ResultadoSetup | { ok: true }`;
    - `Posicion { percentil: number | null; comparables: number }`;
    - `RevisionConPosicion = RevisionExamen & { posicion: Posicion }`;
    - `ExamenActual { id; nivel; tamano; filtros; setups: string[]; respondidos: string[] }`;
    - `FilaExamen` (como la API) y `PaginaDecisiones { decisiones: DecisionRevelada[]; siguiente: number | null; version: number }`.
  - **`Cliente`** gana:
    - `confirmarEdad()`;
    - `terminarExamen(sesion)`, `revision(sesion)`, `resultado(sesion, setup)`, `examenActual(): Promise<ExamenActual | null>` y `examenes(antes?)`;
    - `decisiones(desde)`;
    - `preferencias(): Promise<string | null>` y `guardarPreferencias(json)`;
    - `fusionar(paseInvitado): Promise<{ movidas: number }>` y `borrarCuenta()`;
    - `responder(…)` pasa a devolver `RespuestaApi`.
  - **`Acceso`** gana:
    - `datos(): { anonimo: boolean; email: string | null; nombre: string | null }`;
    - `registrarConGoogle(): Promise<ResultadoRegistro>`;
    - `enviarEnlaceEmail(email): Promise<ResultadoRegistro | null>`: `null` si se mandó un correo de verdad (Firebase); en local se completa al instante;
    - `completarEnlaceEmail(url, email): Promise<ResultadoRegistro>`;
    - `cerrarSesion()` y `borrarAcceso()`.
    - Con `type ResultadoRegistro = { tipo: "vinculada" } | { tipo: "existente"; paseInvitado: string }`.
  - **Local:** el email de «Google» sale de `localStorage["acceso-local-google"]`, o por defecto `google@prueba.local`. `vincular` o `entrar` en `/api/dev/cuenta` decide `vinculada` o `existente`.
  - **Firebase:**
    - `linkWithPopup(GoogleAuthProvider)`; ante `auth/credential-already-in-use`, `credentialFromError`, luego `getIdToken(anónimo)` y `signInWithCredential` → `existente`;
    - `auth/popup-closed-by-user` y `auth/cancelled-popup-request` se relanzan como `ErrorCancelado`;
    - el enlace por email con `sendSignInLinkToEmail` (`url: origin + "/acceso/email"`, `handleCodeInApp: true`) y el email guardado en `localStorage["email-para-enlace"]`.
  - **`useCuenta(): ValorCuenta`**, con:
    - `estado: { anonimo; email; nombre; respondidos; mayorEdad }`;
    - `refrescar()`;
    - `registrar(m: "google" | { email: string }): Promise<"hecho" | "enlace_enviado">`, que tras `existente` llama a `fusionar` y confirma la edad;
    - `completarEnlace(url)`, `cerrarSesion()` y `borrar()`.
  - **`renderizar`:** por defecto `yo` devuelve un registrado (`anonimo: false, respondidos: 0, mayorEdad: true`). Acepta `{ acceso?: Partial<Acceso> }`.

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/cuenta/Cuenta.test.tsx (añadir)
it("registrar con Google: si la cuenta ya existía, fusiona con el pase del invitado y confirma la edad", async () => {
  const fusionar = vi.fn(async () => ({ movidas: 3 }));
  const confirmarEdad = vi.fn(async () => {});
  const { resultado } = renderizarCuenta({
    acceso: { registrarConGoogle: async () => ({ tipo: "existente", paseInvitado: "pase-inv" }) },
    cliente: { fusionar, confirmarEdad, yo: async () => ({ id: "u", anonimo: false, respondidos: 7, mayorEdad: false }) },
  });
  await act(() => resultado.current.registrar("google"));
  expect(fusionar).toHaveBeenCalledWith("pase-inv");
  expect(confirmarEdad).toHaveBeenCalled();
  expect(resultado.current.estado).toMatchObject({ anonimo: false, respondidos: 7 });
});
it("registro cancelado: sigue como invitado y no lanza", async () => {
  const { resultado } = renderizarCuenta({ acceso: { registrarConGoogle: async () => { throw new ErrorCancelado(); } } });
  await act(() => resultado.current.registrar("google"));
  expect(resultado.current.estado.anonimo).toBe(true);
});
```

```ts
// app/src/acceso/firebase.test.ts
vi.mock("firebase/auth", () => ({ /* getAuth, linkWithPopup, signInWithCredential, GoogleAuthProvider… simulados */ }));
it("credential-already-in-use → entra en la cuenta existente y devuelve el pase del invitado", async () => {
  linkWithPopup.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "auth/credential-already-in-use" }));
  const r = await crearAccesoFirebase().registrarConGoogle();
  expect(r).toEqual({ tipo: "existente", paseInvitado: "pase-anonimo" });
  expect(signInWithCredential).toHaveBeenCalled();
});
it("popup cerrado → ErrorCancelado", async () => { /* … */ });
```

```ts
// app/src/api/cliente.test.ts (añadir)
it("examenActual: 204 → null; fusionar manda el pase del invitado en el cuerpo, nunca en la dirección", async () => { /* … */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- Cuenta firebase cliente local`
Expected: FAIL.

- [ ] **Step 3: Implement.** `ErrorCancelado` vive en `acceso/acceso.ts`. `ProveedorCuenta` guarda `Yo` en su estado y lo expone con `useCuenta`; `useCliente` sigue igual.

- [ ] **Step 4: Run all app tests**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS (las pruebas antiguas siguen verdes con el registrado por defecto).

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): cliente y acceso con registro, entrada, fusión y borrado; estado de la cuenta"
```

---

### Task 9: App — barra de navegación, Perfil y rutas nuevas

**Files:**
- Create: `app/src/componentes/BarraNavegacion.tsx`, `app/src/pantallas/Perfil.tsx`
- Modify: `app/src/App.tsx`, `app/src/pantallas/Marco.tsx`, `app/src/navegacion.ts`, `app/src/pantallas/Inicio.tsx` (quita los enlaces a Ajustes y Legal), `app/src/textos.ts`
- Test: `app/src/navegacion.test.ts`, `app/src/pantallas/Marco.test.tsx`, `app/src/pantallas/Perfil.test.tsx`

**Interfaces:**
- Consumes: `useCuenta()` (tarea 8).
- Produces:
  - **Rutas:** `/bienvenida`, `/perfil`, `/progreso`, `/examenes`, `/examenes/:id`, `/examenes/:id/:setup` y `/acceso/email`. Las pantallas que aún no existen muestran un marcador temporal, que las tareas 10, 13 y 14 sustituyen.
  - **`destinoVolver(ruta, hayHistoria)`:**
    - `/`, `/entrenar`, `/perfil`, `/bienvenida` y `/sesion/resumen` → `null`;
    - `/ajustes`, `/legal`, `/progreso` y `/examenes` → `hayHistoria ? -1 : "/perfil"`;
    - `/examenes/:id` → `"/examenes"`;
    - `/examenes/:id/:setup` → `"/examenes/:id"`;
    - el resto → `"/"`.
  - **`BarraNavegacion`:** `nav` con `aria-label="Principal"` y tres enlaces, Inicio (`/`), Entrenar (`/entrenar`) y Perfil (`/perfil`), con `aria-current="page"` en el activo.
    - En el móvil va fija abajo, con `pb-[env(safe-area-inset-bottom)]`, y el contenido gana el hueco; en el ordenador va en la cabecera.
    - No sale en `/bienvenida` ni en `/acceso/email`.
  - **`Perfil`:**
    - arriba, la cuenta (`estado.email ?? estado.nombre`) o el aviso de invitado con el contador y «Crea tu cuenta gratis»;
    - enlaces a Progreso, Historial de exámenes, Ajustes y Legal (con candado en los dos primeros para el invitado);
    - «Cerrar sesión» (solo registrados) y «Borrar mi cuenta» o «Borrar mis datos».

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/navegacion.test.ts (añadir)
it.each([
  ["/perfil", true, null], ["/progreso", false, "/perfil"], ["/progreso", true, -1],
  ["/examenes/abc", true, "/examenes"], ["/examenes/abc/aaaaaaaaaaa2", true, "/examenes/abc"],
])("destinoVolver(%s, %s) → %s", (ruta, historia, destino) => expect(destinoVolver(ruta, historia)).toBe(destino));
```

```ts
// app/src/pantallas/Marco.test.tsx (añadir)
it("barra con Inicio, Entrenar y Perfil; marca la actual; no sale en la bienvenida", async () => {
  renderizar("/entrenar");
  const barra = await screen.findByRole("navigation", { name: "Principal" });
  expect(within(barra).getByRole("link", { name: "Entrenar" })).toHaveAttribute("aria-current", "page");
  cleanup();
  renderizar("/bienvenida");
  await screen.findByRole("heading", { level: 1 });
  expect(screen.queryByRole("navigation", { name: "Principal" })).not.toBeInTheDocument();
});
```

```ts
// app/src/pantallas/Perfil.test.tsx
it("invitado: contador, «Crea tu cuenta gratis» y candado en Progreso; sin «Cerrar sesión»", async () => {
  renderizar("/perfil", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 6, mayorEdad: false }) } });
  expect(await screen.findByText("Te quedan 9 de 15 setups de prueba")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Progreso/ })).toHaveAccessibleDescription(/Regístrate/);
  expect(screen.queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- navegacion Marco Perfil`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above. La rueda de Ajustes de la cabecera desaparece: Ajustes está en Perfil.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): barra Inicio · Entrenar · Perfil, pantalla Perfil y rutas nuevas"
```

---

### Task 10: App — bienvenida, panel de registro, enlace por email y preferencias en la cuenta

**Files:**
- Create: `app/src/pantallas/Bienvenida.tsx`, `app/src/cuenta/PanelRegistro.tsx` (con `ProveedorRegistro` y `useRegistro`), `app/src/pantallas/AccesoEmail.tsx`, `app/src/cuenta/SincronizarPreferencias.tsx`
- Modify: `app/src/App.tsx` (redirección a la bienvenida), `app/src/main.tsx`, `app/src/test/renderizar.tsx` (proveedores nuevos), `app/src/textos.ts`
- Test: `app/src/pantallas/Bienvenida.test.tsx`, `app/src/cuenta/PanelRegistro.test.tsx`, `app/src/cuenta/SincronizarPreferencias.test.tsx`

**Interfaces:**
- Consumes: `useCuenta()` y `usePreferencias()`.
- Produces:
  - **La bienvenida se ha visto** si `localStorage["bienvenida-vista"] === "1"`. Se marca al elegir invitado o al registrarse, y se borra al cerrar sesión o al borrar la cuenta. En `/`, sin marcar → `Navigate` a `/bienvenida`.
  - **`useRegistro(): { abrir(modo: "crear" | "entrar", motivo?: string): void }`.** El panel (Dialog de Radix) lleva:
    - la casilla obligatoria «Tengo 18 años o más», que deja los botones desactivados hasta marcarla;
    - «Continuar con Google»;
    - «Continuar con email», con su campo de email;
    - el motivo arriba, por ejemplo «Regístrate gratis para usar el nivel 2».
  - **Al terminar:**
    - `"hecho"` → aviso «Cuenta creada», o «Has entrado en tu cuenta» si hubo fusión;
    - `"enlace_enviado"` → «Te hemos enviado un enlace a {email}».
  - **`/acceso/email`:** llama a `completarEnlace(location.href)` y lleva a `/`.
  - **`SincronizarPreferencias`** (solo registrados):
    - al entrar: `preferencias()` → si hay, `leerPreferencias` sobre ese texto y `cambiar` con todo; si no, sube las locales;
    - después, cada cambio → `guardarPreferencias` a los 2.000 ms del último cambio.

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/pantallas/Bienvenida.test.tsx
it("la primera vez, / lleva a la bienvenida; «Entrar sin cuenta» la marca y vuelve a Inicio", async () => {
  const { router } = renderizar("/");
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
  expect(screen.getByText("15 setups de prueba · nivel 1 · filtros básicos")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  expect(localStorage.getItem("bienvenida-vista")).toBe("1");
});
```

```ts
// app/src/cuenta/PanelRegistro.test.tsx
it("sin la casilla de edad no se puede continuar; con ella, registra con Google", async () => {
  const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
  renderizar("/bienvenida", { acceso: { registrarConGoogle } });
  await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));   // el de la tarjeta abre el panel
  const google = within(await screen.findByRole("dialog")).getByRole("button", { name: "Continuar con Google" });
  expect(google).toBeDisabled();
  await userEvent.click(screen.getByRole("checkbox", { name: "Tengo 18 años o más" }));
  await userEvent.click(google);
  expect(registrarConGoogle).toHaveBeenCalled();
  expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
});
```

```ts
// app/src/cuenta/SincronizarPreferencias.test.tsx
it("al entrar aplica las preferencias de la cuenta; si no hay, sube las del dispositivo", async () => { /* dos casos */ });
it("un cambio se guarda en la cuenta a los 2 s", async () => { /* vi.useFakeTimers; cambiar({ modo: "claro" }); avanzar 2.000 ms; guardarPreferencias con modo claro */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- Bienvenida PanelRegistro SincronizarPreferencias`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above. Las pruebas antiguas que abren `/` marcan `bienvenida-vista` en `renderizar`, salvo que la prueba pida `{ bienvenida: true }`.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): bienvenida, panel de registro con edad, enlace por email y preferencias en la cuenta"
```

---

### Task 11: App — candados y contador del invitado

**Files:**
- Create: `app/src/componentes/Candado.tsx`, `app/src/cuenta/ContadorInvitado.tsx`
- Modify: `app/src/pantallas/Entrenar.tsx`, `app/src/graficos/MenuIndicadores.tsx`, `app/src/pantallas/Ejercicio.tsx`, `app/src/pantallas/Marco.tsx`, `app/src/textos.ts`
- Test: `app/src/pantallas/Entrenar.test.tsx`, `app/src/graficos/componentes.test.tsx`, `app/src/pantallas/Ejercicio.test.tsx`

**Interfaces:**
- Consumes: `useCuenta().estado` y `useRegistro().abrir`.
- Produces:
  - **`Candado({ motivo, children })`:** envuelve un control bloqueado. Muestra 🔒, le pone `aria-describedby` con «Regístrate gratis para desbloquear» y, al pulsarlo, abre `abrir("crear", motivo)`.
  - **En Entrenar, para el invitado:**
    - el nivel 2 y los filtros avanzados, con candado;
    - activo, estilo y dificultad en modo de una sola opción (elegir otra sustituye a la anterior);
    - «Difícil» con candado;
    - el contador «Te quedan N de 15 setups de prueba».
  - **Límite alcanzado:** con 15 o más, o tras un 403 `limite_invitado`, Entrenar y Ejercicio muestran el estado vacío «Has usado tus 15 setups de prueba» con «Crea tu cuenta gratis».
  - **`ContadorInvitado`:** dentro del proveedor del motor, llama a `refrescar()` cada vez que llega un resultado (`motor.alLlegar`), solo si es invitado.

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/pantallas/Entrenar.test.tsx (añadir)
const comoInvitado = (respondidos = 0) => ({ cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos, mayorEdad: false }) } });
it("invitado: nivel 2 y filtros avanzados con candado, dificultad sin «Difícil» y contador", async () => {
  renderizar("/entrenar", comoInvitado(6));
  expect(await screen.findByText("Te quedan 9 de 15 setups de prueba")).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: /Dirección/ })).toHaveAccessibleDescription(/Regístrate gratis/);
  await userEvent.click(screen.getByRole("radio", { name: /Dirección/ }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Regístrate gratis para usar el nivel 2");
});
it("invitado: elegir otro activo sustituye al anterior (una opción por filtro)", async () => { /* … */ });
it("invitado con 15: «Has usado tus 15 setups de prueba» en vez de «Empezar»", async () => {
  renderizar("/entrenar", comoInvitado(15));
  expect(await screen.findByRole("heading", { name: "Has usado tus 15 setups de prueba" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Empezar/ })).not.toBeInTheDocument();
});
```

```ts
// app/src/graficos/componentes.test.tsx (añadir)
it("invitado: «+ Indicador» con candado", async () => { /* MenuIndicadores con bloqueado */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- Entrenar componentes Ejercicio`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above. `MenuIndicadores` recibe `bloqueado?: boolean`.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): candados, filtros de una opción y contador de 15 setups para el invitado"
```

---

### Task 12: App — modo examen: Entrenar, motor, ejercicio y «Continuar examen»

**Files:**
- Modify: `app/src/preferencias.ts` (`modoSesion: "entrenamiento" | "examen"`, `tamanoExamen: 30 | 60 | 100`), `app/src/sesion/tipos.ts` (`SesionGuardada.tipo`), `app/src/sesion/motor.ts`, `app/src/pantallas/Entrenar.tsx`, `app/src/pantallas/Ejercicio.tsx`, `app/src/pantallas/Inicio.tsx`, `app/src/textos.ts`
- Test: `app/src/sesion/motor.test.ts`, `app/src/preferencias.test.ts`, `app/src/pantallas/Entrenar.test.tsx`, `app/src/pantallas/Ejercicio.test.tsx`, `app/src/pantallas/Inicio.test.tsx`

**Interfaces:**
- Consumes: `Cliente.crearSesion` (tipo examen), `responder` (`{ ok: true }`), `terminarExamen` y `examenActual` (tarea 8).
- Produces:
  - **`SesionGuardada.tipo: "entrenamiento" | "examen"`:** lo leído sin `tipo` vale `"entrenamiento"`.
  - **Motor:**
    - `empezar({ tipo, nivel, tamano, filtros })`;
    - `continuarExamen(e: ExamenActual): Promise<void>`: rehace la sesión con `indice` en el primer setup sin responder;
    - `terminarExamen(): Promise<string>`: espera a que la cola de esa sesión se vacíe, llama a `cliente.terminarExamen`, descarta la sesión local y devuelve su id. Si no hay conexión, lanza el `ErrorApi`.
    - En examen, la respuesta `{ ok: true }` deja la respuesta `enviada` sin `resultado`.
  - **Entrenar:** `ControlSegmentado` «Modo», con Entrenamiento y Examen (Examen con candado para el invitado); tamaños 10/20/50 o 30/60/100.
  - **Ejercicio en examen:**
    - al decidir, `responder` y después `siguiente`;
    - sin tarjeta de resultado;
    - cabecera «Examen · N / T» y botón «Terminar ahora», con un diálogo de confirmación;
    - al acabar el último, o tras confirmar, `terminarExamen()` y `navigate("/examenes/:id")`.
  - **Inicio:** «Continuar examen (N / T)» si la sesión local es un examen en curso. Si no hay sesión local y el usuario está registrado, pregunta `examenActual()` y, si hay uno, el botón llama a `continuarExamen`.

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/sesion/motor.test.ts (añadir)
it("examen: la respuesta no trae resultado y la sesión sigue", async () => {
  const motor = crearMotor({ crearSesion: async () => ({ id: "e1", setups: ["a", "b"] }), responder: async () => ({ ok: true }) });
  await motor.empezar({ tipo: "examen", nivel: 1, tamano: 30, filtros: {} });
  await motor.responder("entraria");
  await vi.waitFor(() => expect(motor.obtener().sesion!.respuestas.a).toEqual({ decision: "entraria", estado: "enviada" }));
});
it("terminarExamen espera a que la cola se vacíe antes de cerrar (Review Focus 1)", async () => {
  const orden: string[] = [];
  let soltar!: () => void;
  const motor = crearMotor({
    crearSesion: async () => ({ id: "e1", setups: ["a"] }),
    responder: () => new Promise((listo) => { soltar = () => { orden.push("respuesta"); listo({ ok: true }); }; }),
    terminarExamen: async () => { orden.push("terminar"); return revisionFalsa; },
  });
  await motor.empezar({ tipo: "examen", nivel: 1, tamano: 30, filtros: {} });
  await motor.responder("dudo");
  const cerrando = motor.terminarExamen();
  soltar();
  expect(await cerrando).toBe("e1");
  expect(orden).toEqual(["respuesta", "terminar"]);
});
it("continuarExamen rehace la sesión en el primer setup sin responder", async () => { /* respondidos: ["a"] → actual() === "b" */ });
```

```ts
// app/src/pantallas/Ejercicio.test.tsx (añadir)
it("examen: sin resultado entre setups; «Terminar ahora» confirma y lleva a la revisión", async () => {
  // crearSesion tipo examen; responder → { ok: true }; terminarExamen → revisión falsa
  // tras «Entraría» no aparece «Tocó el…», se ve «Examen · 2 / 2»; «Terminar ahora» → diálogo → confirmar → /examenes/e1
});
```

```ts
// app/src/pantallas/Inicio.test.tsx (añadir)
it("con un examen abierto en el servidor, Inicio ofrece «Continuar examen (4 / 30)»", async () => { /* examenActual con 3 respondidos */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- motor Ejercicio Entrenar Inicio preferencias`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above. `terminarExamen` reutiliza `enviarCola` y espera con `this.esperar` (inyectable en las pruebas) hasta que no queda en la cola ningún envío de esa sesión.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): modo examen en Entrenar, motor y ejercicio, con «Terminar ahora» y «Continuar examen»"
```

---

### Task 13: App — revisión y repaso

**Files:**
- Create: `app/src/pantallas/Revision.tsx`, `app/src/pantallas/Repaso.tsx`, `app/src/componentes/Veredicto.tsx`, `app/src/examen/practicar.ts`
- Modify: `app/src/App.tsx` (sustituye los marcadores), `app/src/textos.ts`
- Test: `app/src/pantallas/Revision.test.tsx`, `app/src/pantallas/Repaso.test.tsx`, `app/src/examen/practicar.test.ts`

**Interfaces:**
- Consumes: `cliente.revision`, `cliente.resultado`, `cliente.antes`; `PanelGraficos`, `TarjetaResultado`, `explicar` y `vistaResultado` (hito 3); `ESTRATEGIAS` (núcleo).
- Produces:
  - **`Veredicto({ veredicto, nivel })`:** semáforo y frase:
    - verde: «Ventaja sólida»; amarillo: «Prometedor, pero puede ser suerte»; rojo: «Aún no se distingue del azar»;
    - «Aún no hay datos suficientes» y «No has filtrado: prueba a descartar setups»;
    - la línea «{±0,21} R por operación frente al azar · probabilidad de que sea suerte: {8} %», con `formatearR` y el p en % entero.
  - **`filtrosParaPracticar(c: CategoriaVentaja): Partial<FiltrosElegidos>`:**
    - activo → `{ activos: [valor] }`; dificultad, tendencia, volatilidad o sesión → su lista;
    - estrategia → `{ indicadores: <los de ESTRATEGIAS[valor]> }`, o `["solo_precio"]` para `ruptura_rango`.
  - **`Revision`** (`/examenes/:id`), en este orden:
    1. veredicto;
    2. «Tus números» (decisiones, operaciones, R media y, en el nivel 1, las dudas);
    3. posición: «Mejor que el {64} % de los exámenes de {30} setups de nivel {1}», o «Aparecerá cuando haya 50 exámenes comparables»;
    4. fuerte y débil, con «Practicar esto»: cambia los filtros, pone `modoSesion` en `entrenamiento` y navega a `/entrenar`;
    5. lista de repaso (enlaces a `/examenes/:id/:setup`);
    6. descargo.
  - **`Repaso`** (`/examenes/:id/:setup`): gráficos con el «después» animado, la tarjeta de resultado y la explicación, en modo lectura (sin barra de decisión).

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/pantallas/Revision.test.tsx
it("verde con su frase, posición, puntos fuertes con «Practicar esto» y repaso", async () => {
  const { router } = renderizar("/examenes/e1", { cliente: { revision: async () => revision({
    veredicto: { estado: "verde", ventaja: 0.21, p: 0.08, n: 30, operaciones: 14 }, posicion: { percentil: 64, comparables: 80 },
    fuerte: { dimension: "activo", valor: "xauusd", decisiones: 9, ventaja: 0.5 } }) } });
  expect(await screen.findByText("Ventaja sólida")).toBeInTheDocument();
  expect(screen.getByText("+0,21 R por operación frente al azar · probabilidad de que sea suerte: 8 %")).toBeInTheDocument();
  expect(screen.getByText("Mejor que el 64 % de los exámenes de 30 setups de nivel 1")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /Practicar esto/ }));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
  expect(JSON.parse(localStorage.getItem("preferencias")!).filtros.activos).toEqual(["xauusd"]);
});
it("sin 50 comparables: «Aparecerá cuando haya 50 exámenes comparables»; nunca «eres rentable»", async () => { /* … */ });
```

```ts
// app/src/examen/practicar.test.ts
it.each([
  [{ dimension: "activo", valor: "xauusd" }, { activos: ["xauusd"] }],
  [{ dimension: "estrategia", valor: "rebote_rsi" }, { indicadores: ["RSI"] }],
  [{ dimension: "estrategia", valor: "ruptura_rango" }, { indicadores: ["solo_precio"] }],
  [{ dimension: "sesion", valor: "londres" }, { sesiones: ["londres"] }],
])("filtrosParaPracticar(%j)", (c, esperado) => expect(filtrosParaPracticar(c as CategoriaVentaja)).toEqual(esperado));
```

```ts
// app/src/pantallas/Repaso.test.tsx
it("muestra el resultado del setup del examen, sin barra de decisión", async () => { /* resultado + antes simulados */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- Revision Repaso practicar`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): revisión del examen con veredicto, posición y «Practicar esto», y repaso de cada setup"
```

---

### Task 14: App — progreso (mapa de tu ojo) e historial de exámenes

**Files:**
- Create: `app/src/progreso/almacen.ts`, `app/src/pantallas/Progreso.tsx`, `app/src/pantallas/Historial.tsx`
- Modify: `app/src/App.tsx`, `app/src/textos.ts`
- Test: `app/src/progreso/almacen.test.ts`, `app/src/pantallas/Progreso.test.tsx`, `app/src/pantallas/Historial.test.tsx`

**Interfaces:**
- Consumes: `cliente.decisiones` y `cliente.examenes`; `mapaDelOjo` (núcleo); `Veredicto` (tarea 13).
- Produces:
  - **`cargarDecisiones(cliente, usuarioId): Promise<DecisionRevelada[]>`:**
    - guarda en IndexedDB (`idb-keyval`, clave `progreso:<usuarioId>`) `{ version, hasta, decisiones }`;
    - pide `desde = hasta` hasta que `siguiente === null`;
    - si la `version` del servidor cambia, tira la caché y empieza de 0.
  - **`borrarProgresoLocal(usuarioId)`:** para cerrar sesión y borrar la cuenta.
  - **`Progreso`** (`/progreso`, con candado para el invitado):
    - selector de nivel 1 o 2;
    - resumen global con `Veredicto`;
    - celdas por dimensión con su valor legible (nombres de activo del resumen del catálogo y etiquetas de `textos.ts`) y su veredicto, o «Faltan N decisiones».
  - **`Historial`** (`/examenes`):
    - filas con fecha (sin año), tamaño, nivel, veredicto e «Incompleto»;
    - «Ver más» pide `examenes(antes = última creada)`;
    - vacío: «Aún no has hecho ningún examen», con «Hacer un examen».

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/progreso/almacen.test.ts
it("pide solo las nuevas y tira la caché si cambia la versión", async () => {
  const pedidas: number[] = [];
  const cliente = { decisiones: async (desde: number) => { pedidas.push(desde); return desde === 0
    ? { decisiones: [dec(1), dec(2)], siguiente: null, version: 0 } : { decisiones: [dec(3)], siguiente: null, version: 0 }; } };
  expect(await cargarDecisiones(cliente, "u")).toHaveLength(2);
  expect(await cargarDecisiones(cliente, "u")).toHaveLength(3);
  expect(pedidas).toEqual([0, 2]);
  // con version 1 en la siguiente respuesta → vuelve a pedir desde 0
});
```

```ts
// app/src/pantallas/Progreso.test.tsx
it("mapa con celdas y «Faltan N decisiones»; invitado → candado", async () => { /* 25 decisiones de xauusd y 5 de eurusd */ });
```

```ts
// app/src/pantallas/Historial.test.tsx
it("lista, «Incompleto», «Ver más» y estado vacío", async () => { /* … */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @app/app -- almacen Progreso Historial`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): progreso con el mapa de tu ojo e historial de exámenes"
```

---

### Task 15: App — cerrar sesión y borrar la cuenta

**Files:**
- Create: `app/src/cuenta/BorrarCuenta.tsx`
- Modify: `app/src/pantallas/Perfil.tsx`, `app/src/cuenta/Cuenta.tsx`, `app/src/sesion/almacen.ts` (`borrarTodo()`), `app/src/textos.ts`
- Test: `app/src/cuenta/BorrarCuenta.test.tsx`, `app/src/cuenta/Cuenta.test.tsx`

**Interfaces:**
- Consumes: `cliente.borrarCuenta`, `acceso.borrarAcceso` y `acceso.cerrarSesion`; `borrarProgresoLocal` (tarea 14).
- Produces:
  - **`BorrarCuenta`:** diálogo con un campo, «Escribe BORRAR para confirmar»; el botón «Borrar para siempre» solo se activa con el texto exacto.
  - **`useCuenta().borrar()`:**
    1. `cliente.borrarCuenta()`;
    2. `acceso.borrarAcceso()`: si Firebase pide un acceso reciente, vuelve a pedir Google o el enlace y repite;
    3. borra los datos del dispositivo: motor (`borrarTodo`), progreso, `preferencias`, `bienvenida-vista` y `acceso-local-sub`;
    4. `window.location.assign("/bienvenida")`.
  - **`cerrarSesion()`** hace lo mismo sin el paso 1.

- [ ] **Step 1: Write the failing tests**

```ts
// app/src/cuenta/BorrarCuenta.test.tsx
it("solo con BORRAR exacto; borra en el servidor, en el acceso y en el dispositivo", async () => {
  const borrarCuenta = vi.fn(async () => {});
  const borrarAcceso = vi.fn(async () => {});
  const asignar = vi.spyOn(window.location, "assign").mockImplementation(() => {});
  renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { borrarAcceso } });
  await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
  const boton = screen.getByRole("button", { name: "Borrar para siempre" });
  await userEvent.type(screen.getByLabelText("Escribe BORRAR para confirmar"), "borrar");
  expect(boton).toBeDisabled();
  await userEvent.clear(screen.getByLabelText("Escribe BORRAR para confirmar"));
  await userEvent.type(screen.getByLabelText("Escribe BORRAR para confirmar"), "BORRAR");
  await userEvent.click(boton);
  await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
  expect(borrarCuenta).toHaveBeenCalled();
  expect(borrarAcceso).toHaveBeenCalled();
  expect(localStorage.getItem("bienvenida-vista")).toBeNull();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @app/app -- BorrarCuenta Cuenta`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat(app): cerrar sesión y borrar la cuenta con confirmación BORRAR"
```

---

### Task 16: Extremo a extremo, accesibilidad, antichivatos y capturas

**Files:**
- Create: `app/e2e/invitado.spec.ts`, `app/e2e/examen.spec.ts`, `app/e2e/cuenta.spec.ts`, `app/e2e/capturas-hito-5.spec.ts`
- Modify: `app/e2e/ayudas.ts` (`entrarRegistrado(page, email?)`, `entrarComoInvitado(page)`), `app/e2e/sesion.spec.ts`, `app/e2e/sin-conexion.spec.ts`, `app/e2e/estados.spec.ts` y `app/e2e/produccion.spec.ts` (se registran antes), `app/e2e/accesibilidad.spec.ts` (rutas nuevas), `app/playwright.capturas.config.ts`

**Interfaces:**
- Consumes: todo lo anterior; el Google de mentira (tarea 7).
- Produces:
  - **`entrarRegistrado(page, email = "e2e-<uuid>@prueba.local")`:** fija `localStorage["acceso-local-google"]` antes de cargar, abre `/bienvenida`, marca la edad y pulsa «Continuar con Google».
  - **`entrarComoInvitado(page)`.**

- [ ] **Step 1: Write the specs**
  - **`invitado`:** responde 15 setups de nivel 1 y ve «Has usado tus 15 setups de prueba»; el nivel 2 abre el panel de registro; al registrarse, Perfil muestra la cuenta y el progreso conserva las 15 decisiones.
  - **`examen`:**
    - un examen de 30 completo, sin ninguna respuesta de red con R ni velas del «después» antes de cerrar (`vigilarResultados` ampliado a los `POST` de un examen), con revisión y un repaso;
    - un examen pausado, recargado y seguido con «Continuar examen»;
    - «Terminar ahora» con 5 respuestas → «Aún no hay datos suficientes».
  - **`cuenta`:**
    - fusión con dos contextos del navegador: A se registra con el email X; B juega 3 setups como invitado y entra con X; el progreso de A tiene las 3;
    - borrar la cuenta → bienvenida; entrar otra vez con X crea una cuenta vacía.
  - **`accesibilidad`:** añade `/bienvenida`, `/perfil`, `/progreso`, `/examenes` y la revisión, en claro y en oscuro.
  - **`capturas-hito-5`** (en `docs/capturas/hito-5/`): bienvenida, panel de registro, Entrenar como invitado y en modo examen, ejercicio de examen, revisión, repaso, Perfil (invitado y registrado), progreso, historial, límite del invitado y borrar la cuenta. En móvil y ordenador, claro y oscuro.
  - **CSP:** ningún bloqueo en todos los recorridos.

- [ ] **Step 2: Build and run**

Run: `npm run build:local -w @app/app && npm run e2e -w @app/app` (sin otro servidor en el 8787: si lo hay, se cierra antes; ver Global Constraints)
Expected: todas pasan salvo las 2 omitidas a propósito del hito 3.

- [ ] **Step 3: Screenshots**

Run: `npm run capturas -w @app/app`
Expected: las capturas del hito 3 y del hito 5 regeneradas. Revisa a ojo la bienvenida, la revisión y el progreso, en claro y en oscuro.

- [ ] **Step 4: Commit**

```bash
git add app docs/capturas && git commit -m "test(app): extremo a extremo del hito 5 (invitado, examen, fusión, borrado), axe y capturas"
```

---

### Task 17: Documentación

**Files:**
- Modify:
  - `docs/guias/hito-3b-cuentas.md` (activar Google y «Vínculo de correo electrónico»; textos del email en español);
  - `docs/superpowers/specs/2026-09-24-hito-3-app-design.md` (Inicio, Ajustes y Legal con la barra de navegación; Examen ya no es «Próximamente»);
  - `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (§4.15: invitado limitado y fusión);
  - `docs/superpowers/specs/2026-09-26-rangos-rankings-competiciones-design.md` (el invitado no termina la calibración);
  - `docs/superpowers/specs/2026-09-26-hito-5-examen-progreso-cuentas-design.md` (estado «aprobado» y las decisiones tomadas al ejecutar);
  - `app/README.md` (cómo probar invitado, registro y fusión en local).

- [ ] **Step 1: Update the documents** as listed above.
- [ ] **Step 2: Full verification**

Run: `npm test && (cd fabrica && uv run pytest -q) && npm run tipos -w @app/nucleo && npm run tipos -w @app/api && npm run tipos -w @app/app`
Expected: todo en verde.

- [ ] **Step 3: Commit**

```bash
git add docs app/README.md && git commit -m "docs: guía de 3b, specs y README al día con el hito 5"
```
