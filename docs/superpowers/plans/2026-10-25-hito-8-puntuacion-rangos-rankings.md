# Hito 8: puntuación, rangos, rankings, apodos y torneo de fondeo. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Cada respuesta de un registrado es una partida de Glicko-2 contra el setup, medida contra el azar, con su «+12».
- Seis rangos con cortes fijados por simulación.
- Cuatro rankings: puntuación, torneo de fondeo, % de aciertos y reto diario.
- Apodos a prueba de suplantación, ocultarse, cuenta pública o privada y perfil público.
- Un torneo de fondeo ranked de 2 meses: una cuenta por participante.

**Architecture:**
- **Núcleo:** las reglas son funciones puras en `nucleo/src/`:
  - `glicko.ts`: Glicko-2 con peso por partida y envejecimiento por inactividad;
  - `puntuacion.ts`: la partida contra el setup, sus clases y pesos;
  - `rangos.ts`: rangos, cortes y Leyenda;
  - `periodos.ts`: semana, mes y temporada en UTC;
  - `apodos.ts`: formato, normalización y palabras bloqueadas;
  - `simulacion.ts`: la población que fija los cortes.
- **Datos:** la migración 0007 añade:
  - el apodo y la privacidad en `usuarios`;
  - lo que puntúa cada respuesta;
  - las puntuaciones;
  - los totales por periodo, sin clave ajena, para que sobrevivan como «Cuenta borrada»;
  - el modo del reto de fondeo, para lo que reconstruye `retos_fondeo`.
- **API:**
  - un único camino puntúa todo: `puntuarPendientes`, que llaman la respuesta, el cierre del examen, el reto diario completado y `GET /api/yo/rango`;
  - los rankings leen esos totales con índices; la lista de los 100 primeros pasa 5 minutos en la caché del Worker;
  - el torneo reutiliza el reto de fondeo con `modo = 'torneo'`;
  - la tarea programada cierra la temporada.
- **App:**
  - la pestaña Rankings, «Tu rango», el perfil público y la sección «Rankings y privacidad» de Ajustes;
  - el «+12» en cada resultado;
  - el modo torneo en Fondeo.

**Tech Stack:** TypeScript, Cloudflare Workers (D1, R2, Cache API, Rate Limiting, Cron Triggers), zod, Vitest con `@cloudflare/vitest-plugin`, React 19 + react-router + Radix + motion, lightweight-charts, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-10-25-hito-8-puntuacion-rangos-rankings-design.md` (aprobada el 2026-10-25). Se apoya en `2026-09-26-rangos-rankings-competiciones-design.md`; donde difieran, manda la del hito 8.

## Global Constraints

- **Rama `hito-8`** (ya tiene la spec), en la carpeta normal, sin worktree.
- **Solo registrados:** el invitado no puntúa, no tiene rango ni rankings y sus respuestas no mueven ningún setup. Le llega 403 `solo_registrados` en todo lo nuevo, salvo `GET /api/perfiles/{apodo}`.
- **Glicko-2:**
  - el usuario empieza en 1500, con margen 350 y volatilidad 0,06; τ = 0,5;
  - los setups empiezan, en el nivel 1, en fácil 1350, media 1500 y difícil 1650; en el nivel 2, en 1530, 1680 y 1830 (los del nivel 1 más 400·log10(2) ÷ g(φ₀) ≈ 180; decisión del autor del 2026-10-25 tras la simulación);
  - el margen máximo es 350;
  - la calibración son 20 partidas.
- **Una partida por setup y usuario:** solo puntúa la primera respuesta, y solo con el resultado revelado:
  - entrenamiento y fondeo: al responder;
  - examen: al cerrarlo;
  - reto diario: al completar los 5.
- **Torneo:**
  - la temporada son 2 meses UTC (ene-feb = T1 … nov-dic = T6);
  - capital de 100.000 $ para todos;
  - riesgo del 0,25 % al 2 % en pasos de 0,05;
  - límites de −5 % al día y −10 % en total, sin objetivo;
  - romper un límite o salirse = «Perdida»;
  - hacen falta 10 días locales distintos con al menos una entrada;
  - un periodo real de 60 días con como mucho 5 setups por día de mercado y al menos 40 setups;
  - una inscripción por temporada;
  - sin cierre por inactividad.
- **Apodo:**
  - de 4 a 20 caracteres `[A-Za-z0-9_]`, único por su forma normalizada;
  - un cambio cada 30 días, y elegir el primero ya pone en marcha el plazo;
  - el apodo viejo queda retenido 30 días para los demás.
- **Rankings:**
  - los 100 primeros y tu fila;
  - los ocultos, los que no tienen apodo y los que no cumplen no cuentan en el puesto ni en el total de nadie;
  - en los empates va delante el `alcanzado` más antiguo;
  - la lista pasa 5 minutos en caché; tu fila, nunca;
  - los periodos cerrados no se congelan.
- **D1:** como mucho 100 parámetros por consulta y unas 50 consultas por petición. CPU del Worker: 10 ms en el plan gratuito, así que el cálculo pesado va al núcleo, sin bucles sobre tablas enteras.
- **Textos:** en español, en `app/src/textos.ts`, en las secciones nuevas `T.rangos`, `T.rankings`, `T.apodo`, `T.privacidad`, `T.perfilPublico` y `T.torneo`. Entre cifra y unidad va `UNIDAD` (`graficos/formato.ts`).
- **Pantallas de una columna:** usan `pagina` (`estilos.css`), nunca `max-w-xl` ni `max-w-2xl`. Hay capturas en móvil (393×852) y ordenador, en claro y oscuro.
- **Sin dependencias nuevas.**
- **Commits:** cada uno termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Pruebas por paquete:** `npm test --workspaces --if-present -- --testTimeout=30000`. Hay un `npm test -w <paquete> -- <filtro>` para cada fichero.

## Decisiones del plan (donde la spec no llega)

1. **`respuestas.puntua`:** `NULL` = pendiente; `1` = puntuó, y `puntos` guarda el cambio redondeado a entero; `0` = no puntúa (setup ya puntuado antes). Lo pendiente de un invitado se queda en `NULL` hasta que la cuenta es registrada.
2. **Orden de puntuación:** `(creada, id)`. `puntuarPendientes` toma como mucho 60 pendientes por llamada. El script retroactivo, todas, en orden global entre usuarios.
3. **Contra pisarse:** las filas de `puntuaciones` y `puntuaciones_setups` se escriben con `WHERE partidas = ?` (las leídas). Si una no cambia, se relee y se repite una vez; si vuelve a chocar, se salta la del setup. La respuesta se marca puntuada con `WHERE puntua IS NULL`, en el mismo lote.
4. **La puntuación que se muestra** se redondea a entero. El cambio es la diferencia de los valores redondeados.
5. **Leyenda:** los 10 primeros del ranking de puntuación (visibles y con los requisitos) cuyo rango sea Experto o Maestro.
6. **Totales por periodo sin clave ajena:** `aciertos_mes`, `diario_semanas` y `torneos_fondeo` tienen `usuario` que admite nulo.
   - Al borrar la cuenta, sus filas del periodo en curso se borran.
   - Las de periodos cerrados pasan a `usuario = NULL` y se muestran como «Cuenta borrada».
   - En `torneos_fondeo` también pasa a `sesion = NULL`.
7. **Caché:** `caches.default` con la clave `https://rankings.interno/{tipo}/{periodo}` y `Cache-Control: max-age=300`. Solo guarda la lista de los 100 primeros y el total de visibles. Las pruebas pueden saltarla con `env.SIN_CACHE_RANKINGS = "1"`.
8. **El torneo, en `retos_fondeo`:**
   - la columna `modo` es `libre` o `torneo`;
   - su estado público vive en `torneos_fondeo`: saldo, días, estado y `alcanzado`, que se actualizan en cada respuesta del torneo;
   - el motivo nuevo `fin_temporada` cierra la cuenta con su %;
   - `limite_total`, `limite_diario` y `abandonado` dejan `torneos_fondeo.estado = 'perdida'`;
   - `fin_mes` (setups acabados) deja `'terminada'`.
9. **Un reto abierto por usuario y modo.** `GET /api/fondeo/actual?modo=libre|torneo`, con `libre` por defecto para no romper la app actual.
10. **La zona del torneo** se guarda en `torneos_fondeo.zona` al inscribirse. El día de cada entrada es `fechaLocal(zona, ahora)` (`nucleo/src/diario.ts`).
11. **Cierre de la temporada** en la tarea programada: un paso aislado, `cerrarTemporada`, que solo trabaja en la pasada de las 00:00 a 00:14 UTC del día 1 de un mes impar, de 50 en 50 cuentas.
    - Respaldo: cualquier lectura o respuesta del torneo con la temporada ya terminada la cierra antes con el saldo guardado; responder da 409 `temporada_cerrada`.
12. **Comprobar un apodo** usa un limitador nuevo, `LIMITE_APODO`, de 30 por minuto y usuario, en los tres `wrangler*.jsonc` y en `vitest.config.ts`.
13. **El perfil público** está en `/jugador/:apodo` (app) y `GET /api/perfiles/{apodo}` (API). La comparación es por la forma normalizada, así que el enlace con otras mayúsculas también sirve.
14. **Sembrar jugadores en local:** `npm run sembrar-rankings -w @app/api` crea 40 usuarios `local-prueba-*` con apodo y totales repartidos, solo con `--local`. `--borrar` los quita.

## Review Focus

1. **Responder otra vez un setup ya puntuado** (en otra sesión, en otro modo o repitiendo el POST): no puntúa ni se cuenta dos veces en el % del mes. Prueba en la tarea 6.
2. **Registrarse con un examen a medias:** sus respuestas siguen pendientes hasta cerrarlo, y entonces puntúan en orden. Prueba en la tarea 6.
3. **Alguien con más puntuación que tú se oculta o borra el apodo:** tu puesto y el total bajan uno, y no aparece en ninguna lista. Prueba en la tarea 9.
4. **Responder en el torneo después del cierre de la temporada, sin que pasara la tarea programada:** 409 `temporada_cerrada`, y la cuenta queda cerrada con el saldo guardado. Prueba en la tarea 8.
5. **«Adm1n», «s0p0rte_» o un apodo retenido de otro:** se rechaza con su motivo, pero el dueño del retenido sí lo recupera. Prueba en la tarea 7.

---

### Task 1: Glicko-2 en el núcleo

**Files:**
- Create: `nucleo/src/glicko.ts`
- Modify: `nucleo/src/index.ts`
- Test: `nucleo/test/glicko.test.ts`

**Interfaces:**
- Produces (desde `@app/nucleo`):

```ts
export const PUNTUACION_INICIAL = 1500, MARGEN_INICIAL = 350, VOLATILIDAD_INICIAL = 0.06, TAU = 0.5, MARGEN_MAXIMO = 350;
export interface Glicko { puntuacion: number; margen: number; volatilidad: number }
export interface Partida { rival: Glicko; resultado: number; peso?: number }   // resultado 0..1; peso 1 por defecto
export function glicko2(j: Glicko, partidas: readonly Partida[]): Glicko;     // un periodo (Glickman, 2013)
export function envejecer(j: Glicko, dias: number): Glicko;                   // margen = min(350, √(φ² + dias·σ²)) en escala 173,7178
```

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **Ejemplo de Glickman:** `glicko2({1500, 200, 0.06}, [{1400,30,·},1], [{1550,100,·},0], [{1700,300,·},0])` da puntuación 1464,06, margen 151,52 y volatilidad 0,05999, con tolerancia de ±0,01, ±0,01 y ±0,00001;
  - **Sin partidas:** solo crece el margen (√(200² + (0,06·173,7178)²) ≈ 200,27);
  - **El peso multiplica la aportación:** una partida ganada con peso 2 mueve más que con peso 1, y con peso 0 no cambia nada salvo el margen;
  - **Envejecer:** `envejecer(j, 0)` no cambia nada; con `j.margen = 340` y 1.000 días, se queda en 350.
- [ ] **Step 2:** `npm test -w @app/nucleo -- glicko` → FAIL (no existe `glicko2`).
- [ ] **Step 3: Implementa `glicko.ts`** con el algoritmo del documento de Glickman (iteración de Illinois para σ, ε = 0,000001).
  - Con peso: v⁻¹ = Σ wⱼ·g(φⱼ)²·E·(1−E) y Δ = v·Σ wⱼ·g(φⱼ)·(sⱼ − E).
  - Exporta desde `index.ts`.
- [ ] **Step 4:** el mismo comando → PASS.
- [ ] **Step 5: Commit** «feat(nucleo): Glicko-2 con peso por partida y margen por inactividad».

### Task 2: Partida contra el setup, rangos, periodos y % equilibrado

**Files:**
- Create: `nucleo/src/puntuacion.ts`, `nucleo/src/rangos.ts`, `nucleo/src/periodos.ts`
- Modify: `nucleo/src/index.ts`
- Test: `nucleo/test/puntuacion.test.ts`, `nucleo/test/rangos.test.ts`, `nucleo/test/periodos.test.ts`

**Interfaces:**
- Consumes: `glicko2`, `envejecer` y `Glicko` (tarea 1); `aciertoDe` y `DecisionRevelada` (`progreso.ts`).
- Produces:

```ts
// puntuacion.ts
export const CALIBRACION = 20;
export type Dificultad = "facil" | "media" | "dificil";
export const INICIAL_SETUP: Record<1 | 2, Record<Dificultad, number>>;   // {1:{1350,1500,1650}, 2:{1530,1680,1830}}: nivel 1 + DESFASE_NIVEL_2 (≈180; decisión del autor del 2026-10-25 tras la simulación)
export type ClaseSetup = "gana" | "pierde" | "compra" | "venta" | "ninguna";
export const FRECUENCIAS: { 1: Record<"gana" | "pierde", number>; 2: Record<"compra" | "venta" | "ninguna", number> };   // la tarea 4 fija los valores
export function claseDe(d: DecisionRevelada): ClaseSetup;     // nivel 1 por la R de la estrategia (>0 gana); nivel 2: compra si rCompra>0, venta si rVenta>0, si no ninguna
export function pesoDe(nivel: 1 | 2, clase: ClaseSetup, f?: typeof FRECUENCIAS): number;   // 1 / (nº de clases × frecuencia)
export function resultadoDe(d: DecisionRevelada): 0 | 0.5 | 1; // aciertoDe: true 1, false 0, null 0,5
export function setupInicial(nivel: 1 | 2, dificultad: Dificultad): Glicko;   // margen 350, volatilidad 0,06
export function jugarPartida(u: Glicko, s: Glicko, d: DecisionRevelada, f?: typeof FRECUENCIAS): { usuario: Glicko; setup: Glicko };   // el setup recibe 1 − resultado, con el mismo peso
export interface ConteoAciertos { ganVistos: number; ganCogidos: number; perdVistos: number; perdEvitados: number; decisiones: number }
export function sumarAcierto(c: ConteoAciertos, d: DecisionRevelada): ConteoAciertos;   // «Dudo» no suma nada
export function aciertoEquilibrado(c: ConteoAciertos): number | null;   // %, con 2 decimales; null sin ganadores o sin perdedores vistos
export const MIN_DECISIONES_ACIERTOS = 100, MIN_GANADORES = 20, MIN_PERDEDORES = 20;
export function cumpleAciertos(c: ConteoAciertos): boolean;

// rangos.ts
export type Rango = "principiante" | "intermedio" | "avanzado" | "experto" | "maestro";
export type Division = 1 | 2 | 3;   // I, II, III
export interface Cortes { b: number; a: number }
export const CORTES: Cortes;         // la tarea 4 fija los valores; hasta entonces { b: 1400, a: 1600 }
export const LEYENDAS = 10;
export function rangoDe(puntuacion: number, c?: Cortes): { rango: Rango; division: Division; siguiente: number | null };
export function esLeyendable(r: Rango): boolean;   // experto o maestro

// periodos.ts
export type TipoPeriodo = "semana" | "mes" | "temporada";
export interface Periodo { clave: string; inicio: number; fin: number }   // ms UTC; fin exclusivo
export function periodoDe(tipo: TipoPeriodo, instante: number): Periodo;   // semana "2026-10-19" (su lunes), mes "2026-10", temporada "2026-T5"
export function periodoDeClave(tipo: TipoPeriodo, clave: string): Periodo;
export function periodoAnterior(tipo: TipoPeriodo, clave: string): string;
export function semanaDeFecha(fecha: string): string;   // "YYYY-MM-DD" → clave de su semana
```

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **puntuacion:**
    - `claseDe` en los 5 casos;
    - con `FRECUENCIAS` de prueba `{1:{gana:0.4,pierde:0.6}}`, `pesoDe(1,"gana")` es 1,25 y `pesoDe(1,"pierde")` es 0,8333…;
    - `resultadoDe`: «Dudo» da 0,5;
    - `setupInicial(2,"media").puntuacion` es 1680 (decisión del autor del 2026-10-25 tras la simulación; antes, 1620);
    - **contra el azar:** un jugador de 1500 que dice siempre «No entraría» contra 2.000 setups fijos de 1500 (40 % ganadores, con esas frecuencias) acaba a menos de 25 puntos de 1500, y uno que acierta el 70 % de cada clase acaba por encima de 1600;
    - `aciertoEquilibrado`: «siempre No» con 40 ganadores y 60 perdedores da 50; 30 de 40 cogidos y 45 de 60 evitados da 75; sin perdedores vistos, null;
    - `cumpleAciertos` exige 100 decisiones, 20 ganadores y 20 perdedores.
  - **rangos** con `{ b: 1400, a: 1600 }` (W = 200):
    - 1500 → intermedio II;
    - 1400 → intermedio III;
    - 1399 → principiante I;
    - 1150 → principiante III;
    - 1600 → avanzado III, `siguiente` 1666,67;
    - 2140 → maestro I;
    - 2600 → maestro I, `siguiente` null;
    - con los `CORTES` reales, 1500 es intermedio;
    - `esLeyendable("experto")` es true y `esLeyendable("avanzado")` es false.
  - **periodos:**
    - `periodoDe("semana", Date.parse("2026-10-25T23:59:59Z"))` → clave `"2026-10-19"`, fin `Date.parse("2026-10-26T00:00:00Z")`;
    - `periodoDe("temporada", Date.parse("2026-10-31T23:00:00Z")).clave` → `"2026-T5"` y `periodoDe("temporada", Date.parse("2026-11-01T00:00:00Z")).clave` → `"2026-T6"`;
    - `periodoAnterior("temporada","2027-T1")` → `"2026-T6"`;
    - `periodoAnterior("mes","2027-01")` → `"2026-12"`;
    - `semanaDeFecha("2026-11-01")` → `"2026-10-26"`.
- [ ] **Step 2:** `npm test -w @app/nucleo -- puntuacion rangos periodos` → FAIL.
- [ ] **Step 3: Implementa los tres ficheros.**
  - Los cortes de `rangoDe` siguen la tabla de §4.4 de la spec de rangos: tramos de W/3, por debajo de B − W principiante III y por encima de A + 3W maestro I.
  - Exporta desde `index.ts`.
- [ ] **Step 4:** el mismo comando → PASS; `npm run tipos -w @app/nucleo` limpio.
- [ ] **Step 5: Commit** «feat(nucleo): partida contra el azar, rangos, periodos y % de aciertos equilibrado».

### Task 3: Apodos en el núcleo

**Files:**
- Create: `nucleo/src/apodos.ts`
- Modify: `nucleo/src/index.ts`
- Test: `nucleo/test/apodos.test.ts`

**Interfaces:**
- Produces:

```ts
export const APODO_MIN = 4, APODO_MAX = 20, DIAS_CAMBIO_APODO = 30, DIAS_RETENCION_APODO = 30;
export function normalizarApodo(apodo: string): string;   // minúsculas, sin «_», 0→o 1→i 3→e 4→a 5→s 7→t 8→b, l→i
export type MotivoApodo = "formato" | "no_permitido";
export function validarApodo(apodo: string): MotivoApodo | null;
```

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **formato:**
    - «abc» → `formato`;
    - 21 caracteres → `formato`;
    - «Pepe Trader» → `formato`;
    - «Peña» → `formato`;
    - «Pepe_Trader» → null.
  - **normalización:**
    - `normalizarApodo("Pepe_Trader") === normalizarApodo("pepetr4der")`;
    - `normalizarApodo("L0L1")` → `"ioii"`.
  - **bloqueados** (todos dan `no_permitido`):
    - «Adm1n», «xX_admin_Xx», «s0p0rte_», «Support99», «0fficial», «Moderador», «LeGanasAlAzar», «el_equipo»;
    - y una palabrota de la lista en mayúsculas con números en lugar de letras.
  - **sin falsos positivos en apodos corrientes:** «Daniel_Trader», «oro2026» y «Lucia_FX» → null.
- [ ] **Step 2:** `npm test -w @app/nucleo -- apodos` → FAIL.
- [ ] **Step 3: Implementa `apodos.ts`.**
  - La lista de bloqueadas vive en el mismo fichero, cada palabra normalizada con `normalizarApodo` al cargar.
  - Contiene los términos reservados de la spec §6.2 y el nombre de la app («leganasalazar», «ganasalazar»).
  - Lleva palabrotas de 4 letras o más en español e inglés, tomadas de una lista abierta conocida. Quedan fuera las cortas, para no bloquear apodos corrientes.
  - Se compara «contiene».
- [ ] **Step 4:** el mismo comando → PASS.
- [ ] **Step 5: Commit** «feat(nucleo): apodos (formato, normalización contra la suplantación y palabras bloqueadas)».

### Task 4: Simulación y cortes reales

**Files:**
- Create: `nucleo/src/simulacion.ts`, `api/scripts/simular-rangos.ts`
- Modify:
  - `nucleo/src/puntuacion.ts` (valores de `FRECUENCIAS`);
  - `nucleo/src/rangos.ts` (valores de `CORTES`);
  - `nucleo/src/index.ts`;
  - `api/package.json` (script `simular-rangos`).
- Test: `nucleo/test/simulacion.test.ts`

**Interfaces:**
- Consumes: `jugarPartida`, `setupInicial`, `claseDe` (tarea 2); `crearAleatorio` (`aleatorio.ts`).
- Produces:

```ts
export interface SetupSimulado { id: string; dificultad: Dificultad; direccion: "compra" | "venta"; rCompra: number; rVenta: number }
export type TipoJugador = { tipo: "azar" | "siempre_no" | "siempre_si"; nivel: 1 | 2 } | { tipo: "ventaja"; puntos: 5 | 10 | 20; nivel: 1 | 2 };
export interface Poblacion { jugadores: TipoJugador[]; decisiones: number; puntosDeControl: number[] }   // p. ej. 1000 y [100, 300, 1000]
export interface InformeSimulacion { porTipo: Record<string, Record<number, number[]>>; frecuencias: typeof FRECUENCIAS }   // puntuaciones por tipo y punto de control
export function frecuenciasDe(setups: SetupSimulado[]): typeof FRECUENCIAS;
export function poblacionLanzamiento(): Poblacion;   // 2.000 (spec §4.5): 500 azar n1, 500 azar n2, 200 siempre_no, 200 siempre_si, 100 de cada ventaja y nivel
export function simular(setups: SetupSimulado[], p: Poblacion, semilla: number, f?: typeof FRECUENCIAS): InformeSimulacion;   // por turnos: todos juegan su partida i antes de la i+1; cada uno, setups sin repetir
export function cortesDe(i: InformeSimulacion): Cortes;   // a = máx. del p95 de los tipos sin ventaja (azar n1 y n2, siempre_no, siempre_si) en los puntos de control, hacia arriba; b = mín. del p5, hacia abajo (decisión del autor del 2026-10-25 tras la simulación)
```

- [ ] **Step 1: Escribe las pruebas que fallan,** con un catálogo sintético de 20.000 setups (40 % ganadores en nivel 1; 40 % compra, 40 % venta y 20 % ninguna en nivel 2) y una población de 300:
  - `frecuenciasDe` recupera 0,4/0,6 ± 0,01;
  - con `cortesDe` del mismo informe:
    - «siempre_no» y «siempre_si» de nivel 1 quedan en intermedio o por debajo en al menos el 95 % de los casos con 1.000 decisiones;
    - el azar de nivel 2, también;
    - la mediana de «ventaja 20» llega a avanzado;
  - la misma semilla da el mismo informe.
- [ ] **Step 2:** `npm test -w @app/nucleo -- simulacion` → FAIL.
- [ ] **Step 3: Implementa `simulacion.ts`** con `crearAleatorio`.
  - El jugador «ventaja» acierta cada clase con probabilidad (azar + puntos/100): ½ + p en nivel 1 y ⅓ + p en nivel 2.
  - El azar elige al 50 % en nivel 1 y al tercio en nivel 2.
- [ ] **Step 4:** el mismo comando → PASS.
- [ ] **Step 5: Escribe `api/scripts/simular-rangos.ts`** (`"simular-rangos": "tsx scripts/simular-rangos.ts"`).
  - Lee de cada `fabrica/salida/<activo>/` el catálogo (`publico/catalogo/*.json.gz`: `id`, `direccion` y `etiquetas.dificultad`) y los resultados (`privado/despues/<id>.json.gz`: `compra.r` y `venta.r`), con `node:zlib`. Lee los ficheros de 32 en 32 y enseña el avance.
  - Ejecuta `poblacionLanzamiento()` con la semilla 20261025.
  - Imprime `FRECUENCIAS`, `CORTES`, los percentiles por tipo y la comprobación de la spec §4.5. Termina con código 1 si alguna falla.
- [ ] **Step 6:** `npm run simular-rangos -w @app/api` → imprime las constantes y «Comprobaciones: todas bien».
  - Copia `FRECUENCIAS` y `CORTES` al núcleo, redondeados a 3 decimales y a enteros, con un comentario con la fecha y el número de setups.
  - Si una comprobación falla, para y apunta en el registro qué falló. No se tocan las reglas sin decisión.
- [ ] **Step 7:** `npm test -w @app/nucleo` → PASS, también «1500 es intermedio» con los cortes reales.
- [ ] **Step 8: Commit** «feat: simulación de la población y cortes de los rangos con el catálogo real».

### Task 5: Migración 0007

**Files:**
- Create: `api/migraciones/0007_rangos.sql`
- Modify: `api/test/migracion.test.ts`, `api/test/ayudas.ts` (tablas nuevas en el reinicio de tablas por prueba)

**Interfaces:**
- Produces: el esquema que usan las tareas 6 a 9.

```sql
-- usuarios
ALTER TABLE usuarios ADD COLUMN apodo TEXT;
ALTER TABLE usuarios ADD COLUMN apodo_normal TEXT;
ALTER TABLE usuarios ADD COLUMN apodo_cambiado TEXT;
ALTER TABLE usuarios ADD COLUMN oculto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usuarios ADD COLUMN publica INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX usuarios_apodo ON usuarios (apodo_normal);   -- UNIQUE admite varios NULL
CREATE TABLE apodos_retenidos (normal TEXT PRIMARY KEY, dueno TEXT, hasta TEXT NOT NULL) WITHOUT ROWID;

-- respuestas
ALTER TABLE respuestas ADD COLUMN puntua INTEGER;   -- NULL pendiente · 1 puntuó · 0 no puntúa
ALTER TABLE respuestas ADD COLUMN puntos INTEGER;
CREATE INDEX respuestas_pendientes ON respuestas (usuario, creada, id) WHERE puntua IS NULL;

-- puntuaciones
CREATE TABLE puntuaciones (usuario TEXT PRIMARY KEY REFERENCES usuarios(id), puntuacion REAL NOT NULL, margen REAL NOT NULL,
  volatilidad REAL NOT NULL, partidas INTEGER NOT NULL, ultima TEXT NOT NULL, alcanzado TEXT NOT NULL);
CREATE INDEX puntuaciones_ranking ON puntuaciones (puntuacion DESC, alcanzado);
CREATE TABLE puntuaciones_setups (setup TEXT NOT NULL, nivel INTEGER NOT NULL, puntuacion REAL NOT NULL, margen REAL NOT NULL,
  volatilidad REAL NOT NULL, partidas INTEGER NOT NULL, PRIMARY KEY (setup, nivel)) WITHOUT ROWID;
CREATE TABLE puntuaciones_dias (usuario TEXT NOT NULL REFERENCES usuarios(id), fecha TEXT NOT NULL, puntuacion REAL NOT NULL,
  PRIMARY KEY (usuario, fecha)) WITHOUT ROWID;

-- totales por periodo (sin clave ajena: sobreviven como «Cuenta borrada»)
CREATE TABLE aciertos_mes (id INTEGER PRIMARY KEY, usuario TEXT, mes TEXT NOT NULL, gan_vistos INTEGER NOT NULL DEFAULT 0,
  gan_cogidos INTEGER NOT NULL DEFAULT 0, perd_vistos INTEGER NOT NULL DEFAULT 0, perd_evitados INTEGER NOT NULL DEFAULT 0,
  decisiones INTEGER NOT NULL DEFAULT 0, pct REAL, alcanzado TEXT NOT NULL);
CREATE UNIQUE INDEX aciertos_mes_usuario ON aciertos_mes (usuario, mes);
CREATE INDEX aciertos_mes_ranking ON aciertos_mes (mes, pct DESC, alcanzado);
CREATE TABLE diario_semanas (id INTEGER PRIMARY KEY, usuario TEXT, semana TEXT NOT NULL, r_total REAL NOT NULL, retos INTEGER NOT NULL, alcanzado TEXT NOT NULL);
CREATE UNIQUE INDEX diario_semanas_usuario ON diario_semanas (usuario, semana);
CREATE INDEX diario_semanas_ranking ON diario_semanas (semana, r_total DESC, alcanzado);
CREATE TABLE torneos_fondeo (id INTEGER PRIMARY KEY, temporada TEXT NOT NULL, usuario TEXT, sesion TEXT, zona TEXT NOT NULL,
  saldo INTEGER NOT NULL, dias INTEGER NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'en_curso' CHECK (estado IN ('en_curso', 'terminada', 'perdida')), alcanzado TEXT NOT NULL);
CREATE UNIQUE INDEX torneos_fondeo_usuario ON torneos_fondeo (temporada, usuario);
CREATE INDEX torneos_fondeo_ranking ON torneos_fondeo (temporada, estado, saldo DESC, alcanzado);
CREATE TABLE dias_torneo (temporada TEXT NOT NULL, usuario TEXT NOT NULL, fecha TEXT NOT NULL, PRIMARY KEY (temporada, usuario, fecha)) WITHOUT ROWID;
```

  - Además, `retos_fondeo` se reconstruye como en la 0005 (`PRAGMA defer_foreign_keys`, copia y rename):
    - columna `modo TEXT NOT NULL DEFAULT 'libre' CHECK (modo IN ('libre', 'torneo'))`;
    - `fin_temporada` añadido al CHECK de `motivo`;
    - el índice `retos_fondeo_abierto` pasa a `(usuario, modo) WHERE motivo IS NULL`.

- [ ] **Step 1: Escribe las pruebas que fallan** en `migracion.test.ts`, con el patrón de la 0005:
  - con usuarios, respuestas y un reto de fondeo abierto ya guardados, tras la 0007 se conservan, el reto tiene `modo = 'libre'`, las respuestas `puntua IS NULL` y los usuarios `oculto = 0`;
  - se puede abrir un reto `torneo` con uno `libre` abierto del mismo usuario, pero no dos `libre`;
  - dos usuarios no pueden tener el mismo `apodo_normal`, pero sí dos sin apodo.
- [ ] **Step 2:** `npm test -w @app/api -- migracion` → FAIL.
- [ ] **Step 3: Escribe `0007_rangos.sql`** con el esquema de arriba y añade las tablas nuevas al reinicio de `ayudas.ts`.
- [ ] **Step 4:** el mismo comando → PASS. Después, `CI=1 npm run bd:local -w @app/api` aplica la 0007 en la base local sin errores.
- [ ] **Step 5: Commit** «feat(api): migración 0007 (apodos, puntuaciones, totales por periodo y modo del reto de fondeo)».

### Task 6: Puntuar en la API

**Files:**
- Create: `api/src/puntuacion.ts`, `api/scripts/puntuar-todo.ts`
- Modify:
  - `api/src/respuestas.ts`, `api/src/fondeo-jugar.ts`, `api/src/examenes.ts`, `api/src/diario.ts`, `api/src/cuenta.ts`, `api/src/app.ts`;
  - `api/package.json` (`"puntuar-todo": "tsx scripts/puntuar-todo.ts"`).
- Test: `api/test/puntuacion.test.ts`, `api/test/cuenta.test.ts`

**Interfaces:**
- Consumes: tareas 1, 2 y 5; `COLUMNAS_DECISION` y `aDecision` (`examenes.ts`); `periodoDe` y `semanaDeFecha`; `rTotalDiario` (`nucleo/diario.ts`).
- Produces:

```ts
export interface VistaRango { puntuacion: number; rango: Rango; division: Division; calibrando: number | null; leyenda: boolean }   // calibrando = partidas si < 20; leyenda: false hasta la tarea 9, que la calcula con posicionEn
export interface CambioPuntuacion { cambio: number; antes: VistaRango; despues: VistaRango }
export async function puntuarPendientes(db: D1Database, usuario: { id: string; anonimo: boolean }, ahora: number):
  Promise<{ porSetup: Map<string, number>; cambio: CambioPuntuacion | null }>;   // invitado: vacío y null
export async function vistaRango(db: D1Database, usuarioId: string): Promise<VistaRango>;
export async function verRango(env: Env, usuario: Usuario): Promise<Response>;   // GET /api/yo/rango
export async function anotarSemanaDiario(db: D1Database, usuarioId: string, fecha: string, rTotal: number, ahora: number): Promise<void>;
```

  - **Respuestas que cambian:**
    - `POST /api/respuestas`:
      - entrenamiento devuelve `{ ...despues, direccion, puntuacion?: CambioPuntuacion }`;
      - fondeo añade `puntuacion?` a `RespuestaReto`;
      - el 5.º del diario devuelve `{ ok, completado: true, puntuacion? }`, donde `puntuacion` es el cambio de los 5;
      - el 409 `respondido` lleva `puntos` guardados y ninguna `puntuacion` nueva.
    - `POST /api/sesiones/:id/terminar` y `GET …/revision` añaden `puntos: Record<string, number>` y `puntuacion: CambioPuntuacion | null`, esta última solo en el cierre.
    - `GET …/setups/:setup/resultado` añade `puntos: number | null`.
  - **Al cerrar un examen**, `cerrarExamen` llama a `puntuarPendientes` después de cerrar la sesión.

- [ ] **Step 1: Escribe las pruebas que fallan** en `puntuacion.test.ts`, con las ayudas de usuarios y sesiones de `ayudas.ts`:
  - **Entrenamiento:**
    - la primera respuesta de un registrado devuelve `puntuacion` con `antes.puntuacion` 1500 y `calibrando` 1;
    - crea `puntuaciones` y `puntuaciones_setups` del nivel y deja `puntua = 1`;
    - con 20 respuestas, `calibrando` pasa a null.
  - **Una vez por setup:**
    - el mismo setup en otra sesión deja `puntua = 0`, no cambia nada y no suma al mes;
    - repetir el POST devuelve 409 con `puntos` iguales.
  - **Examen:**
    - las respuestas no puntúan hasta cerrar;
    - `terminar` las puntúa en orden y devuelve `puntos` por setup.
  - **Reto diario:** nada hasta la 5.ª; después, puntúan las 5 y `diario_semanas` de su semana suma su `rTotal`.
  - **Invitado:**
    - no puntúa (`puntua IS NULL`, sin fila en `puntuaciones`);
    - al pasar a registrado (`anonimo` 0), `GET /api/yo/rango` puntúa lo pendiente;
    - en la fusión, las respuestas movidas puntúan en la siguiente llamada.
  - **Registro con un examen a medias** (Review Focus 2): las respuestas del examen siguen en NULL tras `GET /api/yo/rango` y puntúan al cerrarlo.
  - **% del mes:** 3 respuestas de entrenamiento de nivel 1 (ganador cogido, perdedor evitado, «Dudo») dejan `aciertos_mes` con `gan_vistos` 1, `perd_vistos` 1 y `decisiones` 2. El examen y el fondeo no suman.
  - **Inactividad:** con `ultima` hace 10 días, la siguiente partida parte de un margen mayor que el guardado.
  - **`GET /api/yo/rango`:** al invitado le da 403 `solo_registrados`. Para un registrado da la vista, `siguiente` y la gráfica (`puntuaciones_dias`, un punto por día).
  - **Borrar la cuenta:**
    - borra `puntuaciones`, `puntuaciones_dias` y `dias_torneo`, y las filas del periodo actual de `aciertos_mes`, `diario_semanas` y `torneos_fondeo`;
    - la fila de un mes anterior queda con `usuario` NULL, y la del torneo de una temporada anterior también con `sesion` NULL (en `cuenta.test.ts`).
- [ ] **Step 2:** `npm test -w @app/api -- puntuacion cuenta` → FAIL.
- [ ] **Step 3: Implementa `puntuacion.ts`.**
  - **Lectura:** lee las pendientes reveladas del usuario con `COLUMNAS_DECISION`, más `s.tipo` y `s.estado`, filtrando `tipo IN ('entrenamiento','fondeo') OR s.estado = 'terminada'`. Lee su puntuación y las de esos setups en una consulta (IN de hasta 60), y si ya había alguna puntuada de esos setups.
  - **Cálculo:** juega en memoria con `jugarPartida`; antes de la primera partida, `envejecer` por los días UTC desde `ultima`.
  - **Escritura:** un solo lote con las escrituras condicionadas de la decisión 3 del plan; `puntuaciones_dias` y `aciertos_mes` van con UPSERT.
  - **Enganches:**
    - `respuestas.ts` y `fondeo-jugar.ts` llaman tras guardar;
    - `diario.ts`, tras el lote de la 5.ª (y llama a `anotarSemanaDiario`);
    - `cuenta.ts`: en `fusionar`, nada (quedan pendientes); en `sentenciasBorrarUsuarios`, las sentencias nuevas antes de borrar `usuarios`.
  - **Ruta:** `GET /api/yo/rango` en `app.ts`.
- [ ] **Step 4:** el mismo comando → PASS; `npm test -w @app/api` entero → PASS (las pruebas que miran cuerpos exactos se ajustan añadiendo los campos nuevos).
- [ ] **Step 5: Escribe `api/scripts/puntuar-todo.ts`.**
  - Lee con `wrangler d1 execute entrenamiento --local --json --command` todas las respuestas pendientes de registrados, en orden global `(creada, id)`, con lo que necesita `aDecision`, en páginas de 5.000.
  - Juega con las mismas funciones del núcleo.
  - Escribe un `.sql` en `api/.wrangler/` y lo ejecuta con `--file`, igual que `cargar-local.ts`.
  - Es idempotente: solo toca `puntua IS NULL`.
- [ ] **Step 6:** `npm run puntuar-todo -w @app/api` en la base local → imprime cuántas puntuó. Una segunda vez → «0».
- [ ] **Step 7: Commit** «feat(api): puntuación al responder, al cerrar el examen y el reto diario, lo pendiente del invitado y la puntuación retroactiva».

### Task 7: Apodos, privacidad y perfil público en la API

**Files:**
- Create: `api/src/apodos.ts`, `api/src/perfiles.ts`
- Modify:
  - `api/src/app.ts`, `api/src/env.ts`, `api/src/cuenta.ts` (retener el apodo al borrar);
  - `api/wrangler.jsonc`, `api/wrangler.local.jsonc`, `api/vitest.config.ts` (`LIMITE_APODO`: 30 por 60 s).
- Test: `api/test/apodos.test.ts`, `api/test/perfiles.test.ts`

**Interfaces:**
- Consumes: tarea 3; `vistaRango` (tarea 6); `rachaDe` (`diario.ts`).
- Produces:
  - `GET /api/yo/apodo/libre?apodo=` → `{ libre: boolean; motivo?: "formato" | "no_permitido" | "cogido" }`.
  - `PUT /api/yo/apodo` `{ apodo }` → 200 `{ apodo, proximoCambio: string }`. Errores:
    - 400 `apodo_formato`;
    - 400 `apodo_no_permitido`;
    - 409 `apodo_cogido`;
    - 409 `apodo_plazo`, con `proximoCambio`.
  - `GET /api/yo/privacidad` → `{ apodo: string | null; proximoCambio: string | null; oculto: boolean; publica: boolean }`.
  - `PUT /api/yo/privacidad` `{ oculto?: boolean; publica?: boolean }` → lo mismo.
  - `GET /api/perfiles/:apodo` → `PerfilPublico` o 404 `perfil_no_disponible` (mismo cuerpo en los tres casos):

```ts
export interface PerfilPublico {
  apodo: string; rango: VistaRango;
  rankings: { tipo: "puntuacion" | "torneo" | "aciertos" | "diario"; puesto: number; total: number; cifra: number }[];   // periodo actual, solo donde sale
  publico?: {
    grafica: { fecha: string; puntuacion: number }[];
    aciertosMes: number | null;
    fondeos: { modo: "libre" | "torneo"; capital: number; saldo: number; pct: number | null; motivo: string | null; terminada: string | null }[];
    racha: { actual: number; maxima: number };
    diarios: { fecha: string; numero: number; rTotal: number }[];   // los 20 últimos
  };
}
```

  - `rankings` usa `posicionEn` de la tarea 9. Esta tarea deja `rankings: []` y la 9 lo rellena.

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **Apodo:**
    - elegir «Pepe_Trader» → 200 con `proximoCambio` dentro de 30 días;
    - otro usuario con «pepetr4der» → 409 `apodo_cogido`;
    - «Adm1n» → 400 `apodo_no_permitido`;
    - cambiarlo antes de 30 días → 409 `apodo_plazo`;
    - con `apodo_cambiado` de hace 31 días se puede, y el viejo queda en `apodos_retenidos` 30 días;
    - otro usuario no puede coger el retenido, pero su dueño sí cuando le vuelve a tocar cambio (Review Focus 5);
    - el invitado → 403;
    - `libre` con 31 consultas en un minuto → 429.
  - **Privacidad:** `PUT` cambia `oculto` y `publica`, y `GET` lo devuelve.
  - **Perfil:**
    - privado → `apodo`, `rango` y sin `publico`;
    - público → con `publico` y sin email ni ids de sesión de entrenamiento;
    - oculto, inexistente y borrado → el mismo 404 y el mismo cuerpo;
    - con otras mayúsculas («PEPE_TRADER») → el mismo perfil;
    - un invitado lo puede ver.
  - **Borrar la cuenta:** su apodo queda retenido 30 días sin dueño.
- [ ] **Step 2:** `npm test -w @app/api -- apodos perfiles` → FAIL.
- [ ] **Step 3: Implementa `apodos.ts` y `perfiles.ts`** y las rutas.
  - La unicidad la decide el índice `usuarios_apodo`: el error UNIQUE se traduce a 409 `apodo_cogido`, como en `crearReto`.
- [ ] **Step 4:** el mismo comando → PASS.
- [ ] **Step 5: Commit** «feat(api): apodos únicos y a prueba de suplantación, privacidad y perfil público».

### Task 8: Torneo de fondeo en la API

**Files:**
- Create: `api/src/torneo.ts`
- Modify:
  - `nucleo/src/fondeo.ts`;
  - `api/src/fondeo.ts`, `api/src/fondeo-jugar.ts`, `api/src/avisos.ts` (paso `cerrarTemporada`), `api/src/app.ts`, `api/src/http.ts` (códigos nuevos).
- Test: `nucleo/test/fondeo.test.ts`, `api/test/torneo.test.ts`

**Interfaces:**
- Consumes: `periodoDe("temporada", …)` (tarea 2), `fechaLocal` y `zonaValida` (`diario.ts` del núcleo), tablas de la tarea 5.
- Produces:

```ts
// nucleo/src/fondeo.ts
export const RIESGO_MIN_TORNEO = 0.25, RIESGO_MAX_TORNEO = 2, CAPITAL_TORNEO = 100_000, DIAS_VENTANA_TORNEO = 60,
  MIN_SETUPS_TORNEO = 40, DIAS_MINIMOS_TORNEO = 10;
export type ModoReto = "libre" | "torneo";
export type MotivoFinal = "superado" | "limite_total" | "limite_diario" | "fin_mes" | "abandonado" | "fin_temporada";
export function riesgoValido(riesgo: number, modo?: ModoReto): boolean;            // libre por defecto
export function aplicarDecision(e: EstadoFondeo, p: PasoReto, conObjetivo?: boolean): …;   // true por defecto; el torneo pasa false

// api/src/torneo.ts
export async function cerrarTemporada(db: D1Database, ahora: number): Promise<number>;   // cuentas cerradas (50 como mucho)
export async function cerrarSiAcabo(db: D1Database, f: FilaReto, ahora: number): Promise<boolean>;   // respaldo de la decisión 11
export async function anotarJugadaTorneo(db: D1Database, f: FilaReto, entra: boolean, saldo: number, final: MotivoFinal | null, ahora: number): Promise<void>;
```

  - **`POST /api/fondeo`** acepta `{ modo: "torneo", estilo, activos, zona }`, sin `capital` (va fijo).
    - 409 `ya_inscrito` si ya tiene fila en `torneos_fondeo` esa temporada;
    - 400 `zona` si la zona no es válida;
    - 422 `sin_meses` si ningún periodo de 60 días llega a 40 setups.
    - El modo libre no cambia.
  - **`GET /api/fondeo/actual?modo=`** y **`EstadoReto`** añaden:

```ts
modo: ModoReto;
torneo?: { temporada: string; cierra: string; dias: number; diasMinimos: 10; puesto: number | null; total: number };
```

  - **`FinalReto`** y **`FilaHistorialReto`** añaden `modo` y, en el torneo, `temporada` y `estadoTorneo`.

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **Núcleo:**
    - `riesgoValido(0.2,"torneo")` es false, y `riesgoValido(0.25,"torneo")` y `riesgoValido(2,"torneo")` son true;
    - `riesgoValido(2.05,"torneo")` es false;
    - `aplicarDecision` con `conObjetivo` false no da «superado» a +12 %, y sí da `limite_total` a −10 %.
  - **API:**
    - **Inscripción:**
      - crea el reto con 100.000 $, `modo = 'torneo'` y fila en `torneos_fondeo` con la zona;
      - una segunda inscripción en la misma temporada da 409 `ya_inscrito`, aunque la primera esté perdida;
      - un reto libre abierto no lo impide, y siguen abiertos los dos.
    - **Riesgo:** 2,5 % da 400.
    - **Sin objetivo:** pasar de +10 % no lo cierra.
    - **Pérdida:** romper −10 % deja `estado = 'perdida'`, y abandonar también, aunque fuera en positivo.
    - **Días operados:**
      - dos entradas el mismo día local suman 1;
      - «No entrar» no suma;
      - otra fecha local suma otra;
      - con la zona `Pacific/Auckland`, las fechas salen de esa zona.
    - **Sin inactividad:** una cuenta con `ultima` de hace 40 días sigue abierta.
    - **Fin de temporada:**
      - `cerrarTemporada` en la pasada del día 1 del mes impar cierra las abiertas con `fin_temporada` y estado `terminada`;
      - fuera de esa pasada no hace nada;
      - sin la tarea, responder tras el cierre da 409 `temporada_cerrada` y deja la cuenta cerrada con su saldo (Review Focus 4).
    - **`GET /api/fondeo/actual?modo=torneo`** trae `torneo.dias` y `torneo.cierra`.
- [ ] **Step 2:** `npm test -w @app/nucleo -- fondeo` y `npm test -w @app/api -- torneo` → FAIL.
- [ ] **Step 3: Implementa.**
  - `elegirMes` recibe los días de la ventana y el mínimo de setups.
  - `retoAbierto(db, usuario, modo)`: para el torneo no aplica `caducado` y sí `cerrarSiAcabo`.
  - `responderReto` valida el riesgo por el modo, pasa `conObjetivo` y llama a `anotarJugadaTorneo` en el mismo flujo.
  - `abandonarReto` deja «perdida».
  - `tareaProgramada` añade el paso aislado.
  - `puesto` y `total` usan `posicionEn` de la tarea 9: esta tarea los deja en `null` y `0`.
- [ ] **Step 4:** los dos comandos → PASS; `npm test -w @app/api` entero → PASS.
- [ ] **Step 5: Commit** «feat: torneo de fondeo ranked (una cuenta por temporada, riesgo del 0,25 al 2 %, días operados y cierre de temporada)».

### Task 9: Rankings en la API

**Files:**
- Create: `api/src/rankings.ts`
- Modify:
  - `api/src/app.ts`, `api/src/env.ts` (`SIN_CACHE_RANKINGS?`), `api/vitest.config.ts`;
  - `api/src/perfiles.ts` y `api/src/fondeo.ts` (rellenar posiciones).
- Test: `api/test/rankings.test.ts`

**Interfaces:**
- Consumes: tablas de las tareas 5 a 8; `periodoDe`, `periodoAnterior`, `rangoDe`, `esLeyendable`, `cumpleAciertos`, `DIAS_MINIMOS_TORNEO`.
- Produces:

```ts
export type TipoRanking = "puntuacion" | "torneo" | "aciertos" | "diario";
export interface FilaRanking { puesto: number; apodo: string | null; cifra: number; leyenda?: boolean; dias?: number; estado?: "en_curso" | "terminada" | "perdida" }   // apodo null = «Cuenta borrada»
export interface TuFila { puesto: number | null; total: number; cifra: number | null;
  motivo: null | "sin_apodo" | "oculto" | "calibrando" | "inactivo" | "faltan_dias" | "faltan_decisiones" | "sin_participar" | "perdida";
  falta?: number }   // días, decisiones o partidas que faltan
export interface Ranking { tipo: TipoRanking; periodo: string | null; cierra: string | null; filas: FilaRanking[]; tu: TuFila }
export async function verRanking(env: Env, usuario: Usuario, tipo: TipoRanking, periodo: "actual" | "anterior"): Promise<Response>;
export async function posicionEn(db: D1Database, tipo: TipoRanking, periodo: string | null, usuarioId: string): Promise<TuFila>;
```

- **Reglas por tipo:**
  - **puntuación:** `partidas >= 20` y `ultima` en los últimos 30 días. La cifra es la puntuación redondeada; no hay periodo anterior (`periodo=anterior` da 400).
  - **torneo:**
    - salen `en_curso` y `terminada`, ordenadas por saldo; la cifra es el %;
    - `perdida` no sale;
    - en el periodo actual salen todos con sus `dias`;
    - en uno cerrado, solo los que tienen 10 días o más; los demás reciben `faltan_dias`.
  - **aciertos:** `cumpleAciertos`, con la cifra `pct`.
  - **diario:** `retos >= 1`, con la cifra `r_total`.
  - **En todos:**
    - solo `apodo IS NOT NULL AND oculto = 0`, o `usuario IS NULL` en los periodos cerrados («Cuenta borrada»);
    - el puesto propio es 1 + los visibles que van delante (cifra mayor, o igual con `alcanzado` anterior);
    - el total son los visibles, más uno si tú no lo eres pero cumples.

- [ ] **Step 1: Escribe las pruebas que fallan,** con usuarios y totales sembrados por SQL:
  - **Orden y empates:** 3 visibles con puntuaciones 1700, 1650 y 1650 (alcanzados t1 y t2) salen en ese orden, y empata delante el de t1.
  - **Ocultos** (Review Focus 3):
    - uno de 1800 oculto no aparece y tu puesto no cambia;
    - el propio oculto ve `motivo: "oculto"` con su puesto estimado;
    - lo mismo sin apodo, con `"sin_apodo"`.
  - **Requisitos:**
    - con 7 partidas, `calibrando` y `falta: 13`;
    - con `ultima` de hace 31 días, `inactivo`.
  - **Leyenda:** con 12 visibles, solo los 10 primeros que sean experto o maestro llevan `leyenda`.
  - **Torneo:** el perdido no sale; en la temporada anterior, uno con 7 días no sale y su fila dice `faltan_dias` con `falta: 3`.
  - **Cuenta borrada:** una fila de un mes anterior con `usuario` NULL sale como `apodo: null`.
  - **Más de 100:** con 130 visibles, la lista trae 100, y el 120.º ve `puesto: 120` y `total: 130`.
  - **Caché:** sin `SIN_CACHE_RANKINGS`, un cambio de puntuación no cambia la lista en la segunda llamada, pero sí `tu`.
  - **Invitado:** 403.
  - **Perfil:** el perfil público de un visible trae su puesto y su cifra en `rankings`; `EstadoReto.torneo.puesto` viene relleno.
- [ ] **Step 2:** `npm test -w @app/api -- rankings` → FAIL.
- [ ] **Step 3: Implementa `rankings.ts`.**
  - Hay una consulta por tipo para la lista (`LIMIT 100`, unida a `usuarios`) y una `COUNT(*)` indexada para el puesto.
  - La caché sigue la decisión 7 del plan.
  - Ruta: `GET /api/rankings/:tipo?periodo=`.
  - Rellena `posicionEn` en perfiles y en el estado del torneo.
- [ ] **Step 4:** el mismo comando → PASS; `npm test -w @app/api` entero → PASS.
- [ ] **Step 5: Commit** «feat(api): los cuatro rankings con tu fila, ocultos que no cuentan, Leyenda y caché de 5 minutos».

### Task 10: La app, con puntuación, «Tu rango» y Rankings

**Files:**
- Create:
  - `app/src/rangos/TarjetaRango.tsx`, `app/src/rangos/TuRango.tsx`, `app/src/rangos/CambioPuntos.tsx`;
  - `app/src/rangos/avisoRango.ts`, `app/src/rangos/Rankings.tsx`, `app/src/rangos/formato.ts`.
- Modify:
  - `app/src/api/cliente.ts`, `app/src/api/tipos.ts`, `app/src/textos.ts`, `app/src/App.tsx`;
  - `app/src/componentes/BarraNavegacion.tsx`, `app/src/componentes/TarjetaResultado.tsx`;
  - `app/src/pantallas/Ejercicio.tsx`, `app/src/pantallas/Revision.tsx`, `app/src/pantallas/Repaso.tsx`, `app/src/pantallas/Inicio.tsx`;
  - `app/src/fondeo/JugarReto.tsx`, `app/src/diario/ResultadoDiario.tsx`, `app/src/test/renderizar.tsx`.
- Test: un `*.test.tsx` junto a cada componente nuevo, más `cliente.test.ts`, `TarjetaResultado.test.tsx` e `Inicio.test.tsx`.

**Interfaces:**
- Consumes: las respuestas de las tareas 6 y 9.
- Produces:
  - **Cliente:**

```ts
rango(): Promise<VistaRango & { siguiente: number | null; grafica: { fecha: string; puntuacion: number }[] }>;
ranking(tipo: TipoRanking, periodo: "actual" | "anterior"): Promise<Ranking>;
```

  - **Tipos:** espejo de `VistaRango`, `CambioPuntuacion`, `Ranking`, `FilaRanking` y `TuFila`. `ResultadoSetup` gana `puntuacion?` y `puntos?`.
  - **Formato:** `nombreRango(v: VistaRango): string` da «Avanzado II», «Leyenda» o «Calibrando 7/20».
  - **Aviso:** `avisarCambioRango(c: CambioPuntuacion, avisar: (t) => void, vibrar?: boolean): void` lanza la celebración al subir de división o rango, el aviso sobrio al bajar y nada si no cambia. Usa la vibración de `revelacion.ts`.

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **`CambioPuntos`:** muestra «+12» en verde, «−8» en rojo con U+2212 y «±0» en gris, con una etiqueta accesible («+12 puntos»).
  - **`TarjetaResultado`:** con `puntuacion` muestra el cambio junto al resultado; el invitado no lo ve.
  - **Revision del examen:** cada fila con su `puntos` y el total arriba. El reto diario, el total de los 5. El repaso, el guardado.
  - **`avisarCambioRango`:** de intermedio I a avanzado III → celebración «¡Subes a Avanzado III!»; de II a III → sobrio «Bajas a Intermedio III»; sin cambio → nada.
  - **`TarjetaRango` en Inicio:** «Avanzado II · 1.684» o «Calibrando 7/20», con enlace a `/rango`; el invitado no la ve.
  - **`TuRango`:** rango, puntuación, «Te faltan 34 puntos para Avanzado I», la gráfica, la escalera y la frase exacta de la spec §9.
  - **`Rankings`:**
    - 4 pestañas (Puntuación, Torneo de fondeo, Aciertos, Reto diario) y «Este periodo / El anterior» (sin «anterior» en Puntuación);
    - «Cierra el …» en hora local;
    - las filas con puesto, apodo (enlace a `/jugador/{apodo}`) y cifra;
    - «Cuenta borrada» sin enlace, y «Leyenda» con su distintivo;
    - tu fila fija abajo, con el texto de cada `motivo` (p. ej. «Estarías el 347. Elige un apodo para aparecer» con un botón a Ajustes);
    - el invitado ve solo el candado;
    - estados de cargando, vacío y error.
  - **Barra:** Inicio · Entrenar · Rankings · Perfil, con el icono `Trophy`.
- [ ] **Step 2:** `npm test -w @app/app -- rangos TarjetaResultado Inicio BarraNavegacion cliente` → FAIL.
- [ ] **Step 3: Implementa.**
  - **Rutas:** `/rankings` y `/rango`.
  - **Gráfica de `TuRango`:** con `lightweight-charts`, como `CurvaSaldo`, y los colores de `graficos/temas.ts`.
  - **Aviso:** se llama en el ejercicio, el reto, el cierre del examen y el reto diario cuando llega `puntuacion`.
- [ ] **Step 4:** el mismo comando → PASS; `npm test -w @app/app` entero → PASS; `npm run tipos -w @app/app` limpio.
- [ ] **Step 5: Commit** «feat(app): el «+12», el aviso de rango, «Tu rango», la tarjeta de Inicio y la pestaña Rankings».

### Task 11: La app, con apodo, privacidad y perfil público

**Files:**
- Create: `app/src/rangos/CampoApodo.tsx`, `app/src/rangos/PrivacidadRankings.tsx`, `app/src/rangos/PerfilPublico.tsx`
- Modify: `app/src/api/cliente.ts`, `app/src/api/tipos.ts`, `app/src/textos.ts`, `app/src/App.tsx`, `app/src/pantallas/Ajustes.tsx`, `app/src/pantallas/Perfil.tsx`, `app/src/rangos/Rankings.tsx`
- Test: un `*.test.tsx` por componente, más `Perfil.test.tsx` y `Ajustes.test.tsx`.

**Interfaces:**
- Consumes: tarea 7.
- Produces (cliente):

```ts
apodoLibre(apodo: string): Promise<{ libre: boolean; motivo?: string }>;
cambiarApodo(apodo: string): Promise<{ apodo: string; proximoCambio: string }>;
privacidad(): Promise<Privacidad>;
cambiarPrivacidad(p: Partial<Pick<Privacidad, "oculto" | "publica">>): Promise<Privacidad>;
perfil(apodo: string): Promise<PerfilPublico>;   // 404 → ErrorApi «perfil_no_disponible»
```

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **`CampoApodo`:**
    - comprueba si está libre 400 ms después de dejar de escribir;
    - muestra «De 4 a 20 letras, números o _», «Ese apodo ya está cogido» o «Ese apodo no está permitido»;
    - antes de guardar el primero avisa «Después podrás cambiarlo una vez cada 30 días»;
    - con el plazo en marcha muestra «Podrás cambiarlo el 24 nov» y desactiva el botón.
  - **`PrivacidadRankings`:**
    - los interruptores «Ocultarme de los rankings» y «Cuenta pública», con su línea de explicación;
    - si falla al guardar, vuelve al valor anterior con un aviso;
    - el invitado no ve la sección.
  - **`PerfilPublico` (`/jugador/:apodo`):**
    - privado → apodo, rango y las cifras de los rankings;
    - público → además la gráfica, el % del mes, los fondeos (libres y del torneo, con su motivo) y la racha con los retos diarios;
    - 404 → «Este perfil no está disponible».
  - **Perfil:** el apodo y el rango arriba, con acceso a «Tu rango»; sin apodo, «Elige tu apodo», que lleva a Ajustes.
  - **Rankings:** la primera visita sin apodo ofrece el `CampoApodo` en un diálogo.
- [ ] **Step 2:** `npm test -w @app/app -- CampoApodo PrivacidadRankings PerfilPublico Perfil Ajustes Rankings` → FAIL.
- [ ] **Step 3: Implementa.** Ajustes gana la sección «Rankings y privacidad», con `CampoApodo` y `PrivacidadRankings`, antes de «Avisos del reto diario». Ruta nueva: `/jugador/:apodo`.
- [ ] **Step 4:** el mismo comando → PASS; `npm test -w @app/app` entero → PASS.
- [ ] **Step 5: Commit** «feat(app): apodo, ocultarse, cuenta pública y perfil público».

### Task 12: La app, con el torneo de fondeo

**Files:**
- Modify:
  - `app/src/fondeo/ConfigurarReto.tsx`, `app/src/fondeo/BarraRiesgo.tsx`, `app/src/fondeo/riesgo.ts`;
  - `app/src/fondeo/CabeceraReto.tsx`, `app/src/fondeo/JugarReto.tsx`, `app/src/fondeo/FinalReto.tsx`, `app/src/fondeo/HistorialRetos.tsx`;
  - `app/src/api/cliente.ts`, `app/src/api/tipos.ts`, `app/src/textos.ts`, `app/src/App.tsx`.
- Test: los `*.test.tsx` de esos componentes, más `riesgo.test.ts`.

**Interfaces:**
- Consumes: tarea 8.
- Produces:
  - **Riesgo:** `PASOS_TORNEO: readonly number[]` (los de `PASOS_RIESGO` entre 0,25 y 2) y `pasosDe(modo: ModoReto): readonly number[]`.
  - **Cliente:**
    - `crearReto` acepta `{ modo: "torneo"; estilo; activos; zona }`;
    - `retoActual(modo?: ModoReto)`.
  - **Rutas:** `/fondeo/jugar` (libre) y `/fondeo/torneo` (torneo), las dos con `JugarReto modo=…`.

- [ ] **Step 1: Escribe las pruebas que fallan:**
  - **`ConfigurarReto`:**
    - el selector «Libre / Torneo ranked» con la explicación de la spec §8.1;
    - en el torneo no hay capital (sale «100.000 $»);
    - al empezar, el diálogo «Si te inscribes en este torneo, no podrás apuntarte a otro hasta que acabe, el {fecha}. ¿Estás seguro?», con «Inscribirme» y «Cancelar»;
    - Cancelar no crea nada;
    - con una cuenta del torneo abierta y un libre abierto, salen las dos tarjetas «Seguir»;
    - con `ya_inscrito`, el texto «Ya participas en el torneo de esta temporada».
  - **`BarraRiesgo` en el torneo:** el control va de 0,25 % a 2 %, y un `riesgoReto` guardado de 5 % empieza en 2 %.
  - **Cabecera:** el distintivo «Torneo», «Día 7 de 10» y «Cierra el 31 dic», con el puesto «3.º de 41».
  - **Salir del torneo:** el diálogo dice «La cuenta quedará perdida, vayas como vayas».
  - **`FinalReto` del torneo:** «Perdida», o el % con el puesto y «No clasificado: 7 de 10 días» si toca.
  - **`HistorialRetos`:** el distintivo y la temporada.
- [ ] **Step 2:** `npm test -w @app/app -- fondeo riesgo` → FAIL.
- [ ] **Step 3: Implementa.** La zona sale de `zonaDispositivo()` (`diario/fecha.ts`).
- [ ] **Step 4:** el mismo comando → PASS; `npm test -w @app/app` entero → PASS.
- [ ] **Step 5: Commit** «feat(app): el torneo de fondeo (inscripción con aviso, riesgo del 0,25 al 2 %, días y puesto)».

### Task 13: De extremo a extremo, capturas, siembra local y documentos

**Files:**
- Create:
  - `app/e2e/rangos.spec.ts`, `app/e2e/capturas-hito-8.spec.ts`;
  - `api/scripts/sembrar-rankings.ts`;
  - `docs/capturas/hito-8/`.
- Modify:
  - `app/e2e/ayudas.ts`, `app/e2e/accesibilidad.spec.ts`;
  - `api/package.json`, `api/README.md`;
  - la spec del hito 8 (sección «Resultado»), `docs/superpowers/specs/2026-09-26-rangos-rankings-competiciones-design.md` (nota: el fondeo competitivo pasa al torneo del hito 8) y `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` §16 (hitos 8 y 9).

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: `npm run sembrar-rankings -w @app/api [-- --borrar]` (decisión 14 del plan).

- [ ] **Step 1: Escribe las pruebas e2e** en `rangos.spec.ts`, con `comoRegistrado`:
  - responde un setup y ve «+…»;
  - tras 20, la tarjeta de Inicio pasa de «Calibrando 20/20» a un rango;
  - elige apodo en Ajustes y se ve en Rankings con su fila;
  - se oculta y desaparece de la lista, con «Estarías el …»;
  - abre el perfil de otro jugador sembrado, público y privado;
  - se inscribe en el torneo con su aviso, entra en una operación y ve «Día 1 de 10»;
  - el invitado ve el candado en Rankings.
  - Además, `accesibilidad.spec.ts` añade `/rankings`, `/rango`, `/jugador/{apodo}`, Ajustes con la sección nueva y la configuración del torneo, en claro y oscuro.
- [ ] **Step 2:** con el servidor local en marcha y `npm run build:local -w @app/app`, ejecuta `npx playwright test --reporter=line` en `app/` → todas pasan (las saltadas a propósito siguen saltadas).
- [ ] **Step 3: Haz las capturas** (`capturas-hito-8.spec.ts`, etiqueta `@capturas`) de Rankings, «Tu rango», el perfil público, Ajustes y el torneo, en móvil y ordenador, claro y oscuro. Se guardan en `docs/capturas/hito-8/`.
- [ ] **Step 4: Documenta:**
  - en la spec del hito 8, una sección «Resultado» con los números de las pruebas, las constantes de la simulación y lo aplazado;
  - en la spec de rangos y en la de fase 1 §16, las notas sobre el fondeo competitivo;
  - en `api/README.md`, `simular-rangos`, `puntuar-todo` y `sembrar-rankings`.
- [ ] **Step 5:** `npm test --workspaces --if-present -- --testTimeout=30000` → todo PASS; `npm run tipos` en los tres paquetes, limpio.
- [ ] **Step 6: Commit** «test(app): rangos y rankings en el navegador, accesibilidad y capturas; siembra local y resultado del hito 8».
