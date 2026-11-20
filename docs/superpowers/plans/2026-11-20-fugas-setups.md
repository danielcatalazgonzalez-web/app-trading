# Fugas entre setups: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cerrar la fuga 2 con un colchón en la fábrica, regenerar el catálogo con el código actual, comprobarlo con
`medir_fugas.py` y dejar documentados los límites aceptados (fugas 1, 3, 4 y 5).

**Architecture:** La fábrica calcula, en el corte de la reserva, la vela más antigua que enseña un gráfico de
competición (`inicio_alcance`) y descarta de la parte pública los candidatos cuyo «después» no acaba antes. La API no
cambia: el reto diario y el torneo siguen siendo los públicos más recientes, que ahora quedan fuera del alcance.

**Tech Stack:** Python 3.12 (fábrica, pytest, pandas), TypeScript (API, comentario), npm workspaces, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-20-fugas-setups-design.md`

## Global Constraints

- La reserva (`reserva = 1`) no cambia: mismo corte, mismos setups, mismos ids.
- El alcance usa la misma constante que los gráficos (`VELAS_ANTES`, 400).
- El «después» de un setup acaba en `max(compra.fin, venta.fin) + MARGEN_VELAS_DESPUES` velas de su temporalidad de entrada.
- No se sube nada a Cloudflare (hito 3b). `fabrica/datos/secreto-ids.txt` nunca va al repo ni al chat.
- Un commit por pieza lógica, en español, nunca `git add -A` (carpeta anidada «App Trading/»).
- Batería: `npm test --workspaces --if-present -- --testTimeout=30000`, `uv run --directory fabrica pytest` (o
  `.venv/Scripts/python.exe -m pytest` dentro de `fabrica/`) y `npm run e2e -w @app/app`.

## Review Focus

- Un grupo al que el colchón deja con menos candidatos que los 450 públicos: sale con menos, sin fallar (se mira en el
  informe tras regenerar; Tarea 2).
- Un activo con poco histórico antes del corte (el «antes» del corte tiene menos de 400 velas D1): el alcance es su
  primera vela y no falla (Tarea 1, prueba con `VELAS_ANTES` mayor que los datos).
- Un activo sin candidatos (`corte` None): no falla (prueba existente `test_un_activo_sin_setups_es_un_error_y_conserva_su_carpeta`).
- La reserva sale igual con colchón grande o pequeño (Tarea 1).
- El reto diario y el torneo, tal como los elige la API, quedan fuera del alcance de cualquier «antes» de competición
  (Tarea 4, con el script).

---

### Task 1: Colchón en la fábrica

**Files:**
- Modify: `fabrica/src/fabrica/generar.py` (reparto público/reserva en `generar_activo`; `_generar_en`)
- Test: `fabrica/tests/test_generar.py`

**Interfaces:**
- Produces: `inicio_alcance(m1: pd.DataFrame, series: dict[str, Serie], corte: pd.Timestamp) -> pd.Timestamp` y
  `fin_despues(s: SetupFinal) -> pd.Timestamp` en `fabrica/generar.py`; `info["inicio_alcance"]` (ISO o None) y
  `info["estilos"][estilo][estrategia]["colchon"]` (int).
- `_generar_en` llama a `antes(m1, series, s.momento, VELAS_ANTES)` y usa `fin_despues(s)` como `hasta_despues`.
  `VELAS_ANTES` se lee del módulo `fabrica.generar` en cada llamada (las pruebas lo cambian).

- [ ] **Step 1: Pruebas.** En `test_generar.py`:
  - fixture `autouse`, de módulo, que pone `fabrica.generar.VELAS_ANTES = 10` con `pytest.MonkeyPatch.context()`:
    con 400 velas D1 el colchón se comería todos los datos sintéticos (13 meses);
  - `test_ningun_publico_se_resuelve_dentro_de_un_grafico_de_la_reserva(resultado, m1)`: con
    `series = preparar_series(m1)` e `inicio` = la vela más antigua de `antes(m1, series, r.momento, 10)` para todo
    `r` de la reserva: `pd.Timestamp(info["inicio_alcance"]) <= inicio`, `fin_despues(s) <= pd.Timestamp(info["inicio_alcance"])`
    para todo público y la suma de `colchon` de todos los grupos `> 0`;
  - `test_la_reserva_no_cambia_con_el_colchon(m1, monkeypatch)`: los ids de la reserva con `VELAS_ANTES` 2 y 10 son
    iguales;
  - `test_sin_historico_suficiente_el_alcance_es_la_primera_vela(m1, monkeypatch)`: con `VELAS_ANTES = 5000`,
    `generar_activo` no falla, `info["inicio_alcance"] == m1.index[0].isoformat()` y no queda ningún público;
  - `test_orden_generar_escribe_todos_los_ficheros`: espera `(10, 10)` en `(max_por_grupo, velas_antes)`.
- [ ] **Step 2:** `.venv/Scripts/python.exe -m pytest tests/test_generar.py -q` → fallan las nuevas (no existen
  `inicio_alcance`, `fin_despues` ni `colchon`).
- [ ] **Step 3: Código.** En `generar_activo`, tras el corte: `alcance = inicio_alcance(m1, series, corte)` (None si
  no hay corte), `info["inicio_alcance"]`; por grupo, `previos = [s for s in candidatos if s.momento < corte]`,
  `dentro = [s for s in previos if fin_despues(s) <= alcance]`, `cuenta["colchon"] = len(previos) - len(dentro)` y
  la muestra pública sale de `dentro`. `inicio_alcance` es la primera vela más antigua de las temporalidades no
  vacías de `antes(m1, series, corte, VELAS_ANTES)`. Comentario con el porqué (spec §4) en el lugar del de la reserva.
- [ ] **Step 4:** `.venv/Scripts/python.exe -m pytest -q` (toda la fábrica) → pasa.
- [ ] **Step 5: Commit** `feat(fabrica): colchón entre lo público y lo que enseñan los gráficos de competición`.

### Task 2: Regenerar el catálogo

**Files:**
- Modify: `fabrica/README.md` (colchón, `medir_fugas.py` y una sección «Segunda ejecución (20 de noviembre de 2026)»)
- Salida: `fabrica/salida/` (no va al repo)

- [ ] **Step 1:** `fabrica/.venv/Scripts/fabrica.exe generar --activos todos --hasta 2026-09-01` en segundo plano
  (mismos parámetros que el 1 de octubre: desde 2020-01-01, 500 por grupo). Esperado: 22 activos sin errores.
- [ ] **Step 2:** Comprobar el informe: total, reserva por activo (600), que la reserva tenga los mismos ids que
  antes (comparar `privado/reserva.json` con una copia previa en el scratchpad), públicos por grupo (450 o, si no
  llega, cuántos), colchón por activo, `inicio_alcance`, dificultad y avisos. Que `auditoria.csv` lleve la columna
  `escala` y que un «antes» tenga `dia_semana` 2.
- [ ] **Step 3:** README con lo de arriba y las cifras.
- [ ] **Step 4: Commit** `docs(fabrica): segunda ejecución con el colchón y el arreglo de la auditoría`.

### Task 3: Cargar el catálogo en local

- [ ] **Step 1:** Parar la API local si está en marcha (procesos workerd/wrangler en el puerto 8787).
- [ ] **Step 2:** `npm run cargar:local -w @app/api` → carga completa (los lotes cambian) y la reserva del reto
  diario marcada (lo imprime al final).
- [ ] **Step 3:** `npm run sembrar-rankings -w @app/api` y `npm run sembrar-competir -w @app/api`.
- Nada que commitear (estado local).

### Task 4: Volver a medir y documentar

**Files:**
- Modify: `fabrica/scripts/medir_fugas.py` (solo si hiciera falta para el catálogo nuevo)
- Modify: `api/src/reserva-diario.ts` (comentario de `POR_ACTIVO_SEMANAL`: el colchón de la fábrica deja el bloque
  fuera del alcance de los gráficos de competición; ya no es un límite pendiente)
- Modify: `docs/superpowers/specs/2026-11-20-fugas-setups-design.md` (§9 Resultado)

- [ ] **Step 1:** `.venv/Scripts/python.exe scripts/medir_fugas.py --json <scratchpad>/fugas-despues.json` (en
  segundo plano). Esperado: fuga 2 con 0 decididos en el peor caso (diario y torneo) y 0 localizados.
- [ ] **Step 2:** Spec §9 con las cifras de las cinco fugas antes y después, y el comentario de `reserva-diario.ts`.
- [ ] **Step 3: Commit** `docs: resultado de las fugas con el catálogo nuevo`.

### Task 5: Batería completa

- [ ] **Step 1:** Fábrica: `.venv/Scripts/python.exe -m pytest -q` → pasa.
- [ ] **Step 2:** `npm test --workspaces --if-present -- --testTimeout=30000` (salida a un fichero, leer la cola) → pasa.
- [ ] **Step 3:** `npm run e2e -w @app/app` (≈12 min, en segundo plano, con la API local parada antes) → pasa; si
  falla una prueba sin relación por la carga de la CPU, se repite sola.

### Task 6: Revisión final

- [ ] **Step 1:** Un único revisor sobre `git diff main...fugas-setups`, con el spec.
- [ ] **Step 2:** Aplicar sus arreglos (un commit por pieza) y repetir lo que toquen de la batería.

### Task 7: Cerrar

- [ ] **Step 1:** AskUserQuestion: fusionar en main con `--no-ff`.
- [ ] **Step 2:** AskUserQuestion, aparte: subir a GitHub.
- [ ] **Step 3:** Notas de memoria al día (estado, fugas decididas).
