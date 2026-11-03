# Hito 4: más indicadores. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **En este proyecto, executing-plans en la sesión principal (sin subagentes por tarea) y un solo revisor al final** (preferencia del autor).

**Goal:** pasar de 7 a 18 indicadores en los gráficos, con las fórmulas de TradingView, un menú agrupado y con buscador, y lo de ahora (cuenta, invitado, colores, preferencias) funcionando igual para los nuevos.

**Architecture:** las fórmulas, en `nucleo/src/indicadores.ts`, probadas contra valores de referencia de un script de Python aparte. Cada tipo de indicador se describe una vez en `app/src/graficos/tipos.ts` (un `Record` por tipo, así que olvidar uno no compila); de esa descripción salen la clave, el nombre, el panel, las líneas, la validación de las preferencias y el menú. El dibujo sigue siendo un `switch` exhaustivo en `datos.ts`.

**Tech Stack:** TypeScript, React, Lightweight Charts 5.2, Vitest, Playwright; Python 3.12 con pandas (solo el script de referencias).

**Spec:** `docs/superpowers/specs/2026-11-03-hito-4-indicadores-design.md`

## Global Constraints

- Los 11 nuevos: WMA, Keltner, Donchian, Parabolic SAR, Supertrend, ADX/DMI, Estocástico, Stoch RSI, CCI, Puntos pivote (clásicos), Día anterior. Los valores, rangos, habituales, grupos y líneas, los de la tabla de §6 del spec, tal cual.
- Fórmulas de TradingView (§7 del spec); las medias exponenciales y de Wilder arrancan con la media simple, como ahora (`suavizar`).
- `null` = «todavía no hay valor»; nunca `NaN` en una serie.
- Ningún indicador usa velas posteriores a la que pinta.
- Textos en `app/src/textos.ts`, en español, con la coma decimal y el guion entre valores («Keltner 20-2-10», «SAR 0,02-0,02-0,2»). Entre cifra y unidad, `UNIDAD` (no hay unidades nuevas en este hito).
- Sin cambios en la API, la base de datos ni la fábrica (el script de referencias no importa nada de `fabrica`).
- El volumen no cambia (§8 del spec).
- Comprobar el móvil a 393 × 852 (preferencia del autor).
- Pruebas: `npm test --workspaces --if-present -- --testTimeout=30000`; tipos: `npm run tipos -w @app/nucleo` y `npm run tipos -w @app/app`.
- Commits pequeños en la rama `hito-4`, con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; sin push.

## Review Focus

1. **Precios negativos:** los precios son distancias a la entrada, así que la mitad del gráfico es negativa. Donde el código de Pine usa `nz(x[1])` (0 si no hay valor) en la primera vela válida (bandas del Supertrend), con precios reales positivos eso equivale a «quedarse con la banda de la vela»; aquí hay que hacerlo así explícitamente o el Supertrend arranca pegado a 0. Prueba en la tarea 2.
2. **Tramos planos** (14 velas M1 iguales en un activo parado): estocástico, Stoch RSI y CCI dividen entre 0. Se espera `null` en esas velas, sin `NaN` ni `Infinity` y sin romper el gráfico. Pruebas en la tarea 2.
3. **Preferencias de una versión anterior o rotas** (un `{ tipo: "sar", inicio: 2 }`, un tipo desconocido, un MACD con rápida ≥ lenta): se descartan al leer, sin romper la app. Prueba en la tarea 3.
4. **Niveles del día sin el día:** una vela intradía más allá de la última D1 conocida (el «después» que entra en un día nuevo sin su D1) no debe pintar los niveles de ayer como si fueran de hoy: va sin valor. Prueba en la tarea 2.
5. **El buscador en el móvil:** abrir la hoja no debe sacar el teclado (sin `autoFocus`), y buscar no debe dejar fuera un indicador ya puesto que se quiera quitar desde su chip de abajo. Pruebas en la tarea 5.

---

### Task 1: Valores de referencia de los indicadores nuevos

**Files:**
- Create: `fabrica/scripts/referencias_indicadores_nuevos.py`
- Create: `nucleo/test/referencias/indicadores-nuevos.json` (lo escribe el script)

**Interfaces:**
- Consumes: `nucleo/test/referencias/indicadores.json` (9 casos; `velas` = `[open, high, low, close]`).
- Produces: `indicadores-nuevos.json` = `{ "v": 1, "casos": [{ "setup", "activo", "tf", "series": { nombre: (number|null)[] } }] }`, en el mismo orden que los 9 casos de `indicadores.json`, con las 200 últimas cifras de cada serie. Nombres de serie: `wma20`, `kc_media`, `kc_sup`, `kc_inf` (20-2-10), `dc_sup`, `dc_inf`, `dc_media` (20), `sar` (0,02-0,02-0,2), `st_linea`, `st_alcista` (10-3; `st_alcista` con 1 / 0 / null), `dmi_mas`, `dmi_menos`, `adx` (14-14), `est_k`, `est_d` (14-1-3), `est_lento_k`, `est_lento_d` (14-3-3), `srsi_k`, `srsi_d` (3-3-14-14), `cci20`.

- [ ] **Step 1: Escribir el script** con pandas, en bucles sencillos, desde el código de referencia de Pine y las definiciones de §7 del spec (independiente de cómo se escriba el TypeScript). Lee las velas de `indicadores.json`; no importa `fabrica`. Las reglas que no salen de §7:
  - TR de la vela 0 = máximo − mínimo (como `ta.atr`, igual que el `atr()` del núcleo), salvo en el DMI, donde la vela 0 no tiene TR ni +DM/−DM (como `ta.tr` y `ta.change` en `ta.dmi`).
  - DMI: `+DM = up > down and up > 0 ? up : 0` (`up` = cambio del máximo, `down` = −cambio del mínimo); `+DI = 100 · rma(+DM) / rma(TR)`; si `rma(TR)` es 0, se queda el valor anterior (`fixnan`); `ADX = 100 · rma(|+DI − −DI| / (suma o 1 si es 0), suavizado)`.
  - Supertrend, como `ta.supertrend` (abajo), con la regla 1 de Review Focus: en la primera vela con ATR, las bandas son las suyas.
  - SAR, como `ta.sar` (abajo); la vela 0 sin valor.
  - Estocástico, Stoch RSI y CCI: con denominador 0, sin valor.

```text
supertrend(factor, n):                       # Pine, ta.supertrend; dirección −1 = alcista (línea por debajo)
  atr = ta.atr(n); sup = hl2 + factor·atr; inf = hl2 − factor·atr
  inf := inf > inf[1] or close[1] < inf[1] ? inf : inf[1]      # en la primera vela con ATR: inf (regla 1)
  sup := sup < sup[1] or close[1] > sup[1] ? sup : sup[1]      # ídem: sup
  dir = na(atr[1]) ? 1 : st[1] == sup[1] ? (close > sup ? −1 : 1) : (close < inf ? 1 : −1)
  st = dir == −1 ? inf : sup

sar(inicio, paso, maximo):                   # Pine, ta.sar
  en la vela 1: abajo = close > close[1]; extremo = abajo ? high : low; sar = abajo ? low[1] : high[1]; acel = inicio; primera = true
  sar += acel · (extremo − sar)
  si abajo y sar > low:  primera = true; abajo = false; sar = max(high, extremo); extremo = low;  acel = inicio
  si no abajo y sar < high: primera = true; abajo = true; sar = min(low, extremo); extremo = high; acel = inicio
  si no primera: si abajo y high > extremo: extremo = high; acel = min(acel + paso, maximo)
                 si no abajo y low < extremo: extremo = low; acel = min(acel + paso, maximo)
  si abajo: sar = min(sar, low[1], low[2] si vela > 1)  si no: sar = max(sar, high[1], high[2] si vela > 1)
```

- [ ] **Step 2: Ejecutarlo**

Run: `fabrica/.venv/Scripts/python.exe -I fabrica/scripts/referencias_indicadores_nuevos.py`
Expected: `Escrito …indicadores-nuevos.json (… KB, 9 casos)`, y en cada caso las 20 series con 200 cifras.

- [ ] **Step 3: Commit**

```bash
git add fabrica/scripts/referencias_indicadores_nuevos.py nucleo/test/referencias/indicadores-nuevos.json
git commit -m "test(nucleo): valores de referencia de los indicadores del hito 4"
```

### Task 2: Las fórmulas en el núcleo

**Files:**
- Modify: `nucleo/src/indicadores.ts`
- Test: `nucleo/test/indicadores.test.ts`

**Interfaces:**
- Consumes: `sma`, `ema`, `rma`, `rsi`, `atr` (ya están); `Vela` de `nucleo/src/tipos.ts` (`[segundos, open, high, low, close, volumen]`).
- Produces (todas exportadas desde `@app/nucleo`):
  - `wma(valores: Serie, n: number): Serie`
  - `keltner(altos: number[], bajos: number[], cierres: number[], n = 20, multiplicador = 2, nAtr = 10): { media: Serie; sup: Serie; inf: Serie }`
  - `donchian(altos: number[], bajos: number[], n = 20): { sup: Serie; inf: Serie; media: Serie }`
  - `parabolicSar(altos: number[], bajos: number[], cierres: number[], inicio = 0.02, paso = 0.02, maximo = 0.2): Serie`
  - `supertrend(altos: number[], bajos: number[], cierres: number[], nAtr = 10, factor = 3): { linea: Serie; alcista: (boolean | null)[] }`
  - `dmi(altos: number[], bajos: number[], cierres: number[], nDi = 14, nAdx = 14): { mas: Serie; menos: Serie; adx: Serie }`
  - `estocastico(altos: number[], bajos: number[], cierres: number[], n = 14, suavizadoK = 1, nD = 3): { k: Serie; d: Serie }`
  - `stochRsi(cierres: number[], k = 3, d = 3, nRsi = 14, n = 14): { k: Serie; d: Serie }`
  - `cci(altos: number[], bajos: number[], cierres: number[], n = 20): Serie`
  - `nivelesDia(segundos: number[], d1: Vela[]): Record<"pp" | "r1" | "r2" | "r3" | "s1" | "s2" | "s3" | "maximo" | "minimo", Serie>`

- [ ] **Step 1: Pruebas que fallan**, en `indicadores.test.ts`:
  - `describe("igual que la referencia, indicadores nuevos")`: para cada caso de `indicadores-nuevos.json` (con las velas del caso de igual índice de `indicadores.json`), `comparar()` cada serie con la calculada (la tolerancia de ahora); `st_alcista` se compara como `alcista` (1 → true, 0 → false).
  - `it("wma: pesos 1…n")`: `wma([1, 2, 3, 4], 3)` → `[null, null, 14 / 6, 20 / 6]`.
  - `it("donchian: incluye la vela actual")`: `donchian([3, 5, 4], [1, 2, 0], 2)` → `sup [null, 5, 5]`, `inf [null, 1, 0]`, `media [null, 3, 2.5]`.
  - `it("estocástico, Stoch RSI y CCI: un tramo plano no da valor")`: con 30 velas iguales, todas las salidas `null` (ni `NaN` ni `Infinity`); con 20 iguales y luego 20 que suben, las últimas tienen valor.
  - `it("supertrend: con precios negativos arranca en sus bandas")`: una serie que sube de −50 a −10 (40 velas); la primera `linea` con valor es `hl2 − 3·ATR` o `hl2 + 3·ATR` de esa vela, no 0; y las mismas velas + 1000 dan la misma `linea` + 1000 y el mismo `alcista`.
  - `it("sar y supertrend cambian de lado")`: 30 velas que suben y 30 que bajan: `alcista` pasa de true a false; el SAR pasa de estar por debajo de los mínimos a por encima de los máximos.
  - `it("nivelesDia: los del día anterior, y sin valor fuera de los días conocidos")`: `d1` = 3 velas que empiezan en −172 800, −86 400 y 0 (la última, a medio formar), con H/L/C conocidos; `segundos` = [−90 000, −3 600, 60, 90 000]: la 1.ª sin valor (no hay día anterior), la 2.ª con los de la 1.ª D1, la 3.ª con los de la 2.ª D1 (PP = (H + L + C) / 3, R1 = 2·PP − L, S1 = 2·PP − H, R2 = PP + (H − L), S2 = PP − (H − L), R3 = PP + 2·(H − L), S3 = PP − 2·(H − L), máximo = H, mínimo = L) y la 4.ª sin valor (pasada la última D1 + 86 400 s).

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w @app/nucleo -- indicadores`
Expected: FAIL (`wma` y los demás no existen).

- [ ] **Step 3: Implementar las 10 funciones** en `indicadores.ts`, con las reglas de la tarea 1. `keltner` reutiliza `ema` y `atr`; `stochRsi` aplica el estocástico al RSI (máximo = mínimo = cierre = RSI) con su `n`; `estocastico` y `stochRsi` suavizan con `sma`, que da `null` en ventanas con `null` (así un tramo plano no rompe). `nivelesDia`: para cada segundo, la última D1 con inicio ≤ segundo; sin valor si es la primera o si el segundo pasa de su inicio + 86 400.

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w @app/nucleo && npm run tipos -w @app/nucleo`
Expected: PASS, sin errores de tipos.

- [ ] **Step 5: Commit**

```bash
git add nucleo/src/indicadores.ts nucleo/test/indicadores.test.ts
git commit -m "feat(nucleo): los 11 indicadores del hito 4"
```

### Task 3: La descripción única de los 18 y las preferencias

**Files:**
- Modify: `nucleo/src/estrategias.ts` (unión `IndicadorGrafico`)
- Modify: `app/src/graficos/tipos.ts`, `app/src/graficos/datos.ts` (clave, nombre, panel, decimales, líneas), `app/src/preferencias.ts` (`esIndicadorGrafico`), `app/src/textos.ts`
- Test: `app/src/graficos/tipos.test.ts`, `app/src/graficos/datos.test.ts`, `app/src/preferencias.test.ts`

**Interfaces:**
- Produces:
  - En `IndicadorGrafico`, además de los de ahora: `{ tipo: "wma"; periodo }`, `{ tipo: "keltner"; periodo; multiplicador; periodoAtr }`, `{ tipo: "donchian"; periodo }`, `{ tipo: "sar"; inicio; paso; maximo }`, `{ tipo: "supertrend"; periodoAtr; factor }`, `{ tipo: "dmi"; periodo; suavizado }`, `{ tipo: "estocastico"; periodo; suavizadoK; periodoD }`, `{ tipo: "stoch_rsi"; k; d; periodoRsi; periodo }`, `{ tipo: "cci"; periodo }`, `{ tipo: "pivotes" }`, `{ tipo: "dia_anterior" }` (todos los campos `number`).
  - En `tipos.ts`: `type GrupoIndicador = "medias" | "bandas" | "tendencia" | "osciladores" | "volatilidad" | "volumen" | "niveles"`; `TipoIndicador` gana `grupo: GrupoIndicador`, `corto: string` (el nombre del chip: «EMA», «SAR», «Pivotes»), `alias: string[]`, `panel: boolean`, `lineas: number`, `niveles?: number[]`, `decimalesPanel?: 0` (sin él, los del activo), `relacion?: (n: Record<string, number>) => string | null`; `CampoIndicador.decimales: 0 | 1 | 3`; `DEFINICIONES: Record<Tipo, TipoIndicador>`; `TIPOS_INDICADOR: TipoIndicador[]` en el orden de §6 del spec; `indicadorValido(v: unknown): v is IndicadorGrafico`.
  - En `datos.ts`, `claveIndicador`, `nombreIndicador`, `esDePanel`, `decimalesIndicador` y `tonosIndicadores` salen de `DEFINICIONES` (misma firma que ahora). Clave = `tipo` y los valores de sus campos, en orden, unidos por «-» («keltner-20-2-10», «pivotes»); las de los 7 de ahora no cambian.

- [ ] **Step 1: Pruebas que fallan**
  - `tipos.test.ts`: `it("los 18, en el orden y los grupos de la tabla")` (los `tipo` de `TIPOS_INDICADOR` y su `grupo`); `it("valores por defecto y habituales de la tabla")` (p. ej. `DEFINICIONES.estocastico.porDefecto` = `{ tipo: "estocastico", periodo: 14, suavizadoK: 1, periodoD: 3 }`, sus `rapidos` 14-1-3 y 14-3-3; Supertrend 10-3 y 7-3; Donchian 20 y 55; CCI 14 y 20); `it("crearIndicador: SAR con 3 decimales y el inicio no mayor que el máximo")` (`{ inicio: "0,02", paso: "0,02", maximo: "0,2" }` vale; `inicio: "0,3", maximo: "0,2"` da el error de la relación; `inicio: "0,0005"` da el de rango).
  - `datos.test.ts`: `it("nombres y claves de los nuevos")`: `nombreIndicador` da «WMA 20», «Keltner 20-2-10», «Donchian 20», «SAR 0,02-0,02-0,2», «Supertrend 10-3», «ADX 14-14», «Estocástico 14-1-3», «Stoch RSI 3-3-14-14», «CCI 20», «Pivotes», «Día anterior»; las claves de EMA 20, Bollinger 20-2, MACD 12-26-9 y Volumen, las de ahora. `it("panel y líneas")`: `esDePanel` solo en RSI, Estocástico, Stoch RSI, MACD, CCI, ADX/DMI y ATR; `tonosIndicadores([keltner, pivotes, supertrend, ema])` = `[0, 1, 2]`, `[3]`, `[]`, `[4]`.
  - `preferencias.test.ts`: `it("los indicadores nuevos se leen; los rotos o desconocidos se descartan")`: se conservan un Keltner y un SAR válidos; se descartan `{ tipo: "sar", inicio: 2, paso: 0.02, maximo: 0.2 }`, `{ tipo: "macd", rapida: 26, lenta: 12, senal: 9 }`, `{ tipo: "ichimoku" }` y un Estocástico sin `periodoD`.

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w @app/app -- tipos datos preferencias`
Expected: FAIL.

- [ ] **Step 3: Implementar**
  - `DEFINICIONES` con los 18 y los datos de §6 del spec: nombres de fila «SMA», «EMA», «WMA», «Bollinger», «Keltner», «Donchian», «Parabolic SAR», «Supertrend», «ADX/DMI», «RSI», «Estocástico», «Stoch RSI», «MACD», «CCI», «ATR», «Volumen», «Puntos pivote», «Día anterior (máximo y mínimo)». Niveles: RSI 30 y 70; Estocástico y Stoch RSI 20 y 80; CCI −100 y 100. `decimalesPanel: 0` en RSI, Estocástico, Stoch RSI, CCI, ADX/DMI y Volumen. Líneas: Bollinger, Keltner, Donchian, MACD y ADX/DMI 3; Estocástico y Stoch RSI 2; Supertrend y Volumen 0; el resto 1 (Pivotes y Día anterior, una para todas sus líneas). Relaciones: MACD (la de ahora) y SAR («El inicio no puede ser mayor que el máximo»).
  - `valoresIndicador`, `valoresIniciales` y `crearIndicador` pasan a ser genéricos sobre `campos`; `indicadorValido` comprueba los mismos rangos, decimales y relaciones, con números en vez de textos (una función de validación compartida por los dos).
  - `esIndicadorGrafico` de `preferencias.ts` llama a `indicadorValido`.
  - Textos nuevos de los campos en `T.graficos.campos`: «Multiplicador», «Período del ATR», «Inicio», «Paso», «Máximo», «Factor», «Suavizado del ADX», «Suavizado de %K», «%D», «K», «D», «Período del RSI»; en Stoch RSI, la etiqueta de `periodo` es «Período del estocástico».
  - Los alias del buscador (los usa la tarea 5), sin tildes y en minúscula: por lo menos «media», «moving average» en las medias; «bandas» en Bollinger; «canal», «keltner channel» en Keltner; «canal», «donchian channel» en Donchian; «parabolic», «psar» en SAR; «tendencia» en Supertrend; «adx», «dmi», «di», «fuerza» en ADX/DMI; «stochastic», «stoch», «estocastico» en Estocástico; «stochastic rsi», «estocastico rsi» en Stoch RSI; «commodity channel» en CCI; «volatilidad», «rango» en ATR; «pivot», «pivotes», «pp» en Puntos pivote; «maximo», «minimo», «ayer», «previous day» en Día anterior.

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w @app/app -- tipos datos preferencias componentes && npm run tipos -w @app/app`
Expected: PASS (también las pruebas de ahora del menú, que no cambian).

- [ ] **Step 5: Commit**

```bash
git add nucleo/src/estrategias.ts app/src/graficos/tipos.ts app/src/graficos/datos.ts app/src/preferencias.ts app/src/textos.ts app/src/graficos/*.test.ts app/src/preferencias.test.ts
git commit -m "feat(app): la descripción de los 18 indicadores y su validación"
```

### Task 4: Los nuevos en el gráfico

**Files:**
- Modify: `app/src/graficos/datos.ts` (`seriesIndicador`, `SerieIndicador`, `alturaPanel`), `app/src/graficos/Grafico.tsx`, `app/src/graficos/PanelGraficos.tsx`
- Test: `app/src/graficos/datos.test.ts`, `app/src/graficos/Grafico.test.tsx`

**Interfaces:**
- Consumes: las funciones de la tarea 2; `DEFINICIONES` (tarea 3).
- Produces:
  - `seriesIndicador(ind: IndicadorGrafico, velas: Vela[], tiempos: UTCTimestamp[], contexto: ContextoIndicador): SerieIndicador[]`, con `interface ContextoIndicador { temporalidad: Temporalidad; d1: Vela[]; colores: { sube: string; baja: string } }`.
  - `SerieIndicador` gana `estilo?: "puntos"` (SAR), `tono?: number` (qué tono del indicador usa; sin él, el de su orden), `ancho?: 1 | 2` (sin él, 2), `titulo?: string` (etiqueta en el eje). En el Supertrend, cada dato lleva su `color` (`sube` si alcista, `baja` si no).
  - `alturaPanel(alto: number, paneles: number): number` = `Math.round(alto * Math.min(0.27, 0.5 / paneles))`.
  - `PropsGrafico.velasD1?: Vela[]` (sin él, las D1 del «antes»).

- [ ] **Step 1: Pruebas que fallan**
  - `datos.test.ts`: `it("pivotes: siete líneas de un tono, PP más marcada y con su etiqueta")` (claves `pivotes-pp`, `-r1`…`-s3`; `tono` 0 en todas; `ancho` 2 en PP y 1 en el resto; `titulo` «PP», «R1»…); `it("día anterior: máximo y mínimo, etiquetas «Máx. día ant.» y «Mín. día ant.»")`; `it("pivotes y día anterior no se dibujan en D1")` (`[]` con `temporalidad: "D1"`); `it("SAR en puntos; Supertrend con el color de cada lado")`; `it("estocástico con %K y %D y niveles 20 y 80; ADX/DMI con +DI, −DI y ADX")`; `it("alturaPanel: 27 % con uno; la mitad repartida con tres")` (`alturaPanel(400, 1)` = 108, `alturaPanel(400, 3)` = 67).
  - `Grafico.test.tsx` (con el doble de Lightweight Charts que ya usa): `it("tres paneles se reparten la mitad del alto")`; `it("los pivotes usan las D1 que se le pasan")` (con `velasD1` que incluyen la D1 del «después», las velas del día nuevo tienen pivotes).

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w @app/app -- datos Grafico`
Expected: FAIL.

- [ ] **Step 3: Implementar**
  - `seriesIndicador`: un `case` por tipo nuevo, con el `switch` exhaustivo (un `never` al final). Nombres de las líneas, como los de ahora: «(media)», «(superior)», «(inferior)», «%K», «%D», «+DI», «−DI».
  - `Grafico.tsx`: pasa el contexto (`temporalidad`, `velasD1` unidas al «después» con `unirVelas` si llega, `c.sube` y `c.baja`); `estilo: "puntos"` → `LineSeries` con `lineVisible: false`, `pointMarkersVisible: true`, `pointMarkersRadius: 2`; `titulo` → `title` y `lastValueVisible: true`; `ancho` → `lineWidth`; `tono` → `tonos[parte.tono ?? j]`; los paneles con `alturaPanel(p.alto, n)`.
  - `PanelGraficos.tsx`: `velasD1` = `unirVelas(velasDe(antes, "D1"), despuesDe("D1") ?? [])`, en un `useMemo` (lista estable: si cambiara en cada render, el gráfico se rehace). Mira que `recortados` tenga la D1; si no la calcula, añádela igual que las otras.

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w @app/app -- datos Grafico componentes && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Mirarlo en el navegador** con el servidor local (`npm run dev:local -w @app/api` en una pestaña de la Terminal, y la app): en un setup de oro en M5, poner Keltner, SAR, Supertrend, Estocástico, ADX/DMI, CCI, Pivotes y Día anterior; revelar; que nada salte ni se rompa, en claro y en oscuro, en el ordenador y a 393 × 852. Captura para el registro.

- [ ] **Step 6: Commit**

```bash
git add app/src/graficos/datos.ts app/src/graficos/Grafico.tsx app/src/graficos/PanelGraficos.tsx app/src/graficos/*.test.ts*
git commit -m "feat(app): los indicadores nuevos en el gráfico"
```

### Task 5: El menú, por grupos y con buscador

**Files:**
- Modify: `app/src/graficos/MenuIndicadores.tsx`, `app/src/textos.ts`
- Test: `app/src/graficos/componentes.test.tsx`

**Interfaces:**
- Consumes: `TIPOS_INDICADOR`, `GrupoIndicador`, `alias`, `corto` (tarea 3).
- Produces: `coincide(t: TipoIndicador, busqueda: string): boolean` exportada de `tipos.ts` (sin mayúsculas ni tildes; busca en `nombre`, `corto` y `alias`; una búsqueda vacía coincide con todo).

- [ ] **Step 1: Pruebas que fallan**, en `describe("menú de indicadores")`:
  - `it("por grupos, en el orden de la tabla, con su nombre encima")` (los 7 grupos: «Medias», «Bandas y canales», «Tendencia», «Osciladores», «Volatilidad», «Volumen», «Niveles»).
  - `it("el buscador filtra por nombre y alias, sin tildes ni mayúsculas")`: «ESTOCASTICO» deja Estocástico y Stoch RSI; «psar» deja Parabolic SAR; «pivot» deja Puntos pivote; «zzz» enseña «Ningún indicador se llama así.»; borrar vuelve a todos.
  - `it("abrir el menú no enfoca el buscador")` (el foco no está en `searchbox`).
  - `it("con cuenta: Estocástico 14-3-3 de un toque y «Otro» con sus tres campos")`; `it("SAR: «Otro» admite 0,015 y avisa del inicio mayor que el máximo")`.
  - `it("invitado: Pivotes se elige; Estocástico 14-3-3 y «Otro», con candado")`.
  - `it("los niveles dicen que en D1 no se dibujan")` (el texto «En D1 no se dibujan.» bajo el grupo «Niveles»).
  - `it("buscar no quita los chips de los puestos, que se siguen quitando")` (con una EMA 20 puesta y «stoch» buscado, su chip de abajo sigue y su ✕ la quita).

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w @app/app -- componentes`
Expected: FAIL.

- [ ] **Step 3: Implementar** en `MenuIndicadores.tsx`: el buscador (`type="search"`, etiqueta «Buscar indicador», sin `autoFocus`) arriba del panel; las filas, agrupadas con un título por grupo (los grupos sin resultados no salen); la nota de D1 bajo «Niveles»; las filas sin campos con el chip «Mostrar», como el volumen de ahora. Textos en `T.graficos`: `buscar: "Buscar indicador"`, `sinResultados: "Ningún indicador se llama así."`, `grupos: { medias: "Medias", bandas: "Bandas y canales", tendencia: "Tendencia", osciladores: "Osciladores", volatilidad: "Volatilidad", volumen: "Volumen", niveles: "Niveles" }`, `noEnD1: "En D1 no se dibujan."`, `inicioMayor: "El inicio no puede ser mayor que el máximo"` (si la tarea 3 no lo puso ya).

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w @app/app -- componentes && npm run tipos -w @app/app`
Expected: PASS.

- [ ] **Step 5: Mirarlo** en el ordenador y a 393 × 852, en claro y en oscuro: el menú abierto, buscando, con «Otro» del SAR abierto. Que la hoja se desplace bien y nada se salga de la pantalla.

- [ ] **Step 6: Commit**

```bash
git add app/src/graficos/MenuIndicadores.tsx app/src/graficos/tipos.ts app/src/textos.ts app/src/graficos/componentes.test.tsx
git commit -m "feat(app): el menú de indicadores por grupos y con buscador"
```

### Task 6: Extremo a extremo, accesibilidad y capturas

**Files:**
- Create: `app/e2e/indicadores.spec.ts`, `app/e2e/capturas-hito-4.spec.ts`
- Modify: `app/e2e/accesibilidad.spec.ts`

**Interfaces:**
- Consumes: `comoRegistrado`, `empezar`, `fallosGraves`, `fijarModo` de `app/e2e/ayudas.ts`.

- [ ] **Step 1: Escribir** `indicadores.spec.ts` (los dos proyectos, `ordenador` y `movil`): registrado, `empezar(page)`, abrir «+ Indicador», buscar «estoc», pulsar «Estocástico 14-3-3», buscar «super», pulsar «Supertrend 10-3»; cerrar; los chips «Estocástico 14-3-3» y «Supertrend 10-3» están debajo del gráfico; quitar el estocástico con su ✕; responder un setup y pasar al siguiente: el Supertrend sigue puesto; sin `fallosGraves`. En `accesibilidad.spec.ts`, el menú abierto con una búsqueda escrita. `capturas-hito-4.spec.ts` (`@capturas`, carpeta `docs/capturas/hito-4`, como las del hito 9): el menú abierto, el menú buscando «osc», y el gráfico con Keltner, Supertrend, Estocástico y ADX/DMI, en claro y en oscuro.

- [ ] **Step 2: Ejecutarlos** (servidor local parado antes; el e2e arranca el suyo)

Run: `npm run build:local -w @app/app && npm run e2e -w @app/app -- indicadores accesibilidad` y después `npm run capturas -w @app/app -- capturas-hito-4`
Expected: PASS; capturas en `docs/capturas/hito-4/`.

- [ ] **Step 3: Mirar las capturas** una a una (móvil y ordenador, claro y oscuro); arreglar lo que no se vea bien.

- [ ] **Step 4: Commit**

```bash
git add app/e2e/indicadores.spec.ts app/e2e/capturas-hito-4.spec.ts app/e2e/accesibilidad.spec.ts docs/capturas/hito-4
git commit -m "test(app): los indicadores nuevos de extremo a extremo y sus capturas"
```

### Task 7: Comprobación con TradingView

**Files:**
- Modify: `docs/superpowers/specs/2026-11-03-hito-4-indicadores-design.md` (§17 Resultado, se crea en la tarea 8; aquí se apunta en el registro de ejecución)

- [ ] **Step 1: Elegir 2 setups** reales (uno de divisas en M15 y uno de oro en H1) y sacar su fecha y precios con `fabrica/.venv/Scripts/python.exe -m fabrica.cli auditar …` (mira su `--help`).
- [ ] **Step 2: En TradingView** (navegador integrado, sin iniciar sesión), en el símbolo que da `auditar`, poner Estocástico 14-1-3, ADX/DMI 14-14, SAR 0,02-0,02-0,2 y Supertrend 10-3, e ir a la vela del setup.
- [ ] **Step 3: Comparar** con la app en el mismo setup (a la vista y, si se puede leer, con los valores de la vela del setup). Diferencias de céntimos por la fuente de datos son normales (fase 1, §4.1); un lado distinto del SAR o del Supertrend, o un ADX muy distinto, no: si sale, volver a la tarea 2.
- [ ] **Step 4: Apuntar** lo visto (setups, capturas, coincide o no) en el registro de ejecución, para el §17 del spec.

### Task 8: Documentos y cierre

**Files:**
- Modify: `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (§4.4, §16 hito 4), `docs/superpowers/specs/2026-09-24-hito-3-app-design.md` («No incluye»), `docs/superpowers/specs/2026-11-03-hito-4-indicadores-design.md` (estado y §17 Resultado)

- [ ] **Step 1: Cambiar los documentos** como dice §14 del spec; en el del hito 4, «Estado: hecho» y un §17 «Resultado» con lo hecho, la comprobación con TradingView (tarea 7) y lo que quede aplazado.
- [ ] **Step 2: Todas las pruebas**

Run: `npm test --workspaces --if-present -- --testTimeout=30000` y `npm run tipos -w @app/nucleo && npm run tipos -w @app/app && npm run tipos -w @app/api`
Expected: PASS en todo.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs
git commit -m "docs: el hito 4 en los documentos de diseño"
```

- [ ] **Step 4: Revisión final:** un solo revisor de toda la rama (`git diff main...hito-4`) contra el spec y la Review Focus; arreglar lo que encuentre, cada arreglo en su commit.
