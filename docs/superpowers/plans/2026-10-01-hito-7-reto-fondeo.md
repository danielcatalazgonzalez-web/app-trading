# Hito 7 — Reto de fondeo simulado: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un reto de fondeo simulado sobre un mes real: el servidor elige el mes y la lista y aplica las reglas en cada decisión; la app lo juega, lo cierra y lo revisa sin recibir nunca nada que adelante cómo acaba un setup.

**Architecture:** las reglas son funciones puras del núcleo (`nucleo/src/fondeo.ts`) que usan la API y las pruebas. La fábrica exporta `privado/tiempos.json` (momento y cierre de cada setup) y el cargador los mete en dos columnas nuevas de `setups` (migración 0004). La API añade la tabla `retos_fondeo` y las rutas `/api/fondeo…`; las decisiones del reto van por `POST /api/respuestas` con `riesgo`. La app tiene sus pantallas nuevas en `app/src/fondeo/`.

**Tech Stack:** TypeScript, Cloudflare Workers (D1, R2), zod, Vitest con `@cloudflare/vitest-plugin`, React 19 + react-router + Radix, Playwright + axe; Python 3.12 + pytest (fábrica, con `uv run`).

**Spec:** `docs/superpowers/specs/2026-09-26-hito-7-reto-fondeo-design.md`

## Global Constraints

- Rama `hito-7` en la carpeta normal (sin worktree), como los hitos anteriores.
- Python siempre con `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run …` desde `fabrica/`.
- Importes en **céntimos enteros** en el núcleo, la base de datos y la API; solo la petición de crear lleva `capital` en dólares. El % final, con dos decimales.
- Capitales: 10.000, 25.000, 50.000, 100.000 o 200.000 $. Riesgo: 0,25, 0,5, 1 o 2 % del saldo actual. Objetivo +10 % del capital; límite diario 5 % del saldo al empezar el día UTC; límite total 10 % del capital.
- Lista: ventanas de 30 días naturales, 12 candidatos, mínimo 20 setups, como mucho 5 por día UTC. Un reto abierto a la vez; se cierra solo tras 30 días sin jugar.
- `momento` y `cierre` nunca salen en una respuesta de la API ni en un fichero público; durante el reto, la app no recibe ninguna fecha de mercado.
- Todas las rutas del reto son solo para registrados: 403 `solo_registrados`.
- D1: como mucho 100 parámetros por consulta. Las listas se insertan con INSERT de varias filas (33 por sentencia, 99 parámetros), para no pasar de unas 50 consultas por petición.
- CPU del Worker: 10 ms (plan gratuito).
- Textos en español, en `app/src/textos.ts` (sección `T.fondeo`), con las frases exactas de la spec §9.
- Sin dependencias nuevas.
- Cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisiones del plan (donde la spec no llega)

1. **Índice `setups_fondeo (reserva, activo, estilo, momento)`**, con `reserva` delante (la spec dice `(activo, estilo, momento)`): el reto filtra `reserva = 0` y el hito 9 filtrará `reserva = 1`.
2. **El reto nunca envía el resultado del lado contrario a la estrategia.** Sus minutos y su `toca` pueden caer después del inicio del siguiente setup y adelantarlo (§6). En el reto, el «después» lleva `resultado` (el lado de la estrategia) en vez de `compra` y `venta`.
3. **En Progreso, las decisiones del reto cuentan al cerrarse**, como las del examen, porque la fila de `respuestas` guarda los dos lados. La consulta de Progreso ya deja fuera las sesiones abiertas que no son de Entrenar; al cerrar un reto sube `progreso_version`.
4. **También se entrega el «antes» de un setup ya respondido** del reto, porque lo pide el repaso del final. El de uno sin responder, solo si es el que toca y el reto sigue abierto.
5. **El cambio en $ y la curva no se guardan:** se recalculan repitiendo las decisiones con `repetirReto`, que da siempre lo mismo. Así, a `respuestas` solo se le añade `riesgo`, como dice la spec.
6. **Si los datos de esos activos abarcan 30 días o menos**, el único candidato empieza en la primera fecha. Así las pruebas con pocos setups son deterministas.
7. **La inactividad también se comprueba al responder:** en una pestaña abierta 31 días, la jugada no cuenta (409 `reto_cerrado`).
8. **`momento` se guarda como `"YYYY-MM-DDTHH:MM:SSZ"`** (UTC), para ordenarlo y compararlo como texto.
9. **La curva del final dibuja el objetivo y el límite total.** El límite diario cambia cada día y no se dibuja.
10. **Queda fuera:** una sesión de Entrenar aparcada *antes* de crear el reto puede contener un setup que luego entre en él, y responderla lo revelaría. Es raro (como mucho 5 sesiones aparcadas frente a 118.800 setups) y el usuario no sabe cuáles son; se puede revisar en el hito 8 si hace falta.

## Review Focus

1. **Pestaña abierta más de 30 días:** la jugada no cuenta y el reto se cierra como abandonado. Prueba en la tarea 5.
2. **Lado contrario del resultado:** no lo envían ni la respuesta del reto ni el repaso, y Progreso no ve las decisiones de un reto abierto. Pruebas en las tareas 5 y 6.
3. **Borrar la cuenta con un reto:** se borra todo, sin fallo de claves ajenas. Prueba en la tarea 3.
4. **El último setup alcanza el objetivo:** el final es «superado», no «se acabó el mes». Prueba en la tarea 5.
5. **El invitado entra en `/fondeo` por la dirección:** ve el candado y el botón de registro, nunca un error. Prueba en la tarea 7.

---

### Task 1: Las reglas del reto en el núcleo

**Files:**
- Create: `nucleo/src/fondeo.ts`
- Modify: `nucleo/src/index.ts` (`export * from "./fondeo";`)
- Test: `nucleo/test/fondeo.test.ts`

**Interfaces:**
- Produces (desde `@app/nucleo`):

```ts
export const CAPITALES = [10_000, 25_000, 50_000, 100_000, 200_000] as const;   // $
export const RIESGOS = [0.25, 0.5, 1, 2] as const;                              // % del saldo
export const MIN_SETUPS_RETO = 20, MAX_POR_DIA_RETO = 5, DIAS_VENTANA = 30, CANDIDATOS_RETO = 12, DIAS_INACTIVIDAD = 30;
export type MotivoFinal = "superado" | "limite_total" | "limite_diario" | "fin_mes" | "abandonado";
export interface EstadoFondeo { capital: number; saldo: number; saldoDia: number; dia: string | null; respondidos: number }   // céntimos; dia "YYYY-MM-DD"
export interface PasoReto { riesgo: number | null; r: number; dia: string }   // riesgo null = no entrar
export interface CandidatoReto { id: string; activo: string; momento: string; cierre: number }   // cierre en minutos
export function estadoInicial(capitalDolares: number): EstadoFondeo;
export function aplicarDecision(e: EstadoFondeo, p: PasoReto): { estado: EstadoFondeo; cambio: number; final: MotivoFinal | null };
export function repetirReto(capitalDolares: number, pasos: PasoReto[]): { estado: EstadoFondeo; cambios: number[]; curva: number[]; final: MotivoFinal | null };
export function pctFinal(saldo: number, capital: number): number;
export function iniciosVentanas(primera: string, ultima: string, n: number, azar: () => number): string[];
export function construirListaReto(candidatos: CandidatoReto[], vistos: ReadonlySet<string>, semilla: number): CandidatoReto[];
export function elegirVentana(listas: { lista: CandidatoReto[]; vistos: number }[], azar: () => number): number | null;
export function posicionDia(momentos: string[], indice: number): { dia: number; dias: number; hoy: number; hoyTotal: number };
export function recorteDespues(setup: { momento: string }, siguienteMismoActivo: { momento: string } | null): number | null;   // segundos
export function recortarVelas<T extends Partial<Record<Temporalidad, Vela[]>>>(velas: T, limite: number | null): T;
export type FilaRevisionFondeo = RevisionExamen["setups"][number] & { riesgo: number | null; cambio: number };
export interface RevisionFondeo extends Omit<RevisionExamen, "setups"> { setups: FilaRevisionFondeo[] }
```

- [ ] **Step 1: Write the failing tests** (`nucleo/test/fondeo.test.ts`)

```ts
import { describe, expect, it } from "vitest";
import {
  type CandidatoReto, aplicarDecision, construirListaReto, elegirVentana, estadoInicial, iniciosVentanas, pctFinal,
  posicionDia, recortarVelas, recorteDespues, repetirReto,
} from "../src/fondeo";

const paso = (riesgo: number | null, r: number, dia = "2024-03-04") => ({ riesgo, r, dia });
const con = (saldo: number, saldoDia = saldo) => ({ ...estadoInicial(10_000), saldo, saldoDia, dia: "2024-03-04" });

describe("aplicarDecision", () => {
  it("el riesgo es un % del saldo del momento: se acumula, en céntimos", () => {
    const uno = aplicarDecision(estadoInicial(10_000), paso(1, 2));
    expect([uno.cambio, uno.estado.saldo, uno.estado.respondidos]).toEqual([20_000, 1_020_000, 1]);
    expect(aplicarDecision(uno.estado, paso(1, 2)).cambio).toBe(20_400);
  });
  it("redondeo simétrico al céntimo", () => {
    expect(aplicarDecision(con(1_000_200), paso(0.25, 1)).cambio).toBe(2_501);    // 2.500,5
    expect(aplicarDecision(con(1_000_200), paso(0.25, -1)).cambio).toBe(-2_501);
  });
  it("no entrar no cambia el saldo, pero cuenta y cambia el día", () => {
    const { estado, cambio, final } = aplicarDecision(con(1_000_000), paso(null, -3, "2024-03-05"));
    expect([cambio, estado.saldo, estado.dia, estado.respondidos, final]).toEqual([0, 1_000_000, "2024-03-05", 1, null]);
  });
  it("cambio de día: antes de aplicar, el saldo al empezar el día pasa a ser el actual", () => {
    let e = aplicarDecision(estadoInicial(10_000), paso(2, -1, "2024-03-04")).estado;   // 980.000
    expect(e.saldoDia).toBe(1_000_000);
    e = aplicarDecision(e, paso(2, -1, "2024-03-05")).estado;
    expect(e.saldoDia).toBe(980_000);
  });
  it("límite total justo en el borde y a un céntimo", () => {
    expect(aplicarDecision(con(940_000), paso(1, -(40_000 / 9_400))).final).toBe("limite_total");   // 900.000
    expect(aplicarDecision(con(940_000), paso(1, -(39_999 / 9_400))).final).toBeNull();             // 900.001
  });
  it("límite diario justo en el borde y a un céntimo", () => {
    expect(aplicarDecision(con(1_000_000), paso(1, -5)).final).toBe("limite_diario");               // 950.000
    expect(aplicarDecision(con(1_000_000), paso(1, -4.9999)).final).toBeNull();                     // 950.001
  });
  it("el total va antes que el diario, y el objetivo al final", () => {
    expect(aplicarDecision(con(1_000_000), paso(1, -10)).final).toBe("limite_total");               // 900.000: los dos
    expect(aplicarDecision(con(1_000_000), paso(1, 10)).final).toBe("superado");                    // 1.100.000
    expect(aplicarDecision(con(1_000_000), paso(1, 9.9999)).final).toBeNull();                      // 1.099.999
  });
});

describe("repetirReto y pctFinal", () => {
  it("repite las decisiones, se para en el primer final y da los cambios y la curva", () => {
    const { estado, cambios, curva, final } = repetirReto(10_000, Array.from({ length: 8 }, () => paso(2, 1)));
    expect(final).toBe("superado");
    expect(curva).toEqual([1_020_000, 1_040_400, 1_061_208, 1_082_432, 1_104_081]);
    expect(cambios).toEqual([20_000, 20_400, 20_808, 21_224, 21_649]);
    expect([estado.saldo, estado.respondidos]).toEqual([1_104_081, 5]);
  });
  it("% final con dos decimales", () => {
    expect(pctFinal(1_104_081, 1_000_000)).toBe(10.41);
    expect(pctFinal(945_678, 1_000_000)).toBe(-5.43);
    expect(pctFinal(1_000_000, 1_000_000)).toBe(0);
  });
});

const c = (id: string, activo: string, momento: string, cierre = 30): CandidatoReto => ({ id, activo, momento, cierre });

describe("construirListaReto", () => {
  it("ordena por momento y quita los vistos", () => {
    const lista = construirListaReto([c("b", "x", "2024-03-04T12:00:00Z"), c("a", "x", "2024-03-04T10:00:00Z"),
      c("v", "y", "2024-03-04T11:00:00Z")], new Set(["v"]), 1);
    expect(lista.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("del mismo activo salta el que empieza antes de que se cierre el último que se quedó", () => {
    const lista = construirListaReto([c("a", "x", "2024-03-04T10:00:00Z", 90), c("b", "x", "2024-03-04T11:00:00Z"),
      c("c", "x", "2024-03-04T11:30:00Z"), c("d", "y", "2024-03-04T10:30:00Z")], new Set(), 1);
    expect(lista.map((s) => s.id)).toEqual(["a", "d", "c"]);
  });
  it("los vistos se quitan antes de mirar los solapes", () => {
    const lista = construirListaReto([c("v", "x", "2024-03-04T10:00:00Z", 120), c("b", "x", "2024-03-04T11:00:00Z")], new Set(["v"]), 1);
    expect(lista.map((s) => s.id)).toEqual(["b"]);
  });
  it("como mucho 5 por día UTC, elegidos al azar y sin cambiar el orden", () => {
    const dia = Array.from({ length: 8 }, (_, i) => c(`s${i}`, `a${i}`, `2024-03-04T${String(10 + i).padStart(2, "0")}:00:00Z`));
    const otro = c("t", "a0", "2024-03-05T10:00:00Z");
    const lista = construirListaReto([...dia, otro], new Set(), 7);
    expect(lista).toHaveLength(6);
    expect(lista.at(-1)!.id).toBe("t");
    expect(lista.map((s) => s.momento)).toEqual([...lista.map((s) => s.momento)].sort());
    expect(construirListaReto([...dia, otro], new Set(), 7)).toEqual(lista);   // misma semilla, misma lista
  });
});

describe("ventanas", () => {
  it("inicios entre la primera fecha y la última menos 30 días", () => {
    expect(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 12, () => 0.5)).toHaveLength(12);
    expect(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 1, () => 0)).toEqual(["2024-01-01T00:00:00Z"]);
    expect(Date.parse(iniciosVentanas("2024-01-01T00:00:00Z", "2024-06-30T00:00:00Z", 1, () => 0.999999)[0]))
      .toBeLessThanOrEqual(Date.parse("2024-05-31T00:00:00Z"));
  });
  it("con 30 días de datos o menos, un solo inicio: la primera fecha", () => {
    expect(iniciosVentanas("2024-03-01T00:00:00Z", "2024-03-20T00:00:00Z", 12, Math.random)).toEqual(["2024-03-01T00:00:00Z"]);
  });
  it("elige, de las que llegan a 20, la de menos vistos; si empatan, al azar; si ninguna, null", () => {
    const de = (n: number) => Array.from({ length: n }, (_, i) => c(`s${i}`, "x", "2024-03-04T10:00:00Z"));
    expect(elegirVentana([{ lista: de(25), vistos: 3 }, { lista: de(19), vistos: 0 }, { lista: de(30), vistos: 1 }], () => 0)).toBe(2);
    expect(elegirVentana([{ lista: de(20), vistos: 1 }, { lista: de(22), vistos: 1 }], () => 0.99)).toBe(1);
    expect(elegirVentana([{ lista: de(19), vistos: 0 }], () => 0)).toBeNull();
  });
});

describe("posición del día y recorte del «después»", () => {
  const momentos = ["2024-03-04T10:00:00Z", "2024-03-04T12:00:00Z", "2024-03-04T15:00:00Z", "2024-03-06T09:00:00Z", "2024-03-06T11:00:00Z"];
  it("Día 2 de 2 · 1 de 2 hoy", () => {
    expect(posicionDia(momentos, 3)).toEqual({ dia: 2, dias: 2, hoy: 1, hoyTotal: 2 });
    expect(posicionDia(momentos, 0)).toEqual({ dia: 1, dias: 2, hoy: 1, hoyTotal: 3 });
    expect(posicionDia(momentos, 5)).toEqual({ dia: 2, dias: 2, hoy: 2, hoyTotal: 2 });   // terminado: el último
    expect(posicionDia([], 0)).toEqual({ dia: 0, dias: 0, hoy: 0, hoyTotal: 0 });
  });
  it("solo las velas que se cierran antes del siguiente setup del mismo activo", () => {
    expect(recorteDespues({ momento: momentos[0] }, { momento: "2024-03-04T22:00:00Z" })).toBe(43_200);
    expect(recorteDespues({ momento: momentos[0] }, null)).toBeNull();
    type V = [number, number, number, number, number, number];
    const velas = {
      M5: Array.from({ length: 289 }, (_, i): V => [i * 300, 0, 1, -1, 0, 1]),
      H1: [[39_600, 0, 1, -1, 0, 1], [43_200, 0, 1, -1, 0, 1]] as V[],
    };
    const recortadas = recortarVelas(velas, 43_200);
    expect(recortadas.M5!.at(-1)![0]).toBe(42_900);
    expect(recortadas.H1!.map((v) => v[0])).toEqual([39_600]);
    expect(recortarVelas(velas, null)).toEqual(velas);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/nucleo -- fondeo`
Expected: FAIL, «Cannot find module '../src/fondeo'» o equivalente.

- [ ] **Step 3: Implementa `nucleo/src/fondeo.ts`** con las interfaces de arriba. Lo que las pruebas no fijan del todo:
  - `estadoInicial(c)`: `capital = saldo = saldoDia = c * 100`, `dia = null`, `respondidos = 0`.
  - `aplicarDecision`, en este orden:
    1. si `e.dia !== null && p.dia > e.dia`, `saldoDia = saldo`;
    2. `cambio = riesgo === null ? 0 : redondeoSimetrico(r * riesgo * saldo / 100)`, con `redondeoSimetrico(x) = Math.sign(x) * Math.round(Math.abs(x))`;
    3. aplica el cambio, pone `dia = p.dia` y suma 1 a `respondidos`;
    4. comprobaciones en enteros: `saldo * 10 <= capital * 9` → `limite_total`; `saldo * 20 <= saldoDia * 19` → `limite_diario`; `saldo * 10 >= capital * 11` → `superado`.
  - `pctFinal = Math.round((saldo / capital - 1) * 10_000) / 100`.
  - `iniciosVentanas`: `limite = ultima − 30 días`; si `limite <= primera`, `[primera]`. Si no, `n` instantes `primera + azar() × (limite − primera)`, en ISO sin milisegundos (`.replace(/\.\d{3}Z$/, "Z")`).
  - `construirListaReto`, en este orden:
    1. ordena por `momento` y después por `id`;
    2. quita los `vistos`;
    3. por activo, quita un setup si su `momento` es anterior a `momento + cierre` del último que se quedó;
    4. agrupa por `momento.slice(0, 10)`; en un día con más de 5, se quedan 5 sorteados con `crearAleatorio(semilla)` (`./aleatorio`), sin cambiar el orden.
  - `elegirVentana`: los índices con `lista.length >= MIN_SETUPS_RETO`; de ellos, el de menos `vistos`; si empatan, `empatados[Math.floor(azar() * empatados.length)]`.
  - `posicionDia`: los días UTC en orden. Usa `i = Math.min(indice, momentos.length − 1)`; `hoy` es la posición de `i` dentro de su día.
  - `recortarVelas`: se quedan las velas con `t + DURACION[tf] <= limite`, con `DURACION = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 }`.

- [ ] **Step 4: Run the tests and the types**

Run: `npm test -w @app/nucleo && npm run tipos -w @app/nucleo`
Expected: PASS (las 70 de antes y las nuevas) y tipos sin errores.

- [ ] **Step 5: Commit**

```bash
git add nucleo/src/fondeo.ts nucleo/src/index.ts nucleo/test/fondeo.test.ts
git commit -m "feat(nucleo): reglas del reto de fondeo (decisiones en céntimos, límites, lista del mes y recorte del después)"
```

---

### Task 2: La fábrica exporta los tiempos

**Files:**
- Modify: `fabrica/src/fabrica/generar.py` (`_generar_en`)
- Modify: `fabrica/README.md` (lista de ficheros de la salida)
- Test: `fabrica/tests/test_generar.py`

**Interfaces:**
- Produces: `salida/<id>/privado/tiempos.json` = `{"v": 1, "setups": {id: ["YYYY-MM-DDTHH:MM:SSZ", cierre]}}` con **todos** los setups (públicos y reserva). `cierre = s.propio.minutos`: los minutos hasta que se resuelve la operación en la dirección de la estrategia.

- [ ] **Step 1: Write the failing test** (añade `import csv` si no está)

```python
def test_tiempos_de_todos_los_setups_solo_en_privado(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    raiz = tmp_path / "salida"
    _generar(raiz, carpeta_datos)
    carpeta = raiz / "prueba"
    tiempos = json.loads((carpeta / "privado" / "tiempos.json").read_text(encoding="utf-8"))
    assert tiempos["v"] == 1
    with open(carpeta / "auditoria.csv", encoding="utf-8") as f:
        filas = list(csv.DictReader(f))
    assert set(tiempos["setups"]) == {f["id"] for f in filas}   # públicos y reserva
    for f in filas:
        momento, cierre = tiempos["setups"][f["id"]]
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", momento)
        assert pd.Timestamp(momento) == pd.Timestamp(f["momento_utc"])
        despues = _leer(carpeta / "privado" / "despues" / f"{f['id']}.json.gz")
        assert cierre == despues["compra" if f["direccion"] == "1" else "venta"]["minutos"]
    assert not list((carpeta / "publico").rglob("tiempos*"))
```

- [ ] **Step 2: Run it to verify it fails**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest tests/test_generar.py -k tiempos -v`
Expected: FAIL con `FileNotFoundError` (no existe `tiempos.json`).

- [ ] **Step 3: Implementa** en `_generar_en`: dentro del bucle de los setups, rellena `tiempos[s.id] = [s.momento.strftime("%Y-%m-%dT%H:%M:%SZ"), int(s.propio.minutos)]`, y escríbelo junto a `reserva.json` con `json.dumps({"v": 1, "setups": tiempos})`. En el README, añade `privado/tiempos.json` (momento y cierre de cada setup, para el reto de fondeo; nunca público) a la lista de la salida.

- [ ] **Step 4: Run all the fábrica tests**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest`
Expected: PASS (163 + 1). La prueba antichivatos de siempre, que comprueba que ningún «antes» público tiene fechas, sigue pasando.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/generar.py fabrica/tests/test_generar.py fabrica/README.md
git commit -m "feat(fabrica): privado/tiempos.json con el momento y el cierre de cada setup (para el reto de fondeo)"
```

> Desde aquí se puede lanzar en segundo plano el paso 1 de la tarea 10 (generar de nuevo, unos 35 minutos); la tarea 10 solo necesita que haya terminado.

---

### Task 3: Migración 0004 y carga de los tiempos

**Files:**
- Create: `api/migraciones/0004_fondeo.sql`
- Modify: `api/src/catalogo.ts` (`FilaSetup`, `filaDeCatalogo`, `SQL_INSERTAR_SETUP`, `valoresFila`)
- Modify: `api/scripts/plan-carga.ts` (`COLUMNAS`; `literal(null)` → `NULL`)
- Modify: `api/scripts/salida.ts` (`leerActivo` lee `privado/tiempos.json`)
- Modify: `api/scripts/cargar-local.ts` (aviso de setups sin tiempos)
- Modify: `api/src/cuenta.ts` (`borrarCuenta` borra primero `retos_fondeo`)
- Modify: `api/test/ayudas.ts` (`fila()` con `momento: null, cierre: null`)
- Modify: `api/README.md` (la carga mete también los tiempos)
- Test: `api/test/migracion.test.ts`, `api/test/plan-carga.test.ts`, `api/test/cuenta.test.ts`

**Interfaces:**
- Produces:
  - `FilaSetup` gana `momento: string | null` y `cierre: number | null`;
  - `filaDeCatalogo(activo, estilo, entrada, reserva, tiempo?: [string, number])`;
  - `valoresFila` añade los dos al final, en el orden de `COLUMNAS` (`…, reserva, azar, momento, cierre`);
  - `leerActivo(salida, id)` devuelve `{ filas, ficheros, sinTiempos: number }`;
  - las tablas y columnas de la migración 0004 (abajo).

- [ ] **Step 1: Write the failing tests**

En `migracion.test.ts`:

```ts
it("hito 7: setups con momento y cierre, sesiones de fondeo, retos_fondeo y riesgo en respuestas", async () => {
  const t = await token();
  const sub = decodificarSub(t);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 20)")
    .bind(id, sub, new Date().toISOString()).run();
  await env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
    VALUES (?, ?, 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?)`)
    .bind(id, sub, new Date().toISOString()).run();
  const columnas = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
  expect(await columnas("setups")).toEqual(expect.arrayContaining(["momento", "cierre"]));
  expect(await columnas("respuestas")).toContain("riesgo");
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  expect(results.map((r) => r.name)).toContain("setups_fondeo");
});
```

En `plan-carga.test.ts`, dentro de `sentenciasInsercion`:

```ts
it("mete el momento y el cierre, o NULL si no hay", async () => {
  const filas = [fila(910_001, { momento: "2024-03-01T10:05:00Z", cierre: 45 }), fila(910_002)];
  for (const s of sentenciasInsercion(filas)) await env.DB.prepare(s).run();
  const leidas = await env.DB.prepare("SELECT momento, cierre FROM setups WHERE id IN (?, ?) ORDER BY id")
    .bind(idPrueba(910_001), idPrueba(910_002)).all();
  expect(leidas.results).toEqual([{ momento: "2024-03-01T10:05:00Z", cierre: 45 }, { momento: null, cierre: null }]);
});
```

En `cuenta.test.ts`:

```ts
it("borrar la cuenta con un reto de fondeo lo borra todo", async () => {
  // una sesión de tipo 'fondeo', su fila de retos_fondeo y una fila de sesion_setups, insertadas como en migracion.test.ts
  // DELETE /api/cuenta → 204, y no queda nada del usuario en retos_fondeo, sesiones ni sesion_setups
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/api -- migracion plan-carga cuenta`
Expected: FAIL. Falla el CHECK de `tipo`, faltan la tabla y las columnas, y el borrado da 500 por la clave ajena.

- [ ] **Step 3: Escribe `api/migraciones/0004_fondeo.sql`**, siguiendo el modelo de `0002_examen_cuentas.sql`:
  - `PRAGMA defer_foreign_keys = true;`
  - `ALTER TABLE setups ADD COLUMN momento TEXT;` y `ADD COLUMN cierre INTEGER;`
  - `CREATE INDEX setups_fondeo ON setups (reserva, activo, estilo, momento);`
  - reconstruye `sesiones` con `CHECK (tipo IN ('entrenamiento', 'examen', 'fondeo'))` y las mismas columnas que en la 0002, copiándolas todas; reconstruye `sesion_setups` igual y vuelve a crear los tres índices de `sesiones`.
  - `CREATE TABLE retos_fondeo`:
    - `sesion TEXT PRIMARY KEY REFERENCES sesiones(id)`, `usuario TEXT NOT NULL REFERENCES usuarios(id)`;
    - `capital INTEGER NOT NULL`, `estilo TEXT NOT NULL`, `activos TEXT NOT NULL`;
    - `saldo INTEGER NOT NULL`, `saldo_dia INTEGER NOT NULL`, `dia TEXT`, `respondidos INTEGER NOT NULL DEFAULT 0`;
    - `desde TEXT NOT NULL`, `hasta TEXT NOT NULL`, `ultima TEXT NOT NULL`;
    - `motivo TEXT CHECK (motivo IN ('superado', 'limite_total', 'limite_diario', 'fin_mes', 'abandonado'))`, `pct REAL`, `terminada TEXT`.
  - `ALTER TABLE respuestas ADD COLUMN riesgo REAL;`

- [ ] **Step 4: Implementa el resto:**
  - `catalogo.ts`: `SQL_INSERTAR_SETUP` con las dos columnas, en `VALUES` y en `DO UPDATE`.
  - `plan-carga.ts`: `literal(v: string | number | null)`, con `null` → `NULL`.
  - `salida.ts`: lee `privado/tiempos.json` si existe, pasa `tiempos.setups[id]` a `filaDeCatalogo` y cuenta las filas que se quedan sin tiempos.
  - `cargar-local.ts`: con `sinTiempos > 0`, imprime `${id}: ${sinTiempos} setups sin tiempos (no entrarán en ningún reto)`.
  - `cuenta.ts`: `DELETE FROM retos_fondeo WHERE usuario = ?`, lo primero del batch.

- [ ] **Step 5: Run the API tests and the types**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS (135 + 3) y tipos sin errores.

- [ ] **Step 6: La migración con los datos locales reales**

Run (desde `api/`): `npm run bd:local`, y después `npx wrangler d1 execute entrenamiento --local -c wrangler.jsonc --command "SELECT COUNT(*) AS n FROM setups"`.
Expected: «0004_fondeo.sql ✅» y `n = 132000`. Las sesiones y respuestas que hubiera siguen ahí: compáralas con un `COUNT(*)` antes y después.

- [ ] **Step 7: Commit**

```bash
git add api/migraciones/0004_fondeo.sql api/src/catalogo.ts api/scripts api/src/cuenta.ts api/test api/README.md
git commit -m "feat(api): migración 0004 (momento y cierre, sesiones de fondeo, retos_fondeo, riesgo) y carga de los tiempos"
```

---

### Task 4: La API crea el reto y da su estado

**Files:**
- Create: `api/src/fondeo.ts`
- Modify: `api/src/app.ts` (`POST /fondeo`, `GET /fondeo/actual`)
- Modify: `api/src/http.ts` (`CodigoError` + `"reto_abierto" | "sin_meses" | "fuera_de_turno" | "reto_cerrado"`)
- Modify: `api/src/sesiones.ts` (`setupsAbiertos`; `elegirSetups` descarta esos setups)
- Modify: `api/src/examenes.ts` (`elegirNoVistos` los cuenta como vistos)
- Modify: `api/test/ayudas.ts` (`sembrarMes`)
- Test: `api/test/fondeo.test.ts` (nuevo), `api/test/sesiones.test.ts`, `api/test/examen.test.ts`

**Interfaces:**
- Consumes: la tarea 1 (`estadoInicial`, `iniciosVentanas`, `construirListaReto`, `elegirVentana`, `posicionDia`, `pctFinal`, `CAPITALES` y las constantes) y la tarea 3 (las tablas).
- Produces:

```ts
// api/src/fondeo.ts
export interface EstadoReto {
  id: string; capital: number; estilo: "intradia" | "swing"; activos: string[]; saldo: number; saldoInicioDia: number;
  dia: number; dias: number; hoy: number; hoyTotal: number; respondidos: number; total: number; setupActual: string | null;
}
export interface FilaReto {
  sesion: string; usuario: string; capital: number; estilo: "intradia" | "swing"; activos: string; saldo: number; saldo_dia: number;
  dia: string | null; respondidos: number; desde: string; hasta: string; ultima: string; motivo: MotivoFinal | null; pct: number | null; terminada: string | null;
}
export interface SetupLista { setup: string; orden: number; activo: string; momento: string }
export async function filaDeReto(db: D1Database, sesion: string): Promise<FilaReto | null>;
export async function retoAbierto(db: D1Database, usuarioId: string): Promise<FilaReto | null>;   // cierra el caducado y devuelve null
export async function listaDeReto(db: D1Database, sesion: string): Promise<SetupLista[]>;          // por orden
export function estadoReto(f: FilaReto, lista: SetupLista[]): EstadoReto;
export function caducado(f: FilaReto, ahora: number): string | null;                             // fecha de cierre (ultima + 30 días) o null
export async function cerrarReto(db: D1Database, f: FilaReto, motivo: MotivoFinal, saldo: number, terminada: string): Promise<void>;
export async function crearReto(request: Request, env: Env, usuario: Usuario): Promise<Response>;
export async function retoActual(env: Env, usuario: Usuario): Promise<Response>;
// api/src/sesiones.ts
export async function setupsAbiertos(db: D1Database, usuarioId: string, ids: string[]): Promise<Set<string>>;   // de su examen o reto abiertos
// api/test/ayudas.ts
export async function sembrarMes(o: { activo: string; base: number; n: number; desde?: string; cadaMin?: number; cierre?: number;
  estilo?: string; r?: (i: number) => number; despues?: (f: FilaSetup, i: number) => SetupDespues }): Promise<FilaSetup[]>;
```

- [ ] **Step 1: Escribe `sembrarMes` y las pruebas que fallan**

`sembrarMes`:
- ids `idPrueba(base + i)`, dirección `compra`;
- `momento = desde + i × cadaMin`, con `desde = "2024-03-01T00:00:00Z"`, `cadaMin = 720` y `cierre = 60` por defecto;
- escribe las filas y sus ficheros de R2 como `sembrarCompletos`; el «después» es `despues?.(f, i) ?? despuesDe(f, r(i), -r(i))`, con `r = () => 1` por defecto;
- devuelve las filas por `momento`.

`api/test/fondeo.test.ts`, cada prueba con su propio activo y su base de ids (el almacenamiento se comparte en todo el fichero):

```ts
const crear = (t: string, cuerpo: unknown) => pedir("POST", "/api/fondeo", { token: t, cuerpo });
const FECHAS = /momento|cierre|"20\d\d-/;

it("crea un reto: 201 con el estado inicial y ninguna fecha ni cierre", async () => {
  const filas = await sembrarMes({ activo: "fon01", base: 700_000, n: 30 });   // 2 al día durante 15 días
  const t = await token();
  const r = await crear(t, { capital: 10_000, estilo: "intradia", activos: ["fon01"] });
  expect(r.status).toBe(201);
  const texto = await r.text();
  expect(texto).not.toMatch(FECHAS);
  expect(JSON.parse(texto)).toMatchObject({ capital: 1_000_000, saldo: 1_000_000, saldoInicioDia: 1_000_000, estilo: "intradia",
    activos: ["fon01"], respondidos: 0, total: 30, dia: 1, dias: 15, hoy: 1, hoyTotal: 2, setupActual: filas[0].id });
  expect(await (await pedir("GET", "/api/fondeo/actual", { token: t })).json()).toEqual(JSON.parse(texto));
});
it("solo registrados: 403 al crear y al pedir el actual", …);                          // token({ proveedor: "anonymous" })
it("400 con un capital, un estilo o unos activos que no valen", …);                    // 12_345; "scalping"; [] y 4 activos
it("un reto abierto a la vez: 409 reto_abierto", …);
it("sin un mes con 20 setups: 422 sin_meses y el intento cuenta para el tope", …);    // n: 15 → 422 y una fila más en sesiones
it("los setups sin tiempos no entran: 422 sin_meses", …);                             // sembrarCompletos de 30 filas sin momento
it("no entran los ya vistos ni los del examen abierto", …);
  // 70 setups «fon05»: responde 10 en Entrenar (filtro de activos), abre un examen de 30 con el mismo filtro y crea el reto;
  // su lista (SELECT setup FROM sesion_setups WHERE sesion = ?) no comparte ninguno con esos 40
it("el tope de sesiones vale también para el reto: 429 limite_sesiones", …);          // 20 filas en sesiones de la última hora
it("30 días sin jugar: al pedir el actual se cierra como abandonado", …);
  // UPDATE retos_fondeo SET ultima = hace 31 días → GET actual 204; motivo 'abandonado', terminada = ultima + 30 días,
  // sesiones.estado 'terminada'; y crear otro reto vuelve a dar 201
```

En `sesiones.test.ts`, «Entrenar no saca setups de un reto ni de un examen abiertos»:
- un reto que se queda los 40 setups de «fon10» → Entrenar con ese filtro da 422 `sin_setups`;
- un examen de 30 de los 40 setups de «fon11» (sin tiempos) → Entrenar de 50 da solo los otros 10.

En `examen.test.ts`, «el examen no saca setups de un reto abierto»: 40 setups con tiempos y 30 sin ellos; el reto se queda los 40 y el examen de 30 no tiene ninguno de ellos.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/api -- fondeo sesiones examen`
Expected: FAIL: 404 en `/api/fondeo`; Entrenar y el examen todavía sacan los setups del reto o del examen.

- [ ] **Step 3: Implementa `crearReto`** (spec §5) en `api/src/fondeo.ts`:
  1. `exigirRegistrado`.
  2. Valida con zod `{ capital: uno de CAPITALES, estilo: "intradia" | "swing", activos: string[] /^[a-z0-9]{3,12}$/ }`. Quita los activos repetidos; tienen que quedar de 1 a 3, o 400 `peticion`.
  3. `retoAbierto` → 409 `reto_abierto`. Después, `comprobarLimiteSesiones`.
  4. Rango: `SELECT MIN(momento) AS primera, MAX(momento) AS ultima FROM setups WHERE reserva = 0 AND activo IN (…) AND estilo = ? AND momento IS NOT NULL AND cierre IS NOT NULL`.
  5. `inicios = iniciosVentanas(primera, ultima, CANDIDATOS_RETO, azar)`, con `azar` de `crypto.getRandomValues`.
  6. El id del examen abierto del usuario (`''` si no hay).
  7. Un solo `db.batch` con una consulta por inicio:

     ```sql
     SELECT s.id, s.activo, s.momento, s.cierre,
            EXISTS (SELECT 1 FROM respuestas r WHERE r.usuario = ? AND r.setup = s.id) AS visto,
            EXISTS (SELECT 1 FROM sesion_setups x WHERE x.sesion = ? AND x.setup = s.id) AS en_examen
     FROM setups s INDEXED BY setups_fondeo
     WHERE s.reserva = 0 AND s.activo IN (…) AND s.estilo = ? AND s.momento >= ? AND s.momento < ? AND s.cierre IS NOT NULL
     ORDER BY s.momento
     ```

     El límite de arriba es `inicio + 30 días`.
  8. Para cada ventana, `construirListaReto(filas, vistos ∪ en_examen, semilla al azar)`, donde `vistos` es el número de filas con `visto`. Después, `elegirVentana`.
  9. Sin rango o sin ventana: apunta el intento como una sesión de Entrenar vacía y terminada (como en `crearExamen`) y devuelve 422 `sin_meses` con «No quedan meses con setups sin ver para esos activos; prueba con otros».
  10. Un solo batch:
      - `sesiones` (`tipo 'fondeo'`, `nivel 1`, `filtros = {"activos": […], "estilos": [estilo]}`, `tamano = lista.length`);
      - `sesion_setups`, con INSERT de 33 filas por sentencia;
      - `retos_fondeo` (`saldo = saldo_dia = capital × 100`, `dia NULL`, `desde = inicio`, `hasta = inicio + 30 días`, `ultima = ahora`).
  11. 201 con `estadoReto`.

  En el mismo fichero:
  - `listaDeReto`: `sesion_setups` unido a `setups`, por `orden`.
  - `estadoReto`: `posicionDia(momentos, respondidos)`; `setupActual = motivo ? null : lista[respondidos]?.setup ?? null`.
  - `caducado`: `Date.parse(ultima) + 30 días < ahora`.
  - `retoAbierto`: `sesiones` (`usuario`, `tipo 'fondeo'`, `estado 'en_curso'`) unido a `retos_fondeo`. Si ha caducado, `cerrarReto(f, "abandonado", f.saldo, caducado)` y devuelve null. Si ya tiene `motivo` (un cierre que se cortó a medias), termina de cerrarlo y devuelve null.
  - `cerrarReto`: escribe `motivo`, `pct = pctFinal`, `saldo` y `terminada` con `WHERE sesion = ? AND motivo IS NULL`. Si cambió la fila, un batch con `UPDATE sesiones SET estado = 'terminada', terminada = ?` y `UPDATE usuarios SET progreso_version = progreso_version + 1`.

  `setupsAbiertos`, en trozos de hasta 90 ids:

  ```sql
  SELECT ss.setup FROM sesiones s JOIN sesion_setups ss ON ss.sesion = s.id
  WHERE s.usuario = ? AND s.tipo IN ('examen', 'fondeo') AND s.estado = 'en_curso' AND ss.setup IN (…)
  ```

  `elegirSetups` quita esos setups de los candidatos (no los manda al final, como a los vistos). `elegirNoVistos` los añade a `yaVistos`. Rutas en `app.ts`: `POST /fondeo` y `GET /fondeo/actual`.

- [ ] **Step 4: Run the API tests and the types**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): crear el reto de fondeo (el mes con menos vistos) y su estado; Entrenar y el examen no sacan setups de un reto o examen abiertos"
```

---

### Task 5: Jugar el reto

**Files:**
- Create: `api/src/fondeo-jugar.ts`
- Modify: `api/src/respuestas.ts`:
  - `riesgo` opcional en el esquema;
  - con `tipo === "fondeo"` → `responderReto`, antes de los límites de siempre;
  - `riesgo` fuera de un reto → 400;
  - exporta `comprobarLimites`.
- Modify: `api/src/setups.ts` (`DatosSetupSesion.tipo` + `"fondeo"`; la regla del «antes» en un reto)
- Modify: `api/src/examenes.ts` (`verResultado` de un reto → `despuesDeReto`)
- Modify: `api/src/app.ts` (`POST /fondeo/:id/abandonar`)
- Test: `api/test/fondeo-jugar.test.ts`

**Interfaces:**
- Consumes: la tarea 4 (`filaDeReto`, `listaDeReto`, `estadoReto`, `caducado`, `cerrarReto`, `EstadoReto`, `SetupLista`) y la tarea 1 (`aplicarDecision`, `repetirReto`, `recorteDespues`, `recortarVelas`, `RIESGOS`).
- Produces:

```ts
export interface ResultadoReto { v: 1; id: string; velas: SetupDespues["velas"]; direccion: "compra" | "venta"; resultado: ResultadoLado }
export interface RespuestaReto { despues: ResultadoReto; r: number; cambio: number; reto: EstadoReto; final?: { motivo: MotivoFinal; pct: number } }
export async function pasosDeReto(db: D1Database, sesion: string): Promise<{ setup: string; paso: PasoReto }[]>;   // por orden
export async function despuesDeReto(env: Env, lista: SetupLista[], setup: string, direccion: "compra" | "venta"): Promise<ResultadoReto>;
export async function responderReto(env: Env, usuario: Usuario, datos: DatosSetupSesion, decision: string, riesgo: number | undefined): Promise<Response>;
export async function abandonarReto(env: Env, usuario: Usuario, id: string): Promise<Response>;
```

- [ ] **Step 1: Write the failing tests** (`api/test/fondeo-jugar.test.ts`)

Ayuda `empezar(activo, base, opciones)`: `sembrarMes` + `token` + `POST /api/fondeo`; devuelve `{ t, reto, filas }`.

```ts
const decidir = (t: string, sesion: string, setup: string, riesgo?: number) =>
  pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion, setup, decision: riesgo === undefined ? "no_entraria" : "entraria", ...(riesgo === undefined ? {} : { riesgo }) } });
const despues24h = (f: FilaSetup): SetupDespues => ({ ...despuesDe(f, 1, -1), velas: { M5: Array.from({ length: 289 }, (_, i) => [i * 300, 0, 1, -1, 0, 1]) } });

it("solo el «antes» del que toca; el «después» llega recortado, sin el lado contrario y sin fechas", async () => {
  const { t, reto, filas } = await empezar("jug01", 720_000, { despues: despues24h });   // un setup cada 12 h
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[1].id}/antes`, { token: t })).status).toBe(404);
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[0].id}/antes`, { token: t })).status).toBe(200);
  const r = await decidir(t, reto.id, filas[0].id, 1);
  expect(r.status).toBe(201);
  const texto = await r.text();
  expect(texto).not.toMatch(/momento|cierre|"20\d\d-/);
  const cuerpo = JSON.parse(texto);
  expect(Object.keys(cuerpo.despues).sort()).toEqual(["direccion", "id", "resultado", "v", "velas"]);
  expect(Math.max(...cuerpo.despues.velas.M5.map((v: number[]) => v[0] + 300))).toBeLessThanOrEqual(43_200);
  expect(cuerpo).toMatchObject({ r: 1, cambio: 10_000, reto: { saldo: 1_010_000, respondidos: 1, setupActual: filas[1].id } });
  expect((await pedir("GET", `/api/sesiones/${reto.id}/setups/${filas[0].id}/antes`, { token: t })).status).toBe(200);   // ya respondido
});
it("riesgo obligatorio al entrar, prohibido al no entrar y solo 0,25, 0,5, 1 o 2", …);   // 400 en cada caso; «dudo», 400; riesgo en Entrenar, 400
it("fuera de turno: 409 y nada cambia", …);                                             // responder el 3.º → 409 fuera_de_turno; respondidos 0
it("la misma respuesta repetida devuelve lo mismo sin volver a cobrar", …);             // 409 respondido con el mismo despues, r y cambio
it("de dos dispositivos a la vez, solo cuenta una", …);                                 // Promise.all (riesgo 1 y 2) → [201, 409]; un solo cobro
it("superado al llegar al +10 %", …);                                                    // r = +1, riesgo 2: el 5.º da { motivo: "superado", pct: 10.41 }; después, 409 reto_cerrado
it("límite diario", …);                                                                  // n 48, cadaMin 120 (5 por día tras el tope), r = -1, riesgo 2 → el 3.º da limite_diario (saldo 941.192)
it("límite total", …);                                                                   // cadaMin 720, r = -1, riesgo 2 → el 6.º da limite_total (saldo 885.843)
it("el último setup alcanza el objetivo: superado, no fin_mes", …);                     // n 20; no entrar en 19; el 20.º, riesgo 2 con r = 5 → superado
it("se acaba el mes", …);                                                                // n 20, siempre no entrar → el 20.º da fin_mes con pct 0
it("abandonar: no superado con el % que llevaba, idempotente, y después nada más", …);  // 1 al 1 % → { motivo: "abandonado", pct: 1 } dos veces; 409 al responder; 404 en el «antes» siguiente
it("una pestaña abierta más de 30 días: la jugada no cuenta", …);                       // ultima = hace 31 días → 409 reto_cerrado; motivo abandonado; respondidos 0
it("el repaso de un setup respondido llega recortado y sin el lado contrario", …);      // GET …/resultado → las claves de ResultadoReto
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/api -- fondeo-jugar`
Expected: FAIL. El reto todavía responde como Entrenar: da el «antes» de cualquier setup, `compra` y `venta` enteros, y `riesgo` da 400.

- [ ] **Step 3: Implementa:**
  - `entregarAntes` en un reto: permitido si `orden < f.respondidos`, o si `orden === f.respondidos && f.motivo === null`; si no, 404. `MAX_DESCARGADOS` no se aplica a los retos.
  - `pasosDeReto`: `respuestas` unido a `setups` y `sesion_setups`, por `orden`. Cada paso es `{ riesgo, r: direccion === "compra" ? r_compra : r_venta, dia: momento.slice(0, 10) }`.
  - `despuesDeReto`: el siguiente setup del mismo activo en `lista` después de `setup` da el `limite` (`recorteDespues`). Devuelve `{ v, id, velas: recortarVelas(despues.velas, limite), direccion, resultado: despues[direccion] }`.
  - `responderReto`, en este orden:
    1. `exigirRegistrado`. `decision` tiene que ser `entraria` o `no_entraria`; `riesgo`, uno de `RIESGOS` al entrar y ausente al no entrar. Si no, 400 `peticion`.
    2. `f = filaDeReto`, `lista = listaDeReto`.
    3. Si ha caducado, `cerrarReto(abandonado, terminada = ultima + 30 días)` y 409 `reto_cerrado`.
    4. Si el setup ya está respondido: 409 `respondido` con la `RespuestaReto` completa en el `extra` de `ErrorHttp`. El `cambio` sale de `repetirReto(capital / 100, pasos)`.
    5. Si `f.motivo` → 409 `reto_cerrado`; si `datos.orden !== f.respondidos` → 409 `fuera_de_turno`.
    6. `comprobarLimites`.
    7. Lee el «después» de R2; `r` es la de la dirección de la estrategia.
    8. `aplicarDecision` sobre el estado de `f`, con el `dia` del `momento` del setup. Sin final y con `respondidos === lista.length`, el final es `fin_mes`.
    9. Un batch, en este orden:
       - `INSERT INTO respuestas (…, riesgo) SELECT … WHERE EXISTS (SELECT 1 FROM retos_fondeo WHERE sesion = ? AND respondidos = ? AND motivo IS NULL) ON CONFLICT (sesion, setup) DO NOTHING`;
       - `UPDATE retos_fondeo SET saldo, saldo_dia, dia, respondidos = respondidos + 1, ultima, motivo, pct, terminada WHERE sesion = ? AND respondidos = ? AND motivo IS NULL`.
    10. Si el UPDATE no cambió nada, vuelve a leer: si este setup ya está respondido, ve al punto 4; si no, 409 `fuera_de_turno`.
    11. Con final, cierra la sesión: `UPDATE sesiones SET estado = 'terminada'…` y `progreso_version + 1`, como en `cerrarReto`.
    12. 201 con la `RespuestaReto`.
  - `abandonarReto`: el reto del usuario (404 si no lo es); si está abierto, `cerrarReto(abandonado, saldo actual, ahora)`. Siempre 200 con `{ final: { motivo, pct } }`.
  - `verResultado` en un reto (setup ya respondido): `despuesDeReto`.

- [ ] **Step 4: Run the API tests and the types**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): jugar el reto (solo el setup que toca, después recortado, riesgo, avance condicional, finales y abandono)"
```

---

### Task 6: El final, el historial y Progreso

**Files:**
- Create: `api/src/fondeo-final.ts`
- Modify: `api/src/app.ts` (`GET /fondeo` y `GET /fondeo/:id`; `actual` se mira antes que `:id`)
- Modify: `api/README.md` (las rutas del reto, en «Rutas»)
- Test: `api/test/fondeo-final.test.ts`

**Interfaces:**
- Consumes: la tarea 5 (`pasosDeReto`), la tarea 1 (`repetirReto`, `RevisionFondeo`) y `construirRevision` del núcleo.
- Produces:

```ts
export interface FinalReto {
  id: string; capital: number; estilo: "intradia" | "swing"; activos: string[]; desde: string; hasta: string;   // "YYYY-MM-DD", los dos incluidos
  motivo: MotivoFinal; pct: number; saldo: number; curva: number[]; revision: RevisionFondeo;                     // curva: el saldo tras cada decisión
}
export interface FilaHistorialReto {
  id: string; creada: string; capital: number; estilo: "intradia" | "swing"; activos: string[];
  estado: "en_curso" | "terminada"; motivo: MotivoFinal | null; pct: number | null;
}
export async function verFinalReto(env: Env, usuario: Usuario, id: string): Promise<Response>;
export async function historialRetos(env: Env, usuario: Usuario, antes: string | null): Promise<Response>;
```

- [ ] **Step 1: Write the failing tests** (`api/test/fondeo-final.test.ts`)

```ts
it("el final: el mes revelado, la curva y la revisión con riesgo y $", async () => {
  // sembrarMes({ activo: "fin01", desde: "2024-03-14T00:00:00Z", n: 20, r: (i) => (i === 2 ? -1 : 1) }) y crear el reto;
  // en los cuatro primeros: riesgo 1, no entrar, riesgo 2 y riesgo 0,5; después, abandonar
  // GET /api/fondeo/:id → desde "2024-03-14", hasta "2024-04-12", motivo "abandonado"
  // curva = [1_010_000, 1_010_000, 989_800, 994_749]; saldo = curva.at(-1)
  // revision.setups.map((s) => [s.decision, s.riesgo, s.cambio])
  //   = [["entraria", 1, 10_000], ["no_entraria", null, 0], ["entraria", 2, -20_200], ["entraria", 0.5, 4_949]]
});
it("404 mientras está abierto y para otro usuario", …);
it("historial de 20 en 20, el más reciente primero, con estado, motivo y %", …);   // 21 retos insertados a mano con creada distinta → 20, y luego 1 con ?antes=
it("Progreso: las decisiones del reto cuentan al cerrarse, y sube la versión", …);
  // 2 decisiones en un reto abierto → GET /api/progreso/decisiones no trae ninguno de sus setups; versión v
  // abandonar → trae los 2, de nivel 1 («entraria» / «no_entraria»), y la versión es v + 1
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/api -- fondeo-final`
Expected: FAIL (404 en las rutas nuevas). La de Progreso solo puede fallar en la parte que pide esas rutas; si su parte de Progreso pasara antes de la tarea 5, es un hallazgo sobre la prueba.

- [ ] **Step 3: Implementa:**
  - `verFinalReto`: el reto del usuario, ya cerrado (si no, 404).
    - `ds = decisionesDeSesion(db, id)` y `revision = construirRevision(ds, 1, total)`;
    - `riesgo` y `cambio` en cada fila de `setups`, de `repetirReto(capital / 100, pasos)`; `curva`, de esa misma repetición;
    - `desde = desde.slice(0, 10)`; `hasta`, el día anterior a `hasta` (el límite de la ventana no se incluye).
  - `historialRetos`: `exigirRegistrado`; `sesiones` (`tipo 'fondeo'`) unido a `retos_fondeo`, con `(?2 IS NULL OR creada < ?2)` y `ORDER BY creada DESC LIMIT 20`.
  - Las rutas, y sus líneas en `api/README.md`.

- [ ] **Step 4: Run the API tests and the types**

Run: `npm test -w @app/api && npm run tipos -w @app/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src api/test api/README.md
git commit -m "feat(api): final del reto (mes, curva y revisión con riesgo y \$), historial de retos y decisiones del reto en Progreso al cerrarse"
```

---

### Task 7: La app: cliente, Inicio, Perfil y configurar el reto

**Files:**
- Modify: `app/src/api/tipos.ts`:
  - `EstadoReto`, `ResultadoReto`, `RespuestaReto`, `FinalReto` y `FilaHistorialReto`, idénticos a los de la API;
  - `MotivoFinal` y `RevisionFondeo`, del núcleo.
- Modify: `app/src/api/cliente.ts`, `app/src/test/renderizar.tsx` (en `clienteQuieto`, `retoActual: async () => null` y `retos: async () => []`; el resto, `nunca`)
- Modify: `app/src/textos.ts`:
  - nuevo `T.fondeo`;
  - fuera `T.inicio.novedades.fondeo`;
  - nuevos `T.perfil.retos`, `T.perfil.motivoRetos` y `T.candados.fondeo`.
- Create: `app/src/fondeo/formato.ts`, `app/src/fondeo/BloqueoInvitado.tsx`, `app/src/fondeo/ConfigurarReto.tsx`
- Modify: `app/src/pantallas/PanelActivos.tsx` (prop `maximo?: number`)
- Modify: `app/src/pantallas/Inicio.tsx`, `app/src/pantallas/Perfil.tsx`, `app/src/App.tsx` (ruta `fondeo`)
- Test: `app/src/api/cliente.test.ts`, `app/src/fondeo/formato.test.ts`, `app/src/fondeo/ConfigurarReto.test.tsx`, `app/src/pantallas/PanelActivos.test.tsx`, `app/src/pantallas/Inicio.test.tsx`, `app/src/pantallas/Perfil.test.tsx`

**Interfaces:**
- Produces:

```ts
// Cliente
crearReto(p: { capital: number; estilo: "intradia" | "swing"; activos: string[] }): Promise<EstadoReto>;   // POST /api/fondeo, 1 reintento
retoActual(): Promise<EstadoReto | null>;                                                                // 204 → null
decidirReto(sesion: string, setup: string, riesgo: number | null): Promise<RespuestaReto>;               // sin reintentos; 409 «respondido» → su cuerpo
abandonarReto(id: string): Promise<{ motivo: MotivoFinal; pct: number }>;
finalReto(id: string): Promise<FinalReto>;
retos(antes?: string): Promise<FilaHistorialReto[]>;
resultadoReto(sesion: string, setup: string): Promise<ResultadoReto>;
// app/src/fondeo/formato.ts
export const formatearDolares = (centimos: number, conSigno = false) => `${formatearNumero(centimos / 100, 0, conSigno)} $`;
export const formatearPct = (pct: number) => `${formatearNumero(pct, 2)} %`;
// app/src/fondeo/BloqueoInvitado.tsx
export function BloqueoInvitado(): JSX.Element;   // candado, «Regístrate gratis para desbloquear» y «Crea tu cuenta gratis»
```

Textos de esta tarea (`T.fondeo`):
- `titulo: "Reto de fondeo"` y `tarjetaTexto` (el texto que hoy tiene `novedades.fondeo`);
- `continuar: (saldo, dia, dias) => \`Continuar reto · ${saldo} · Día ${dia} de ${dias}\``;
- `capital: "Capital"`, `estilo: "Estilo"`, `activos: "Activos (de 1 a 3)"`, `maximoActivos: "Como mucho 3 activos"`;
- `reglasTitulo: "Las reglas"` y `reglas`:
  - "Objetivo: +10 %."
  - "Límite diario: 5 % del saldo al empezar el día."
  - "Límite total: 10 % del capital."
  - "Riesgo por operación: de 0,25 a 2 % del saldo."
  - "El mes es real y no sabrás cuál hasta el final."
- `empezar: "Empezar reto"`, `aMedias: "Tienes un reto a medias"`, `continuarCorto: "Continuar"`, `abandonar: "Abandonar"`;
- `abandonarTitulo: "¿Abandonar el reto?"`, `abandonarTexto: "Contará como no superado, con el % que llevas."`, `abandonarConfirmar: "Abandonar"`, `seguir: "Seguir"`;
- `errorCrear: "No se pudo crear el reto. Inténtalo de nuevo."`, `cargando: "Cargando el reto…"`.
- Fuera de `T.fondeo`: `T.perfil.retos: "Retos de fondeo"` y `T.candados.fondeo: "Regístrate gratis para hacer el reto de fondeo"`.

- [ ] **Step 1: Write the failing tests**
  - **`formato.test.ts`:** `formatearDolares(1_042_000) === "10.420 $"`; `formatearDolares(20_000, true) === "+200 $"`; `formatearDolares(-100_000, true)` usa el signo menos de la app; `formatearPct(4.2) === "+4,20 %"`.
  - **`cliente.test.ts`:**
    - `decidirReto("s", "x", 0.5)` envía `{ sesion: "s", setup: "x", decision: "entraria", riesgo: 0.5 }`, y con `null`, `decision: "no_entraria"` sin `riesgo`;
    - un 409 `respondido` devuelve su cuerpo;
    - un 409 `fuera_de_turno` lanza `ErrorApi` con ese código;
    - `retoActual` con 204 da `null`.
  - **`ConfigurarReto.test.tsx`:**
    - «el invitado ve el candado y el registro, nunca el formulario» (`yo` anónimo: el texto «Regístrate gratis para desbloquear», el botón «Crea tu cuenta gratis» y ningún «Empezar reto»);
    - «con un reto abierto, lo enseña con Continuar y Abandonar»;
    - «configurar y empezar: llama a crearReto con lo elegido y va a jugar»: se eligen «25.000 $», «Swing» y «Oro» → `crearReto({ capital: 25_000, estilo: "swing", activos: ["xauusd"] })` y `router.state.location.pathname === "/fondeo/jugar"`;
    - «sin activos no se puede empezar»;
    - «sin meses: enseña el mensaje del servidor» (`ErrorApi(422, "sin_meses", "No quedan meses…")`).
  - **`PanelActivos.test.tsx`:** «con máximo 3, el cuarto activo queda desactivado y no hay “toda la familia”».
  - **`Inicio.test.tsx`:**
    - en «Próximamente» quedan «Reto diario», «Rankings» y «Competiciones»;
    - «tarjeta del reto: con un reto abierto, “Continuar reto · 10.420 $ · Día 7 de 22” lleva a /fondeo/jugar»;
    - «sin reto, lleva a /fondeo»;
    - «invitado, con candado».
  - **`Perfil.test.tsx`:** la fila «Retos de fondeo» lleva a `/fondeos`; para el invitado, con candado.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/app -- formato cliente ConfigurarReto PanelActivos Inicio Perfil`
Expected: FAIL: no existen el módulo, los métodos ni la ruta, e Inicio todavía tiene «Cuenta de fondeo» en «Próximamente».

- [ ] **Step 3: Implementa.**
  - **`ConfigurarReto` (`/fondeo`):**
    - invitado → `BloqueoInvitado`;
    - registrado → `retoActual()`, con `Cargando` / `ErrorVista`;
    - con un reto abierto: la tarjeta «Tienes un reto a medias», con el saldo y «Día x de y», y los botones «Continuar» (→ `/fondeo/jugar`) y «Abandonar». «Abandonar» abre un diálogo de Radix como el de `Ejercicio`, llama a `abandonarReto` y va a `/fondeo/:id`;
    - sin reto: chips de capital (`CAPITALES`, 10.000 por defecto), `ControlSegmentado` Intradía/Swing, `PanelActivos` con `maximo={3}`, el recuadro de reglas y «Empezar reto» (desactivado sin activos). Si falla: con `sin_meses` y `limite_sesiones`, el mensaje del servidor; con `reto_abierto`, recarga el abierto; con cualquier otro, `T.fondeo.errorCrear`.
  - **`PanelActivos` con `maximo`:** al llegar al máximo, los chips sin elegir se desactivan y se oculta «toda la familia».
  - **Inicio:** la tarjeta del reto sigue el modelo de `tarjetaExamen`, con `Candado` para el invitado. Para un registrado, `retoActual()` al cargar, como se hace con `examenActual`.
  - **Perfil:** `Fila a="/fondeos"`.

- [ ] **Step 4: Run all the app tests and the types**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS (260 + las nuevas).

- [ ] **Step 5: Commit**

```bash
git add app/src
git commit -m "feat(app): configurar el reto de fondeo, tarjeta en Inicio, fila en Perfil y cliente del reto"
```

---

### Task 8: La app: jugar el reto

**Files:**
- Create: `app/src/fondeo/JugarReto.tsx`, `app/src/fondeo/CabeceraReto.tsx`, `app/src/fondeo/BarraRiesgo.tsx`, `app/src/fondeo/resultado.ts`
- Create: `app/src/utilidades/enLinea.ts` (`useEnLinea()`; también lo usa `AvisoConexion`)
- Create: `app/src/componentes/DatosSetup.tsx`: la línea «activo · estilo · estrategia · hora» y la del stop y el objetivo, sacadas de `Cabecera` en `Ejercicio.tsx`, que pasa a usarla.
- Modify: `app/src/App.tsx` (ruta `fondeo/jugar`), `app/src/componentes/AvisoConexion.tsx`, `app/src/pantallas/Ejercicio.tsx`, `app/src/textos.ts`
- Test: `app/src/fondeo/JugarReto.test.tsx`, `app/src/fondeo/BarraRiesgo.test.tsx`; `Ejercicio.test.tsx` sigue en verde

**Interfaces:**
- Consumes: la tarea 7 (cliente, tipos y `formatearDolares`).
- Produces:

```ts
export function aResultadoSetup(r: ResultadoReto): ResultadoSetup;   // nivel 1: la app solo lee el lado de la estrategia; el otro repite ese mismo
export function BarraRiesgo(p: { saldo: number; desactivada: boolean; onDecidir: (riesgo: number | null) => void }): JSX.Element;
export function CabeceraReto(p: { reto: EstadoReto }): JSX.Element;
export function useEnLinea(): boolean;
```

Textos de esta tarea (`T.fondeo`):
- `noEntrar: "No entrar"`, `dia: (d, n, h, ht) => \`Día ${d} de ${n} · ${h} de ${ht} hoy\``, `saldo: "Saldo"`, `hoy: "Hoy"`;
- `resultado: (r, cambio, saldo) => \`${r} · ${cambio} · Saldo ${saldo}\``;
- `siguiente: "Siguiente"`, `verResultado: "Ver el resultado"`, `abandonarReto: "Abandonar reto"`, `sinConexion: "Sin conexión"`;
- `barra: (saldo, objetivo, diario, total) => \`Saldo ${saldo}: objetivo ${objetivo}, límite diario ${diario}, límite total ${total}\``.

- [ ] **Step 1: Write the failing tests**
  - **`BarraRiesgo.test.tsx`:**
    - con un saldo de 1.042.000 céntimos: «No entrar» en una fila y, en otra, «0,25 %» con «26 $», «0,5 %» con «52 $», «1 %» con «104 $» y «2 %» con «208 $»;
    - las teclas N, 1, 2, 3 y 4 → `onDecidir(null | 0.25 | 0.5 | 1 | 2)`;
    - `desactivada` → botones `disabled` y el texto «Sin conexión».
  - **`JugarReto.test.tsx`:**
    - «enseña el saldo, el día y el setup que toca». `retoActual` con saldo 1.042.000, saldo al empezar el día 1.000.000, día 7 de 22, 3 de 5 y `setupActual` "s7"; el `antes`, el de las otras pruebas de la app. Se ven «10.420 $», «Día 7 de 22 · 3 de 5 hoy», «+420 $» (hoy) y la barra con su `aria-label`;
    - «decidir con el teclado: “2” arriesga 0,5 % y enseña el resultado». `decidirReto(id, "s7", 0.5)` responde `r: 1`, `cambio: 5_210` y saldo 1.047.210 → «+1,00 R · +52 $ · Saldo 10.472 $» y «Siguiente»; «Siguiente» pide el `antes` del siguiente;
    - «si el reto termina, “Ver el resultado” lleva al final» (`final` en la respuesta → `/fondeo/:id`);
    - «409 reto_cerrado al decidir: va al final»; «409 fuera_de_turno: recarga el estado»;
    - «sin conexión, los botones se desactivan y el setup se queda» (`navigator.onLine = false` y el evento `offline`, como en `avisos-app.test.tsx`);
    - «Abandonar reto pide confirmación y lleva al final»;
    - «sin reto abierto, vuelve a /fondeo».

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/app -- JugarReto BarraRiesgo`
Expected: FAIL (no existen los componentes ni la ruta).

- [ ] **Step 3: Implementa.**
  - **`JugarReto`:**
    - `retoActual` → `antes(reto.id, setupActual)`;
    - disposición como en `Ejercicio`: `CabeceraReto`, `DatosSetup`, `MenuIndicadores`, `PanelGraficos` y, abajo, `BarraRiesgo`;
    - al decidir, `decidirReto` → `PanelGraficos` con `aResultadoSetup(despues)` y `lado = despues.direccion` (animado según las preferencias). Debajo, `TarjetaResultado` con `vistaResultado(1, riesgo === null ? "no_entraria" : "entraria", …)` y la línea `T.fondeo.resultado(formatearR(r), formatearDolares(cambio, true), formatearDolares(reto.saldo))`;
    - «Siguiente» o «Ver el resultado», también con Intro o →;
    - «Abandonar reto» en un diálogo de Radix, como en `Ejercicio`;
    - con un fallo de red, el setup se queda y un aviso ofrece reintentar.
  - **`CabeceraReto`:** saldo, resultado del día (`saldo − saldoInicioDia`) y una barra del 90 % al 110 % del capital, con una marca en el 95 % del saldo al empezar el día. Lleva `role="img"` con `T.fondeo.barra(…)`, y debajo la línea del día.

- [ ] **Step 4: Run all the app tests and the types**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src
git commit -m "feat(app): jugar el reto de fondeo (saldo, barra hacia el +10 %, riesgo con teclado, después recortado y abandonar)"
```

---

### Task 9: La app: final, historial y repaso del reto

**Files:**
- Create: `app/src/fondeo/FinalReto.tsx`, `app/src/fondeo/CurvaSaldo.tsx`, `app/src/fondeo/HistorialRetos.tsx`, `app/src/fondeo/mes.ts`
- Create: `app/src/componentes/PuntosFuertes.tsx`: la sección de puntos fuertes y débiles, con «Practicar», sacada de `Revision.tsx`, que pasa a usarla.
- Modify: `app/src/pantallas/Repaso.tsx` (prop `de: "examen" | "fondeo"`), `app/src/pantallas/Revision.tsx`, `app/src/App.tsx` (rutas `fondeo/:id`, `fondeo/:id/:setup` y `fondeos`), `app/src/textos.ts`
- Test: `app/src/fondeo/FinalReto.test.tsx`, `app/src/fondeo/HistorialRetos.test.tsx`, `app/src/fondeo/mes.test.ts`, `app/src/pantallas/Repaso.test.tsx`; `Revision.test.tsx` sigue en verde

**Interfaces:**
- Consumes: la tarea 7 (cliente, tipos y formato) y la tarea 8 (`aResultadoSetup`).
- Produces: `textoMes(desde: string, hasta: string, nombres: string[]): string` y `CurvaSaldo({ capital, curva }: { capital: number; curva: number[] })`.

Textos de esta tarea (`T.fondeo`):
- `superado: "Superado"`, `noSuperado: "No superado"`;
- `motivos`:
  - `superado: "Has llegado al +10 %."`;
  - `limite_total: "Tocaste el límite total (−10 %)."`;
  - `limite_diario: "Tocaste el límite diario (−5 %)."`;
  - `fin_mes: "Se acabó el mes sin llegar al objetivo."`;
  - `abandonado: "Abandonado."`;
- `habrias: (cambio, pct) =>` «Si hubieras operado así ese mes, habrías ganado X $ (+Y %)»; con pérdida, «habrías perdido»; con 0, «no habrías ganado ni perdido nada (0,00 %)»;
- `curva: (desde, hasta) => \`Curva del saldo: de ${desde} a ${hasta}\``;
- `aviso: "En real influyen además la psicología y la ejecución."`;
- `historialTitulo: "Retos de fondeo"`, `enCurso: "En curso"`, `vacioTitulo: "Aún no has hecho ningún reto"`, `vacioTexto: "Prueba un mes real con reglas de fondeo."`, `hacer: "Empezar un reto"`, `verMas: "Ver más"`;
- `noExiste: "Este reto no existe"`, `errorFinal: "No se pudo cargar el resultado."`.

- [ ] **Step 1: Write the failing tests**
  - **`mes.test.ts`:**
    - `textoMes("2023-03-14", "2023-04-12", ["Oro", "EUR/USD"]) === "Del 14 de marzo al 12 de abril de 2023 · Oro y EUR/USD"`;
    - con cambio de año: `"Del 20 de diciembre de 2023 al 18 de enero de 2024 · Oro"`;
    - con tres activos: `"… · Oro, EUR/USD y Brent"`.
  - **`FinalReto.test.tsx`:**
    - «superado: el mes revelado, lo que habrías ganado, la curva y la revisión». Se ven «Superado», el mes, «habrías ganado 1041 $ (+10,41 %)» (las cifras de cuatro dígitos van sin punto, como en `formatearNumero`), el `img` «Curva del saldo: de 10.000 $ a 11.041 $», la lista de setups con decisión, riesgo, R y $ (enlaces a `/fondeo/:id/:setup`) y el aviso «En real influyen además…»;
    - «no superado por límite diario: “Tocaste el límite diario (−5 %).” y “habrías perdido”»;
    - «404 de un reto abierto: lleva a /fondeo/jugar»; «404 de otro: “Este reto no existe”».
  - **`HistorialRetos.test.tsx`:**
    - filas con fecha, capital, activos, estado y %;
    - la abierta lleva a `/fondeo/jugar`;
    - el vacío ofrece «Empezar un reto»;
    - «Ver más» pide `retos(creada del último)`.
  - **`Repaso.test.tsx`:** «repaso de un setup del reto: carga el final, el antes y el resultado recortado» (`de="fondeo"`, ruta `/fondeo/:id/:setup`).

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w @app/app -- mes FinalReto HistorialRetos Repaso`
Expected: FAIL.

- [ ] **Step 3: Implementa.**
  - **`CurvaSaldo`:** SVG en línea, sin bibliotecas. La polilínea de `[capital, ...curva]` y dos líneas discontinuas en el 110 % y el 90 %, con su etiqueta.
  - **`FinalReto`:**
    - titular, motivo, el mes (`textoMes`, con los nombres del resumen del catálogo), «habrías…» y la curva;
    - `Veredicto` con `revision.veredicto`;
    - los números (como en `Revision`) y `PuntosFuertes`;
    - la lista de setups con riesgo y $, el aviso y `Descargo`.
  - **Repaso con `de="fondeo"`:** `finalReto` (la decisión, de `revision.setups`), `antes` y `resultadoReto` → `aResultadoSetup`, con nivel 1.

- [ ] **Step 4: Run all the app tests and the types**

Run: `npm test -w @app/app && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src
git commit -m "feat(app): final del reto (mes revelado, curva y revisión), historial de retos y repaso de sus setups"
```

---

### Task 10: El reto de verdad: catálogo con tiempos, navegador, accesibilidad y capturas

**Files:**
- Create: `app/e2e/fondeo.spec.ts`, `app/e2e/capturas-hito-7.spec.ts`, `docs/capturas/hito-7/*.jpg`
- Modify: `app/e2e/ayudas.ts` (`vigilarReto`), `app/e2e/accesibilidad.spec.ts` (`/fondeo`, `/fondeos`, jugar y final)
- Modify: `app/public/catalogo-resumen.json` (lo reescribe la carga)
- Modify: `docs/superpowers/specs/2026-09-26-hito-7-reto-fondeo-design.md` (§13 «Resultado»)

**Interfaces:**
- Consumes: todo lo anterior.

- [ ] **Step 1: Genera de nuevo el catálogo con los tiempos** (unos 35 minutos; se puede lanzar en segundo plano desde la tarea 2)

Run (desde `fabrica/`): `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run fabrica generar --activos todos --hasta 2026-09-01`
Expected: 22 activos y 132.000 setups, con `avisos` vacío en `salida/informe.json`, y un `privado/tiempos.json` de 6.000 setups en cada `salida/<id>/`.

- [ ] **Step 2: Carga completa** (unos 33 minutos; los lotes cambian, así que lo recarga todo)

Run: `npm run cargar:local -w @app/api`, y después, desde `api/`, `npx wrangler d1 execute entrenamiento --local -c wrangler.jsonc --command "SELECT COUNT(*) AS n FROM setups WHERE momento IS NOT NULL AND cierre IS NOT NULL"`.
Expected: «Carga completa de 22 activos», ningún aviso «sin tiempos» y `n = 132000`. Después, `npm run prueba:real -w @app/api` da 3/3.

- [ ] **Step 3: Write the browser test** (`app/e2e/fondeo.spec.ts`; se ejecuta en `ordenador` y en `movil`)

```ts
test("reto de fondeo: empezar, jugar, recargar a mitad, abandonar y ver el final", async ({ page, context }) => {
  await comoRegistrado(context);
  const fugas = vigilarReto(page);   // ninguna respuesta de /api/ (salvo GET /api/fondeo y GET /api/fondeo/<id>) con "momento", "cierre",
                                     // "compra":{, "venta":{ ni fechas "20xx-xx-xxT"
  await page.goto("/");
  await page.getByRole("button", { name: /Reto de fondeo/ }).click();
  await expect(page).toHaveURL(/\/fondeo$/);
  await page.getByRole("radio", { name: "Intradía" }).click();
  await page.getByRole("searchbox").fill("oro");
  await page.getByRole("button", { name: "Oro" }).click();
  await page.getByRole("button", { name: "Empezar reto" }).click();
  await expect(page.getByText(/^Día 1 de \d+ · 1 de \d+ hoy$/)).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: /^0,25 %/ }).click();
    await expect(page.getByText(/ · Saldo [\d.]+ \$$/)).toBeVisible();
    await page.getByRole("button", { name: "Siguiente" }).click();
  }
  await page.reload();
  await expect(page.getByRole("button", { name: /^No entrar/ })).toBeVisible();   // sigue en el que toca, sin resultado
  await page.getByRole("button", { name: "Abandonar reto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abandonar" }).click();
  await expect(page).toHaveURL(/\/fondeo\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "No superado" })).toBeVisible();
  await expect(page.getByText(/^Del \d+ de .+ · Oro$/)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Curva del saldo/ })).toBeVisible();
  await page.goto("/fondeos");
  await expect(page.getByText("No superado")).toBeVisible();
  expect(fugas).toEqual([]);
});

test("el invitado ve el candado en /fondeo", …);   // sin comoRegistrado: «Regístrate gratis para desbloquear»
```

Ajusta los selectores a los nombres reales de las tareas 7 y 8 (el papel de los chips, el buscador de activos) sin cambiar lo que se comprueba.

- [ ] **Step 4: Accesibilidad**

En `accesibilidad.spec.ts`, añade `/fondeo` y `/fondeos` a la lista de rutas. Añade también una prueba que abre un reto y comprueba la pantalla de jugar, decide una vez y vuelve a comprobarla, y después abandona y comprueba el final; todo en los dos modos.

Run: `npm run e2e -w @app/app`
Expected: todas pasan, las 67 de antes y las nuevas, en los dos proyectos; las 5 saltadas a propósito siguen saltadas.

- [ ] **Step 5: Capturas** (`capturas-hito-7.spec.ts`, con la etiqueta `@capturas`, como `capturas-hito-5.spec.ts`)

Pantallas: Inicio con la tarjeta, Configurar, Jugar antes y después de decidir, Final e Historial, en ordenador y en móvil.

Run: `npm run capturas -w @app/app -- capturas-hito-7`
Expected: los jpg en `docs/capturas/hito-7/`; ábrelos y compruébalos.

- [ ] **Step 6: Comprobación completa**

Run: `npm test && npm run tipos -w @app/nucleo && npm run tipos -w @app/api && npm run tipos -w @app/app`, y desde `fabrica/`, `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest`.
Expected: todo en verde.

- [ ] **Step 7: El resultado en la spec**

Añade «## 13. Resultado» a la spec del hito 7, como en la del hito 10:
- las pruebas de cada parte;
- los tiempos de generar y cargar;
- el tamaño de la lista del reto del navegador («Día 1 de N»);
- las capturas;
- lo que haya salido distinto de la spec.

- [ ] **Step 8: Commit**

```bash
git add app/e2e app/public/catalogo-resumen.json docs/capturas/hito-7 docs/superpowers/specs/2026-09-26-hito-7-reto-fondeo-design.md
git commit -m "test(app): reto de fondeo en el navegador (ordenador y móvil), accesibilidad y capturas; resultado del hito 7"
```
