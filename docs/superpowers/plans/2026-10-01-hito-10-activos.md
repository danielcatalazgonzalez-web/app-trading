# Hito 10 — Fábrica con 24 activos: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** pasar de 3 a 24 activos: configurarlos en la fábrica, generar la salida por activo, buscar por activo en la API, cargar en local en menos de 30 minutos y mostrarlos en la app en seis familias con alias.

**Architecture:** la fábrica (Python) escribe cada activo en `fabrica/salida/<id>/` y reescribe dos ficheros generales (`activos.json`, `informe.json`). El cargador local (Node, `api/scripts`) compara el `lote` de cada activo con lo ya cargado y hace carga completa o solo añade. La API usa un índice nuevo `(reserva, activo, azar)` cuando los filtros eligen activos. La app lee los alias del resumen.

**Tech Stack:** Python 3.12 + pandas + pytest (`uv run`), TypeScript, Cloudflare Workers (D1, R2, wrangler `getPlatformProxy`), Vitest con `@cloudflare/vitest-plugin`, React 19.

**Spec:** `docs/superpowers/specs/2026-10-01-hito-10-activos-design.md`

## Global Constraints

- Rama `hito-10`, en la carpeta normal (sin worktree), como los hitos anteriores.
- Python siempre con `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run …` desde `fabrica/`.
- Los ids de `xauusd`, `eurusd` y `btcusd` no cambian; los nuevos son los de la tabla §4 de la spec.
- `VELAS_ANTES = 400`; `--max-por-grupo` por defecto 500; `FRACCION_RESERVA = 0.10` (igual).
- Periodo: datos 2018-01 → 2026-08; setups `--desde 2020-01-01 --hasta 2026-09-01`.
- Límite de tamaño: aviso si `kb_medio_por_setup × 28 × 6.000` pasa de 8 GB.
- API: `VENTANA = 1000` filas por tramo; Entrenar, como mucho 2 tramos; examen, `MAX_TRAMOS_EXAMEN = 6`; D1 admite 100 parámetros por consulta.
- Cargador: 32 subidas a R2 a la vez; sentencias de 400 filas; apunte en `api/.wrangler/state/catalogo-cargado.json`.
- Textos de la app en español, en `app/src/textos.ts`. Familias: `divisas` «Divisas», `cruces` «Cruces», `metales` «Metales», `materias_primas` «Materias primas», `indices` «Índices», `cripto` «Cripto».
- Sin dependencias nuevas.
- Cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Horas de los índices y del petróleo en HistData:** si siguen otra regla que el oro, todos sus setups quedan desplazados una hora en verano. Lo cubre la tarea 3 (`huecos_locales` con su prueba) y la revisión de la tarea 7.
2. **Filtros estrechos con 24 activos** («un activo + una estrategia»): la sesión tiene que salir completa y el examen de 60 posible, sin leer más filas. Pruebas en la tarea 4.
3. **Carga cortada o con la API en marcha:** repetirla tiene que ser seguro y el error, claro. `planCarga` y sentencias idempotentes, con pruebas en la tarea 5; el mensaje de ficheros en uso se comprueba a mano en la tarea 7.
4. **Salida mezclada** (formato antiguo, activos con parámetros distintos o que ya no están en la configuración): rechazo o aviso, nunca una carga silenciosa. Pruebas en la tarea 2.
5. **Resumen del catálogo con 24 activos:** unas 15.000 combinaciones posibles; tiene que seguir siendo ligero (< 1 MB) y los conteos de Entrenar, instantáneos. Se mide en la tarea 7.

---

### Task 1: Los 24 activos en la configuración

**Files:**
- Modify: `fabrica/src/fabrica/config.py`
- Modify: `fabrica/src/fabrica/auditoria.py` (quitar `SIMBOLOS_TRADINGVIEW`; usar `activo.tradingview`)
- Modify: `fabrica/src/fabrica/cli.py:51` (`--max-por-grupo` por defecto 500)
- Test: `fabrica/tests/test_config.py`, `fabrica/tests/test_auditoria.py`, `fabrica/tests/test_generar.py` (el tope de velas del «antes» pasa de 500 a 400)

**Interfaces:**
- Produces:
  - `Activo` gana, al final y con valor por defecto, `alias: tuple[str, ...] = ()` y `tradingview: str = ""`; el comentario de `familia` lista las seis familias;
  - `ACTIVOS` con los 24 de la spec §4, en el orden de la tabla;
  - `FAMILIAS = ("divisas", "cruces", "metales", "materias_primas", "indices", "cripto")`;
  - `VELAS_ANTES = 400`.

- [ ] **Step 1: Write the failing tests** (en `test_config.py` sustituye `test_activos_de_la_primera_tanda`)

```python
from zoneinfo import ZoneInfo
from fabrica.config import ACTIVOS, FAMILIAS, VELAS_ANTES

IDS = ["eurusd", "gbpusd", "usdjpy", "usdchf", "audusd", "usdcad", "nzdusd", "eurgbp", "eurjpy", "gbpjpy",
       "eurchf", "audjpy", "xauusd", "xagusd", "wtiusd", "brentusd", "spx500", "nas100", "ger40", "eu50",
       "uk100", "jp225", "btcusd", "ethusd"]

def test_los_24_activos_en_el_orden_de_la_spec():
    assert list(ACTIVOS) == IDS

def test_cada_activo_esta_bien_configurado():
    for a in ACTIVOS.values():
        assert a.familia in FAMILIAS
        assert a.fuente in {"histdata", "binance"}
        ZoneInfo(a.zona_horario)
        assert a.spread > 0 and a.tamano_unidad > 0
        assert a.tradingview
        assert all(x == x.lower() and x.isascii() for x in a.alias)

def test_valores_de_la_spec():
    assert (ACTIVOS["brentusd"].simbolo_fuente, ACTIVOS["brentusd"].familia) == ("BCOUSD", "materias_primas")
    assert ACTIVOS["usdjpy"].tamano_unidad == 0.01 and ACTIVOS["gbpjpy"].tamano_unidad == 0.01
    assert ACTIVOS["jp225"].decimales == 0 and ACTIVOS["jp225"].zona_horario == "Asia/Tokyo"
    assert ACTIVOS["ger40"].zona_horario == "Europe/Berlin" and ACTIVOS["uk100"].zona_horario == "Europe/London"
    assert ACTIVOS["ethusd"].spread_en_precio(2000.0) == pytest.approx(1.2)   # 0,06 %
    assert ACTIVOS["usdjpy"].spread_en_precio(150.0) == pytest.approx(0.012)  # 1,2 pips de 0,01
    assert "us500" in ACTIVOS["spx500"].alias and "crudo" in ACTIVOS["wtiusd"].alias
    assert VELAS_ANTES == 400
```

En `test_auditoria.py`, añade un caso: con una fila de `spx500` en el CSV, `ficha(...)["simbolo_tradingview"] == "OANDA:SPX500USD"`.

- [ ] **Step 2: Run them to verify they fail**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest tests/test_config.py tests/test_auditoria.py -q`
Expected: FAIL (`ImportError: FAMILIAS`, y el CSV con `spx500` da `KeyError`).

- [ ] **Step 3: Implement** la tabla §4 de la spec en `ACTIVOS`: id, nombre, familia, fuente, símbolo, unidad, tamaño, decimales, spread, `spread_en_porcentaje` (solo cripto), zona (`America/New_York`, `Europe/Berlin`, `Europe/London` o `Asia/Tokyo`), alias y TradingView. Los alias se guardan sin tildes. Además: `VELAS_ANTES = 400`, `--max-por-grupo` 500, y la auditoría con `activo.tradingview or activo.simbolo_fuente`.

- [ ] **Step 4: Run the whole fábrica suite**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest -q`
Expected: PASS (las pruebas de `generar` usan su propio activo `PRUEBA` y no dependen de la lista).

- [ ] **Step 5: Commit**

```bash
git add fabrica && git commit -m "feat(fabrica): los 24 activos del hito 10, 400 velas y 500 setups por grupo"
```

---

### Task 2: La salida por activo

**Files:**
- Modify: `fabrica/src/fabrica/generar.py`
- Modify: `fabrica/src/fabrica/auditoria.py` (`ficha` busca en `salida/*/auditoria.csv`)
- Test: `fabrica/tests/test_generar.py` (adapta las rutas a `salida/prueba/…` y añade las pruebas de abajo), `fabrica/tests/test_auditoria.py` (el fichero de prueba pasa a `salida/eurusd/auditoria.csv` y `salida/eurusd/publico/antes/`)

**Interfaces:**
- Consumes: `ACTIVOS`, `VELAS_ANTES` (tarea 1).
- Produces:
  - `generar(activos, desde, hasta, max_por_grupo, secreto, carpeta_datos, salida) -> dict` (misma firma). Devuelve el informe general;
  - `generar_activo(...)`, sin cambios;
  - `escribir_generales(salida: Path) -> dict`: lee las carpetas de activos y escribe `activos.json` e `informe.json`;
  - `comprobar_disco(ruta: Path, minimo: int = 2**30) -> None`: lanza `SystemExit` si queda menos;
  - formato de `salida/<id>/`: `publico/antes/`, `publico/catalogo/<id>-<estilo>.json.gz`, `privado/despues/`, `privado/reserva/antes/`, `privado/reserva.json`, `auditoria.csv` e `informe.json`;
  - `informe.json` del activo: lo de ahora más `lote` (`secrets.token_hex(8)`), `generado` (ISO UTC), `desde`, `hasta`, `max_por_grupo` y `velas_antes`;
  - `salida/activos.json`: `{"v": 1, "activos": [{"id", "nombre", "familia", "unidad", "alias": [...]}]}`.

- [ ] **Step 1: Write the failing tests** (en `test_generar.py`; `_generar` acepta ahora `max_por_grupo` como argumento)

```python
PRUEBA2 = dataclasses.replace(PRUEBA, id="prueba2", nombre="Prueba 2", alias=("p2",))

def test_cada_activo_va_en_su_carpeta_con_sus_ficheros(...):
    # salida/prueba/{publico/catalogo/prueba-intradia.json.gz, privado/reserva.json, auditoria.csv, informe.json}
    # informe del activo con lote de 16 hex, generado, desde, hasta, max_por_grupo == 10 y velas_antes == 400
    # cada «antes» con ≤ 400 velas por temporalidad; la prueba antichivatos de ahora, en las rutas nuevas

def test_generar_un_activo_no_toca_la_carpeta_de_otro(...):
    # genera prueba, luego solo prueba2 (datos copiados en carpeta_datos/prueba2)
    # el informe y el catálogo de prueba son byte a byte los de antes (mismo lote)

def test_activos_json_sigue_el_orden_de_la_configuracion_y_solo_lo_generado(...):
    # monkeypatch.setitem(config.ACTIVOS, "prueba2", PRUEBA2) y DESPUÉS "prueba": prueba2 queda antes en el orden
    # se genera solo prueba → activos.json == {"v": 1, "activos": [{"id": "prueba", ..., "alias": []}]}
    # luego prueba2 → ids == ["prueba2", "prueba"]

def test_un_activo_que_falla_conserva_su_carpeta_anterior(...):
    # genera prueba; repite con --datos de una carpeta vacía → SystemExit; el lote de prueba no cambia

def test_el_lote_cambia_en_cada_generacion(...)

def test_el_informe_general_junta_los_activos_y_avisa_de_parametros_distintos(...):
    # prueba con max 10, prueba2 con max 12 → informe["total_setups"] == suma de los dos
    # y algún aviso contiene "parámetros distintos"

def test_avisa_de_carpetas_que_no_estan_en_la_configuracion(...):
    # crea salida/fantasma/informe.json → aviso con "fantasma"; no aparece en activos.json

def test_rechaza_la_salida_con_formato_antiguo(...):
    # salida con la marca .salida-fabrica y una carpeta publico/ → SystemExit con "formato antiguo"

def test_para_si_no_queda_disco(monkeypatch, ...):
    # monkeypatch shutil.disk_usage → libre 500 MB → SystemExit con "espacio"; no se crea salida/prueba
```

En `test_auditoria.py`: `ficha(ID, salida)` encuentra el setup en `salida/eurusd/auditoria.csv`.

- [ ] **Step 2: Run them to verify they fail**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest tests/test_generar.py tests/test_auditoria.py -q`
Expected: FAIL (no existe `salida/prueba/…`).

- [ ] **Step 3: Implement**

`generar` sigue estos pasos:
1. Rechaza la salida antigua: tiene `publico/` o `privado/` en la raíz. Mensaje: «La salida tiene el formato antiguo: bórrala y genera de nuevo».
2. Mantiene `_comprobar_carpeta` y la marca.
3. Para cada activo: `comprobar_disco(salida)`, genera en `salida/<id>.nueva/` y solo si sale bien sustituye `salida/<id>/` (borra la vieja y renombra la nueva). Si falla, borra `<id>.nueva`, deja la vieja y apunta el error.
4. Al final llama a `escribir_generales(salida)`. Si no salió ningún activo de los pedidos, lanza `SystemExit` igual que ahora, después de reescribir los generales.

`escribir_generales`:
- recorre las carpetas con `informe.json` (las que acaban en `.nueva` no cuentan);
- `activos.json` sale en el orden de `ACTIVOS`; las carpetas que no están en la configuración dan aviso;
- el informe general lleva:
  - `activos`: el informe de cada activo, más los errores de esta ejecución;
  - `total_setups` y `dificultad`;
  - `tamano`: `kb_medio_por_setup`, `total_mb` y `estimado_catalogo_gb = kb × 28 × 6000 / 2**20`. Para calcularlo, cada informe de activo guarda `bytes` y `setups`;
  - `avisos`: dificultad por debajo del 15 %, más de 8 GB, parámetros distintos y carpetas ajenas.

- [ ] **Step 4: Run the whole fábrica suite**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add fabrica && git commit -m "feat(fabrica): salida por activo con lote, activos.json e informe general"
```

---

### Task 3: «todos», descarga que no se para y comprobación de la hora

**Files:**
- Modify: `fabrica/src/fabrica/cli.py`
- Create: `fabrica/src/fabrica/horario.py`, `fabrica/scripts/comprobar_horario.py`
- Modify: `fabrica/README.md` (salida por activo, `todos`, comprobar la hora)
- Test: `fabrica/tests/test_generar.py` (CLI), `fabrica/tests/test_horario.py`

**Interfaces:**
- Produces:
  - `_activos("todos", parser)` → `list(ACTIVOS)`;
  - `descargar` en la CLI: captura la excepción de cada activo, imprime `<id>: FALLO <error>`, sigue con los demás y al final lanza `SystemExit(1)` si alguno falló;
  - `huecos_locales(tiempos: pd.DatetimeIndex, zona: str, inicio: str, fin: str, min_minutos: int = 30) -> list[tuple[pd.Timestamp, pd.Timestamp]]`: huecos entre velas consecutivas de al menos `min_minutos` dentro de `[inicio, fin)`, con las horas en la zona del mercado.

- [ ] **Step 1: Write the failing tests**

```python
def test_todos_son_todos_los_de_la_configuracion(monkeypatch):
    llamados = []
    monkeypatch.setattr("fabrica.cli.descargar", lambda a, *_: llamados.append(a) or [])
    main(["descargar", "--activos", "todos", "--hasta", "2020-01"])
    assert llamados == list(config.ACTIVOS)

def test_descargar_sigue_si_un_activo_falla(monkeypatch, capsys):
    def falso(a, *_):
        if a == "eurusd": raise RuntimeError("sin red")
        return []
    monkeypatch.setattr("fabrica.cli.descargar", falso)
    with pytest.raises(SystemExit) as fin:
        main(["descargar", "--activos", "eurusd,btcusd", "--hasta", "2020-01"])
    assert fin.value.code == 1
    salida = capsys.readouterr().out
    assert "eurusd: FALLO" in salida and "btcusd: 0 meses nuevos" in salida

def test_huecos_locales_en_la_hora_del_mercado():
    # velas M1 de una semana de julio de 2025 sin las de 21:00-22:00 UTC (17:00-18:00 en Nueva York)
    huecos = huecos_locales(indice, "America/New_York", "2025-07-14", "2025-07-15")
    assert [(a.strftime("%H:%M"), b.strftime("%H:%M")) for a, b in huecos] == [("17:00", "18:00")]
```

- [ ] **Step 2: Run them to verify they fail**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest tests/test_generar.py tests/test_horario.py -q`
Expected: FAIL («Activos desconocidos: todos», `ModuleNotFoundError: fabrica.horario`).

- [ ] **Step 3: Implement**

`huecos_locales` devuelve cada hueco desde el final de la última vela hasta la siguiente, como pares de horas locales. `comprobar_horario.py`:
- para cada activo con datos en `datos/crudos` y en las semanas del 13 de enero y el 14 de julio de 2019, 2022 y 2025 (de lunes a viernes);
- imprime los huecos de 30 minutos o más en hora local, agrupados por la hora en que empiezan;
- al final, una línea por activo: `OK` si las pausas de enero y de julio caen a la misma hora local, o `REVISAR` si no.

- [ ] **Step 4: Run the whole fábrica suite**

Run: `UV_PYTHON_INSTALL_DIR="C:/Users/danie/.uv/python" uv run pytest -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add fabrica && git commit -m "feat(fabrica): --activos todos, la descarga sigue si falla un activo y comprobación de la hora"
```

---

### Task 4: La API busca por activo

**Files:**
- Create: `api/migraciones/0003_indice_activo.sql`
- Modify: `api/src/sesiones.ts` (`elegirSetups`), `api/src/examenes.ts` (`elegirNoVistos`)
- Test: `api/test/sesiones.test.ts`, `api/test/examen.test.ts`, `api/test/migracion.test.ts`

**Interfaces:**
- Produces:
  - índice `setups_activo_azar ON setups (reserva, activo, azar)`;
  - `porActivo(k: number): number = Math.ceil(VENTANA / k)`, exportado desde `sesiones.ts`;
  - `elegirSetups` y `elegirNoVistos` con las mismas firmas.

- [ ] **Step 1: Write the failing tests**

Ayuda en el test: `const ESTRATEGIAS = ["cruce_medias", "rebote_rsi", "cruce_macd", "bollinger", "ruptura_rango", "retroceso_tendencia"]` y `sembrarFilas(Array.from({ length: 24 * 500 }, (_, i) => fila(50_000 + i, { activo: `act${String(i % 24).padStart(2, "0")}`, estrategia: ESTRATEGIAS[Math.floor(i / 24) % 6] })))`. Así cada activo tiene 500 setups, unos 83 por estrategia.

```ts
it("con 24 activos, un activo y una estrategia dan la sesión completa sin leer más filas", async () => {
  const filtros = { activos: ["act03"], estrategias: ["rebote_rsi"] };
  const { ids, filasLeidas } = await elegirSetups(env.DB, "lector3", filtros, 20, 123_456_789);
  expect(ids).toHaveLength(20);
  // todos son de act03 y rebote_rsi (comprobado contra la tabla)
  expect(filasLeidas).toBeLessThanOrEqual(2 * VENTANA + 100);
});
it("con varios activos elegidos los reparte y no repite", async () => { /* act01, act02: 40 ids únicos, de los dos */ });
```

```ts
// examen.test.ts
it("con 24 activos, un examen de 60 de un activo y una estrategia encuentra 60 no vistos", async () => {
  expect(await elegirNoVistos(env.DB, "lector4", { activos: ["act05"], estrategias: ["bollinger"] }, 60, 987_654_321)).toHaveLength(60);
});
```

```ts
// migracion.test.ts: añade "setups_activo_azar" a la lista de índices que existen
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w api -- sesiones examen migracion`
Expected: FAIL (unos 14 de 20 en la sesión, unos 41 de 60 en el examen, el índice no existe).

- [ ] **Step 3: Implement**

**`elegirSetups` con `filtros.activos`:**
- el tramo «desde» es un `db.batch` con una sentencia por activo: `SELECT id, azar FROM (SELECT … FROM setups INDEXED BY setups_activo_azar WHERE reserva = 0 AND activo = ? AND azar >= ? ORDER BY azar LIMIT ${porActivo(k)}) WHERE 1 = 1<demás condiciones> ORDER BY azar LIMIT ?`;
- si entre todos no llegan a `limite`, un segundo `db.batch` igual con `azar < ?`;
- se juntan por distancia desde `inicio` (`(azar - inicio + 2 ** 31) % 2 ** 31`), se corta a `limite` y `filasLeidas` suma el `meta.rows_read` de cada sentencia;
- sin filtro de activos, el código de ahora.

**`elegirNoVistos` con `filtros.activos`:**
- un cursor por activo: `{ desde: inicio, vuelta: false, fin: false }`;
- cada tramo es un `db.batch` de una sentencia por activo no terminado, con `INDEXED BY setups_activo_azar`, `activo = ?`, `azar >= desde` (más `AND azar < inicio` si `vuelta`) y `LIMIT porActivo(k)`;
- filtra con `cumple` y descarta los vistos, como ahora;
- un activo que devuelve menos de `porActivo(k)` da la vuelta o, si ya la dio, termina;
- como mucho `MAX_TRAMOS_EXAMEN` tramos.

- [ ] **Step 4: Run the whole API suite and the types**

Run: `npm test -w api && npm run tipos -w api`
Expected: PASS (las pruebas de siempre, incluidas «no recorre todo el catálogo» y «da prioridad a los no respondidos», siguen en verde).

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): con filtro de activos, la sesión y el examen buscan por activo (índice nuevo, migración 0003)"
```

---

### Task 5: El cargador local rápido

**Files:**
- Create: `api/scripts/plan-carga.ts` (puro: sin `node:`), `api/scripts/salida.ts` (lectura de `fabrica/salida`)
- Modify: `api/scripts/cargar-local.ts` (reescrito), `api/scripts/resumen-catalogo.ts` (usa `escribirResumen`), `api/vitest.real.config.ts` (`muestraReal` por carpetas de activo), `api/README.md`
- Test: `api/test/plan-carga.test.ts`

**Interfaces:**
- Consumes: el formato de la salida (tarea 2); `filaDeCatalogo`, `valoresFila`, `FilaSetup` (`api/src/catalogo.ts`); `construirResumen`.
- Produces:
  - `type PlanCarga = { tipo: "nada" } | { tipo: "anadir"; activos: string[] } | { tipo: "completa"; activos: string[] }`;
  - `planCarga(cargado: Record<string, string> | null, salida: { id: string; lote: string }[], forzar: boolean): PlanCarga`;
  - `sentenciasInsercion(filas: FilaSetup[], porSentencia = 400): string[]`: `INSERT INTO setups (…12 columnas…) VALUES (…), (…) ON CONFLICT (id) DO NOTHING`, con los textos entre comillas simples (las de dentro, duplicadas) y los números tal cual;
  - en `salida.ts`:
    - `leerActivos(salida: string): Promise<{ activos: ActivoResumen[]; lotes: { id: string; lote: string }[] }>`;
    - `leerActivo(salida: string, id: string): Promise<{ filas: FilaSetup[]; ficheros: [clave: string, ruta: string][] }>`, con las claves `antes/<id>.json.gz` y `despues/<id>.json.gz`;
    - `escribirResumen(salida: string, destino: string): Promise<ResumenCatalogo>`.

- [ ] **Step 1: Write the failing tests**

```ts
describe("planCarga", () => {
  const salida = [{ id: "a", lote: "1" }, { id: "b", lote: "2" }];
  it("sin apunte, completa", () => expect(planCarga(null, salida, false)).toEqual({ tipo: "completa", activos: ["a", "b"] }));
  it("solo activos nuevos, añadir", () => expect(planCarga({ a: "1" }, salida, false)).toEqual({ tipo: "anadir", activos: ["b"] }));
  it("lote cambiado, completa", () => expect(planCarga({ a: "9" }, salida, false).tipo).toBe("completa"));
  it("activo que ya no está, completa", () => expect(planCarga({ a: "1", b: "2", c: "3" }, salida, false).tipo).toBe("completa"));
  it("todo igual, nada", () => expect(planCarga({ a: "1", b: "2" }, salida, false)).toEqual({ tipo: "nada" }));
  it("--completa manda", () => expect(planCarga({ a: "1", b: "2" }, salida, true).tipo).toBe("completa"));
});
describe("sentenciasInsercion", () => {
  it("escapa las comillas y repetirla no duplica filas", async () => {
    const filas = [fila(1, { estrategia: "o'brien" }), ...Array.from({ length: 900 }, (_, i) => fila(2 + i))];
    const sentencias = sentenciasInsercion(filas);
    expect(sentencias).toHaveLength(3);
    for (let vez = 0; vez < 2; vez++) for (const s of sentencias) await env.DB.prepare(s).run();
    // COUNT(*) == 901 y la estrategia de fila(1) es "o'brien"
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w api -- plan-carga`
Expected: FAIL (no existe `../scripts/plan-carga`).

- [ ] **Step 3: Implement**

`plan-carga.ts`: implementa las dos funciones. `salida.ts`: lee los ficheros de la tarea 2. Para la reserva, las etiquetas salen del «antes» de `privado/reserva/antes`, como hace hoy el cargador.

`cargar-local.ts` acepta `--completa` y hace esto:
1. Lee el apunte y la salida y calcula el plan; con `nada`, lo dice y termina.
2. Comprueba el disco: suma de los ficheros a subir más 1 GB, con `fs.statfsSync`.
3. **Si el plan es completa:** borra `.wrangler/state/v3/d1` y `.wrangler/state/v3/r2` y el apunte. Si da `EBUSY` o `EPERM`, termina con «Para la API local ("npm run dev:local") y vuelve a cargar». Después ejecuta `npx wrangler d1 migrations apply entrenamiento --local` (`execSync`, `env: { ...process.env, CI: "1" }`).
4. Abre `getPlatformProxy` y, por cada activo del plan:
   - sube sus ficheros a R2, 32 a la vez, con el progreso cada 5.000;
   - mete sus filas con `env.DB.batch` de 20 sentencias;
   - escribe el apunte.
5. Al final llama a `escribirResumen` y muestra setups, ficheros y minutos.

`vitest.real.config.ts`: `muestraReal` recorre `salida/<id>/publico/catalogo` según `activos.json`.

- [ ] **Step 4: Run the whole API suite and the types**

Run: `npm test -w api && npm run tipos -w api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api && git commit -m "feat(api): cargador local por activos (completa o solo nuevos), 32 subidas a la vez y resumen al final"
```

---

### Task 6: Familias, alias y aviso de sesión corta en la app

**Files:**
- Modify: `nucleo/src/resumen.ts` (`ActivoResumen.alias?: string[]`)
- Modify: `app/src/catalogo/filtros.ts` (`buscarActivos`), `app/src/textos.ts` (`T.filtros.familias`; `buscarEjemplo: "eur, oro, us500…"`), `app/src/pantallas/Entrenar.tsx:170`
- Test: `app/src/catalogo/filtros.test.ts`, `app/src/pantallas/PanelActivos.test.tsx` (nuevo), `app/src/pantallas/Entrenar.test.tsx`

**Interfaces:**
- Consumes: `activos.json` con `alias` (tarea 2) → resumen (tarea 5).
- Produces: `alias` opcional, porque los resúmenes y las pruebas antiguas no lo traen; `buscarActivos` usa `a.alias ?? []`.

- [ ] **Step 1: Write the failing tests**

```ts
// filtros.test.ts
const conAlias = [
  { id: "wtiusd", nombre: "Petróleo WTI", familia: "materias_primas", unidad: "$", alias: ["crudo", "oil", "usoil"] },
  { id: "brentusd", nombre: "Petróleo Brent", familia: "materias_primas", unidad: "$", alias: ["crudo"] },
  { id: "spx500", nombre: "S&P 500", familia: "indices", unidad: "puntos", alias: ["spx", "us500", "sp500"] },
];
it("encuentra por alias y sin tildes", () => {
  expect(buscarActivos(conAlias, "us500").map((a) => a.id)).toEqual(["spx500"]);
  expect(buscarActivos(conAlias, "CRUDO").map((a) => a.id)).toEqual(["wtiusd", "brentusd"]);
  expect(buscarActivos(conAlias, "petroleo").map((a) => a.id)).toEqual(["wtiusd", "brentusd"]);
});
```

```tsx
// PanelActivos.test.tsx
it("muestra las familias en el orden de la lista, con «Cruces» y «Materias primas»", () => {
  // activos: eurusd (divisas), eurjpy (cruces), xauusd (metales), wtiusd (materias_primas), spx500 (indices), btcusd (cripto)
  render(<PanelActivos activos={lista} elegidos={[]} onCambiar={() => {}} />);
  expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent))
    .toEqual(["Divisas", "Cruces", "Metales", "Materias primas", "Índices", "Cripto"]);
});
```

```tsx
// Entrenar.test.tsx: resumen de 24 activos × 600 setups (100 por estrategia); preferencias con activos ["act01"],
// tamaño 20 y el indicador que deja una sola estrategia (RSI → rebote_rsi). No debe salir T.entrenar.corta:
// con la cuenta vieja, 100 × 2000 / 14.400 = 13,9 < 20 → avisa (RED); con la nueva, 100 × 2000 / 600 = 333 → no.
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -w app -- filtros PanelActivos Entrenar`
Expected: FAIL (el alias no se busca, sale «materias_primas» en vez de «Materias primas», y aparece el aviso «corta»).

- [ ] **Step 3: Implement**

- `buscarActivos` busca también en `a.alias ?? []`, normalizando igual que el nombre.
- `T.filtros.familias` gana `cruces: "Cruces"` y `materias_primas: "Materias primas"`.
- En Entrenar, el aviso usa `sesionPuedeSalirCorta(n, totalElegidos, tamano)`, con `totalElegidos = filtrosSesion.activos?.length ? contarSetups(resumen, { activos: filtrosSesion.activos }) : resumen.total`.

- [ ] **Step 4: Run the whole suite and the types**

Run: `npm test && npm run tipos -w app && npm run tipos -w nucleo`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add nucleo app && git commit -m "feat(app): familias Cruces y Materias primas, búsqueda por alias y aviso de sesión corta por activos"
```

---

### Task 7: Los 24 activos de verdad

**Files:**
- Modify: `docs/superpowers/specs/2026-10-01-hito-10-activos-design.md` (§14 nueva «Resultado»: horas, setups, tamaño, tiempos)
- Create: `docs/capturas/hito-10/` (capturas)

- [ ] **Step 1: Datos.** Comprueba que la descarga previa terminó. Su registro está en el scratchpad: `descarga_h10.log`, con «FIN. Fallidos: ninguno». Para cualquier activo que falte: `uv run fabrica descargar --activos <ids> --desde 2018-01 --hasta 2026-08`.
Expected: 24 carpetas en `fabrica/datos/crudos`, cada una con 104 meses.

- [ ] **Step 2: Hora.** Run: `uv run python scripts/comprobar_horario.py`
Expected: `OK` en los 24. Con un `REVISAR`, se corrige la conversión de ese activo en `descarga/histdata.py` con su prueba en `test_descarga_histdata.py` (TDD) antes de seguir, y se apunta como Ruling.

- [ ] **Step 3: Generar.** Borra `fabrica/salida` (formato antiguo). Run, en segundo plano: `uv run fabrica generar --activos todos --hasta 2026-09-01`
Expected:
- 24 activos sin error, unos 144.000 setups;
- `estimado_catalogo_gb` ≤ 8 y unos 6,6 GB en disco;
- sin avisos de dificultad (o apuntados).

- [ ] **Step 4: Cargar.** Para la API local si está en marcha (procesos `workerd` y `wrangler` en el puerto 8787). Run: `npm run cargar:local -w api`
Expected: «completa», menos de 30 minutos y `app/public/catalogo-resumen.json` de menos de 1 MB. Repítelo: debe decir «nada».

- [ ] **Step 5: Pruebas.** Run, en este orden:
  - `npm test`
  - `uv run pytest -q`
  - `npm run prueba:real -w api`
  - `npm run e2e -w app`

Expected: todo en verde (e2e: 66 + 4 saltadas, o las que haya).

- [ ] **Step 6: En la app.** Ejecuta `npm run dev:local -w api` y abre http://localhost:8787 en el navegador del panel. Después:
  - en Entrenar, elige «Petróleo WTI» desde el buscador («crudo») y una estrategia, y haz una sesión de 10 hasta el final;
  - saca capturas del panel de activos, Entrenar y Progreso a `docs/capturas/hito-10/`.

Expected: sesión completa, sin aviso «corta» y familias en orden.

- [ ] **Step 7: Resultado y commit.** Apunta en la spec (§14) las pausas por activo, los setups y huecos por activo (del informe), el tamaño y los tiempos de generación y carga.

```bash
git add docs && git commit -m "docs: resultado del hito 10 con los 24 activos (horas, tamaño, tiempos y capturas)"
```
