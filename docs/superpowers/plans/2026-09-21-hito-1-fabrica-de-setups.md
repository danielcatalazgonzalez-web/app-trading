# Hito 1 — Fábrica de setups (3 activos): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un programa en Python que descarga el histórico de 1 minuto del oro, el EUR/USD y el Bitcoin y genera los ficheros de setups (catálogo, «antes», «después», reserva, auditoría e informe) listos para que los use la app.

**Architecture:** Paquete Python `fabrica` en `fabrica/src/fabrica/`, con un módulo por responsabilidad: descarga, datos, temporalidades, indicadores, estrategias, resultado, contexto, calidad, ventanas, exportación y el proceso `generar` que lo une todo. La descarga de Dukascopy usa la herramienta de Node `dukascopy-node`, instalada en local con versión fija, y Binance se descarga directamente. Todo se prueba con pytest sobre datos sintéticos, sin conexión. Solo la tarea final usa datos reales.

**Tech Stack:** Python 3.12 (gestionado con uv), numpy, pandas 2.x, pyarrow, pytest, TA-Lib 0.8.1 (solo para pruebas), Node.js con dukascopy-node 1.50.0.

**Spec:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (secciones 4.1–4.8, 7.1, 10, 11.1 y 12). Este es el plan del **hito 1 de 10** (sección 16 del spec). Los demás hitos tendrán su propio plan.

## Global Constraints

- Python `>=3.12,<3.13`, gestionado con uv. Dependencias: `numpy>=2.0`, `pandas>=2.2,<3.0`, `pyarrow>=17`. Desarrollo: `pytest>=8.3`, `TA-Lib>=0.8.1`. Node: `dukascopy-node` **1.50.0** exacta.
- Activos de este hito: `xauusd` (Dukascopy), `eurusd` (Dukascopy) y `btcusd` (Binance `BTCUSDT`).
- Datos desde enero de 2018. Setups desde el 1 de enero de 2020.
- Temporalidades: M1, M5, M15, M30, H1, H4 y D1, construidas desde M1. H4 y D1 cierran a las 17:00 de Nueva York.
- Intradía: entrada en M5, contexto en H1, máximo 8 horas. Swing: entrada en H1, contexto en D1, máximo 10 días de trading.
- Stop = 1,5 × ATR(14) de la temporalidad de entrada. Ratios: cruce de medias 1,5; RSI 1,2; MACD 1,5; Bollinger 1,2; ruptura 2,0; retroceso 1,5.
- Si en el mismo minuto se tocan stop y objetivo, cuenta como stop. El spread se descuenta en R.
- «Antes»: 500 velas por temporalidad. «Después»: desde la vela del momento hasta la resolución más 20 velas de la temporalidad de entrada, con un máximo de 1.000 por temporalidad.
- Ningún fichero de `publico/` contiene fechas ni precios reales, ni resultados. Los precios se guardan como distancia a la entrada en la unidad del activo, y los tiempos como segundos relativos al momento del setup.
- El 10 % de cada grupo va a la reserva, que nunca se publica. Los ids son aleatorios (12 caracteres), reproducibles con la misma semilla.
- Nombres, mensajes y comentarios en español. Coste: 0 €. Este hito no necesita ninguna cuenta en ningún servicio.
- Los comandos se lanzan desde la raíz del repositorio con `uv run --directory fabrica ...`.
- Cada commit termina con la línea `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>` (segundo `-m`).

## Review Focus

1. **Cambios de hora (verano/invierno) en Nueva York y Londres:** las velas H4 y D1 y la sesión tienen que cambiar a la hora correcta en las dos estaciones. Pruebas en las tareas 4 y 8.
2. **Tiempos de Binance en microsegundos desde 2025:** un mes de 2025 tiene que leerse con la fecha correcta. Prueba en la tarea 2.
3. **Festivos y huecos de datos dentro de una operación:** esos setups se descartan, en vez de dar resultados falsos. Prueba del festivo en la tarea 9.
4. **Setups del viernes por la tarde y cerca del final de los datos:** en intradía no puede quedar ninguno cuyas 8 horas crucen un cierre, y ninguno puede quedarse sin datos posteriores. Prueba en la tarea 12.
5. **Descarga interrumpida a mitad (se corta internet):** no deja meses a medias, y al relanzarla continúa donde se quedó. Pruebas en la tarea 3.

---

## Estructura de ficheros

```
.gitignore                                  (raíz)
fabrica/
  .python-version                           3.12
  pyproject.toml                            proyecto uv
  package.json                              dukascopy-node fijado
  README.md                                 cómo usar la fábrica
  src/fabrica/
    __init__.py
    config.py         activos, estilos, temporalidades, constantes
    descarga/
      __init__.py
      binance.py      descarga y lectura de Binance
      dukascopy.py    llamada a dukascopy-node y lectura del CSV
    datos.py          guardar/cargar M1 por meses, validación
    temporalidades.py claves de vela y agregación desde M1
    indicadores.py    SMA, EMA, RMA, RSI, MACD, Bollinger, ATR
    estrategias.py    las 6 estrategias
    resultado.py      simulación del resultado y límite swing
    contexto.py       tendencia, volatilidad, sesión, dificultad
    calidad.py        huecos, velas anómalas, cierres
    ventanas.py       velas «antes» y «después»
    modelo.py         SetupFinal
    exportar.py       ids, normalización, JSON comprimido
    generar.py        proceso completo e informe
    cli.py            órdenes «descargar» y «generar»
  tests/
    sinteticos.py     generador de velas M1 de prueba
    test_config.py ... test_generar.py
```

---

### Task 1: Esqueleto del proyecto y configuración

**Files:**
- Create: `.gitignore`, `fabrica/.python-version`, `fabrica/pyproject.toml`, `fabrica/package.json`, `fabrica/README.md`
- Create: `fabrica/src/fabrica/__init__.py`, `fabrica/src/fabrica/descarga/__init__.py`, `fabrica/src/fabrica/config.py`
- Test: `fabrica/tests/test_config.py`

**Interfaces:**
- Consumes: nada.
- Produces: `fabrica.config` con `COLUMNAS_VELA: list[str]`, `Activo` (dataclass con `id, nombre, familia, fuente, simbolo_fuente, unidad, tamano_unidad, decimales, spread, spread_en_porcentaje=False, zona_horario="America/New_York"` y el método `spread_en_precio(precio: float) -> float`), `ACTIVOS: dict[str, Activo]`, `Estilo` (dataclass `id, tf_entrada, tf_contexto, duracion_max: pd.Timedelta | None, dias_trading_max: int | None, graficos_defecto`), `ESTILOS: dict[str, Estilo]`, `TEMPORALIDADES`, `MINUTOS_TF`, `TF_ALINEADAS_NY`, `VELAS_ANTES = 500`, `MAX_VELAS_DESPUES = 1000`, `MARGEN_VELAS_DESPUES = 20`, `FRACCION_RESERVA = 0.10`, `INICIO_DATOS = "2018-01"` e `INICIO_SETUPS`.

- [ ] **Step 1: Crear los ficheros del proyecto**

`.gitignore` (raíz):
```gitignore
# Python
__pycache__/
*.pyc
.venv/
.pytest_cache/
# Node
node_modules/
# Fábrica: datos descargados y ficheros generados (no se suben a GitHub)
fabrica/datos/
fabrica/salida/
```

`fabrica/.python-version`:
```
3.12
```

`fabrica/pyproject.toml`:
```toml
[project]
name = "fabrica"
version = "0.1.0"
description = "Genera los setups de la app de entrenamiento para traders"
requires-python = ">=3.12,<3.13"
dependencies = [
  "numpy>=2.0",
  "pandas>=2.2,<3.0",
  "pyarrow>=17",
]

[dependency-groups]
dev = [
  "pytest>=8.3",
  "TA-Lib>=0.8.1",
]

[project.scripts]
fabrica = "fabrica.cli:main"

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/fabrica"]

[tool.pytest.ini_options]
testpaths = ["tests"]
```

`fabrica/package.json`:
```json
{
  "private": true,
  "description": "Herramienta de descarga de datos de Dukascopy para la fábrica",
  "dependencies": {
    "dukascopy-node": "1.50.0"
  }
}
```

`fabrica/README.md`:
```markdown
# Fábrica de setups

Genera los setups de la app a partir del histórico de 1 minuto.

## Preparación (una sola vez)

    uv sync --directory fabrica
    npm install --prefix fabrica

## Uso

    uv run --directory fabrica fabrica descargar --activos xauusd,eurusd,btcusd --hasta 2026-08
    uv run --directory fabrica fabrica generar --activos xauusd,eurusd,btcusd --hasta 2026-09-01

- `datos/` guarda lo descargado (un fichero por mes). Si se corta, se relanza y continúa.
- `salida/publico/` y `salida/privado/` son lo que se subirá al almacén.
- `salida/auditoria/` e `informe.json` se quedan en este ordenador: contienen fechas y precios reales.

## Pruebas

    uv run --directory fabrica pytest
```

`fabrica/src/fabrica/__init__.py`:
```python
"""Fábrica de setups de la app de entrenamiento."""
```

`fabrica/src/fabrica/descarga/__init__.py`:
```python
"""Descarga de datos de mercado."""
```

- [ ] **Step 2: Escribir la prueba que falla**

`fabrica/tests/test_config.py`:
```python
import pytest

from fabrica.config import ACTIVOS, ESTILOS, MINUTOS_TF, TEMPORALIDADES


def test_activos_de_la_primera_tanda():
    assert set(ACTIVOS) == {"xauusd", "eurusd", "btcusd"}
    assert ACTIVOS["btcusd"].fuente == "binance"
    assert ACTIVOS["btcusd"].simbolo_fuente == "BTCUSDT"


def test_spread_en_precio():
    assert ACTIVOS["eurusd"].spread_en_precio(1.1) == pytest.approx(0.0001)
    assert ACTIVOS["xauusd"].spread_en_precio(2000.0) == pytest.approx(0.30)
    assert ACTIVOS["btcusd"].spread_en_precio(50000.0) == pytest.approx(25.0)


def test_estilos_y_temporalidades():
    assert ESTILOS["intradia"].tf_entrada == "M5"
    assert ESTILOS["intradia"].tf_contexto == "H1"
    assert ESTILOS["swing"].tf_entrada == "H1"
    assert ESTILOS["swing"].tf_contexto == "D1"
    assert ESTILOS["swing"].dias_trading_max == 10
    assert all(tf in MINUTOS_TF for tf in TEMPORALIDADES)
```

- [ ] **Step 3: Instalar y comprobar que la prueba falla**

Run: `uv sync --directory fabrica` y después `uv run --directory fabrica pytest tests/test_config.py -v`
Expected: `uv sync` descarga Python 3.12 si hace falta e instala las dependencias; la prueba FALLA con `ModuleNotFoundError: No module named 'fabrica.config'`.

- [ ] **Step 4: Escribir la configuración**

`fabrica/src/fabrica/config.py`:
```python
"""Configuración de activos, estilos y temporalidades."""
from dataclasses import dataclass

import pandas as pd

COLUMNAS_VELA = ["open", "high", "low", "close", "volume"]


@dataclass(frozen=True)
class Activo:
    id: str
    nombre: str
    familia: str            # "divisas" | "metales" | "indices" | "cripto"
    fuente: str             # "dukascopy" | "binance"
    simbolo_fuente: str     # nombre del activo en la fuente de datos
    unidad: str             # lo que ve el usuario: "pips", "$", "puntos"
    tamano_unidad: float    # cuánto precio es 1 unidad (1 pip de EUR/USD = 0.0001)
    decimales: int          # decimales al expresar distancias en unidades
    spread: float           # spread típico, en unidades (o en % del precio)
    spread_en_porcentaje: bool = False
    zona_horario: str = "America/New_York"   # zona que marca sus cierres de mercado

    def spread_en_precio(self, precio: float) -> float:
        """Spread típico expresado en precio."""
        if self.spread_en_porcentaje:
            return precio * self.spread / 100
        return self.spread * self.tamano_unidad


ACTIVOS: dict[str, Activo] = {
    a.id: a
    for a in [
        Activo("xauusd", "Oro", "metales", "dukascopy", "xauusd", "$", 1.0, 2, 0.30),
        Activo("eurusd", "EUR/USD", "divisas", "dukascopy", "eurusd", "pips", 0.0001, 1, 1.0),
        Activo("btcusd", "Bitcoin", "cripto", "binance", "BTCUSDT", "$", 1.0, 2, 0.05,
               spread_en_porcentaje=True),
    ]
}


@dataclass(frozen=True)
class Estilo:
    id: str
    tf_entrada: str
    tf_contexto: str
    duracion_max: pd.Timedelta | None   # intradía: 8 horas
    dias_trading_max: int | None        # swing: 10 días de trading
    graficos_defecto: tuple[str, str, str]


ESTILOS: dict[str, Estilo] = {
    "intradia": Estilo("intradia", "M5", "H1", pd.Timedelta(hours=8), None, ("M1", "M15", "H1")),
    "swing": Estilo("swing", "H1", "D1", None, 10, ("H1", "H4", "D1")),
}

TEMPORALIDADES = ("M1", "M5", "M15", "M30", "H1", "H4", "D1")
MINUTOS_TF = {"M1": 1, "M5": 5, "M15": 15, "M30": 30, "H1": 60, "H4": 240, "D1": 1440}
TF_ALINEADAS_NY = ("H4", "D1")   # siguen el día de trading, que empieza a las 17:00 de Nueva York

VELAS_ANTES = 500
MAX_VELAS_DESPUES = 1000
MARGEN_VELAS_DESPUES = 20
FRACCION_RESERVA = 0.10
INICIO_DATOS = "2018-01"
INICIO_SETUPS = pd.Timestamp("2020-01-01", tz="UTC")
```

- [ ] **Step 5: Comprobar que pasa e instalar dukascopy-node**

Run: `uv run --directory fabrica pytest tests/test_config.py -v`
Expected: 3 passed.

Run: `npm install --prefix fabrica`
Expected: crea `fabrica/node_modules/dukascopy-node/` y `fabrica/package-lock.json`.

- [ ] **Step 6: Commit**

```bash
git add .gitignore fabrica/.python-version fabrica/pyproject.toml fabrica/uv.lock fabrica/package.json fabrica/package-lock.json fabrica/README.md fabrica/src fabrica/tests
git commit -m "feat(fabrica): esqueleto del proyecto y configuración de activos" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: Descarga de Binance

**Files:**
- Create: `fabrica/src/fabrica/descarga/binance.py`
- Test: `fabrica/tests/test_descarga_binance.py`

**Interfaces:**
- Consumes: `fabrica.config.COLUMNAS_VELA`.
- Produces: `binance.url_mes(simbolo: str, mes: str) -> str`, `binance.leer_csv_binance(contenido: bytes) -> pd.DataFrame` y `binance.descargar_mes(simbolo: str, mes: str) -> pd.DataFrame`. Todas las velas se devuelven como DataFrame con índice `DatetimeIndex` UTC llamado `tiempo` (apertura de la vela) y columnas `open, high, low, close, volume` en float64.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_descarga_binance.py`:
```python
import hashlib
import io
import zipfile

import pandas as pd
import pytest

from fabrica.descarga import binance

FILAS_MS = (
    b"1577836800000,7195.24,7196.25,7183.14,7186.68,51.64,1577836859999,371099.4,493,19.1,137000.0,0\n"
    b"1577836860000,7187.67,7188.06,7182.44,7184.03,7.24,1577836919999,52050.9,135,2.0,14620.0,0\n"
)
FILAS_US = (
    b"1735689600000000,93576.0,93610.93,93537.5,93610.93,8.21,1735689659999999,768000.0,1313,3.1,290000.0,0\n"
)


def test_url_del_mes():
    assert binance.url_mes("BTCUSDT", "2020-01") == (
        "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2020-01.zip"
    )


def test_lee_tiempos_en_milisegundos():
    df = binance.leer_csv_binance(FILAS_MS)
    assert df.index[0] == pd.Timestamp("2020-01-01 00:00", tz="UTC")
    assert df.index.name == "tiempo"
    assert df.iloc[0].tolist() == [7195.24, 7196.25, 7183.14, 7186.68, 51.64]
    assert list(df.columns) == ["open", "high", "low", "close", "volume"]


def test_lee_tiempos_en_microsegundos_desde_2025():
    df = binance.leer_csv_binance(FILAS_US)
    assert df.index[0] == pd.Timestamp("2025-01-01 00:00", tz="UTC")


def test_ignora_la_cabecera_si_la_hay():
    cabecera = b"open_time,open,high,low,close,volume,close_time,quote_volume,count,taker_buy_volume,taker_buy_quote_volume,ignore\n"
    df = binance.leer_csv_binance(cabecera + FILAS_MS)
    assert len(df) == 2
    assert df.index[1] == pd.Timestamp("2020-01-01 00:01", tz="UTC")


def _zip(contenido: bytes) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("BTCUSDT-1m-2020-01.csv", contenido)
    return buffer.getvalue()


def test_descargar_mes_comprueba_el_checksum(monkeypatch):
    datos = _zip(FILAS_MS)
    suma = hashlib.sha256(datos).hexdigest()
    respuestas = {
        binance.url_mes("BTCUSDT", "2020-01"): datos,
        binance.url_mes("BTCUSDT", "2020-01") + ".CHECKSUM": f"{suma}  BTCUSDT-1m-2020-01.zip".encode(),
    }
    monkeypatch.setattr(binance, "_bajar", lambda url: respuestas[url])
    assert len(binance.descargar_mes("BTCUSDT", "2020-01")) == 2


def test_descargar_mes_rechaza_un_checksum_incorrecto(monkeypatch):
    datos = _zip(FILAS_MS)
    respuestas = {
        binance.url_mes("BTCUSDT", "2020-01"): datos,
        binance.url_mes("BTCUSDT", "2020-01") + ".CHECKSUM": b"0" * 64 + b"  x.zip",
    }
    monkeypatch.setattr(binance, "_bajar", lambda url: respuestas[url])
    with pytest.raises(ValueError, match="Checksum"):
        binance.descargar_mes("BTCUSDT", "2020-01")
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_descarga_binance.py -v`
Expected: FAIL con `ImportError: cannot import name 'binance'`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/descarga/binance.py`:
```python
"""Descarga de velas de 1 minuto de Binance (ficheros públicos mensuales)."""
import hashlib
import io
import urllib.request
import zipfile

import pandas as pd

from fabrica.config import COLUMNAS_VELA

URL_BASE = "https://data.binance.vision/data/spot/monthly/klines"


def url_mes(simbolo: str, mes: str) -> str:
    return f"{URL_BASE}/{simbolo}/1m/{simbolo}-1m-{mes}.zip"


def leer_csv_binance(contenido: bytes) -> pd.DataFrame:
    """Convierte el CSV de Binance en velas M1 con índice UTC."""
    df = pd.read_csv(io.BytesIO(contenido), header=None, usecols=range(6),
                     names=["open_time", *COLUMNAS_VELA])
    if not str(df.iloc[0, 0]).isdigit():   # algunos ficheros traen cabecera
        df = df.iloc[1:]
    df = df.astype({"open_time": "int64", **{c: "float64" for c in COLUMNAS_VELA}})
    # Desde 2025 Binance da los tiempos en microsegundos; antes, en milisegundos.
    unidad = "us" if df["open_time"].iloc[0] > 10**14 else "ms"
    tiempos = pd.to_datetime(df.pop("open_time"), unit=unidad, utc=True)
    df.index = pd.DatetimeIndex(tiempos, name="tiempo")
    return df[COLUMNAS_VELA]


def descargar_mes(simbolo: str, mes: str) -> pd.DataFrame:
    """Descarga un mes, comprueba su checksum SHA-256 y lo devuelve como velas M1."""
    url = url_mes(simbolo, mes)
    datos_zip = _bajar(url)
    esperado = _bajar(url + ".CHECKSUM").decode().split()[0]
    if hashlib.sha256(datos_zip).hexdigest() != esperado:
        raise ValueError(f"Checksum incorrecto en {url}")
    with zipfile.ZipFile(io.BytesIO(datos_zip)) as z:
        return leer_csv_binance(z.read(z.namelist()[0]))


def _bajar(url: str) -> bytes:
    peticion = urllib.request.Request(url, headers={"User-Agent": "fabrica-setups/0.1"})
    with urllib.request.urlopen(peticion, timeout=60) as respuesta:
        return respuesta.read()
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_descarga_binance.py -v`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/descarga/binance.py fabrica/tests/test_descarga_binance.py
git commit -m "feat(fabrica): descarga de velas de Binance con checksum" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: Descarga de Dukascopy y almacén local de datos

**Files:**
- Create: `fabrica/src/fabrica/descarga/dukascopy.py`, `fabrica/src/fabrica/datos.py`
- Test: `fabrica/tests/test_descarga_dukascopy.py`, `fabrica/tests/test_datos.py`

**Interfaces:**
- Consumes: `config.ACTIVOS`, `config.COLUMNAS_VELA`, `binance.descargar_mes`.
- Produces:
  - `dukascopy.comando(simbolo, desde, hasta, carpeta: Path, nombre: str) -> list[str]`.
  - `dukascopy.leer_csv_dukascopy(ruta: Path) -> pd.DataFrame`.
  - `dukascopy.descargar_mes(simbolo: str, mes: str) -> pd.DataFrame`.
  - `datos.CARPETA_DATOS: Path`.
  - `datos.meses(desde: str, hasta: str) -> list[str]`.
  - `datos.descargar(activo_id, desde, hasta, carpeta=CARPETA_DATOS) -> list[str]`, que devuelve los meses nuevos.
  - `datos.validar(df) -> tuple[pd.DataFrame, int]`.
  - `datos.cargar_m1(activo_id, carpeta=CARPETA_DATOS) -> pd.DataFrame`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_descarga_dukascopy.py`:
```python
import subprocess
from pathlib import Path

import pandas as pd
import pytest

from fabrica.descarga import dukascopy

CSV = (
    "timestamp,open,high,low,close,volume\n"
    "1706745540000,2039.1,2039.5,2038.9,2039.2,0.0123\n"   # 2024-01-31 23:59 UTC
    "1706745600000,2039.2,2039.6,2039.0,2039.4,0.0100\n"   # 2024-02-01 00:00 UTC
)


def test_comando(monkeypatch, tmp_path):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "C:/node/node.exe")
    cmd = dukascopy.comando("xauusd", "2024-01-01", "2024-02-01", tmp_path, "velas")
    assert cmd[0] == "C:/node/node.exe"
    assert cmd[1].endswith("index.js")
    for opcion, valor in (("-i", "xauusd"), ("-from", "2024-01-01"), ("-to", "2024-02-01"),
                          ("-t", "m1"), ("-p", "bid"), ("-f", "csv"), ("-fn", "velas")):
        assert cmd[cmd.index(opcion) + 1] == valor
    assert "-v" in cmd


def test_leer_csv(tmp_path):
    ruta = tmp_path / "velas.csv"
    ruta.write_text(CSV)
    df = dukascopy.leer_csv_dukascopy(ruta)
    assert df.index[0] == pd.Timestamp("2024-01-31 23:59", tz="UTC")
    assert df.index.name == "tiempo"
    assert df.iloc[0].tolist() == [2039.1, 2039.5, 2038.9, 2039.2, 0.0123]


def test_leer_csv_con_columnas_inesperadas_da_error_claro(tmp_path):
    ruta = tmp_path / "velas.csv"
    ruta.write_text("a,b\n1,2\n")
    with pytest.raises(ValueError, match="Columnas inesperadas"):
        dukascopy.leer_csv_dukascopy(ruta)


def _falso_run(cmd, **kwargs):
    carpeta = Path(cmd[cmd.index("-dir") + 1])
    nombre = cmd[cmd.index("-fn") + 1]
    (carpeta / f"{nombre}.csv").write_text(CSV)
    return subprocess.CompletedProcess(cmd, 0, "", "")


def test_descargar_mes_se_queda_solo_con_ese_mes(monkeypatch):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", _falso_run)
    df = dukascopy.descargar_mes("xauusd", "2024-01")
    assert len(df) == 1
    assert df.index[0] == pd.Timestamp("2024-01-31 23:59", tz="UTC")


def test_mes_sin_fichero_devuelve_vacio(monkeypatch):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run",
                        lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0, "", ""))
    df = dukascopy.descargar_mes("xauusd", "2024-01")
    assert df.empty and list(df.columns) == ["open", "high", "low", "close", "volume"]


def test_error_de_la_herramienta_se_explica(monkeypatch):
    def falla(cmd, **kwargs):
        raise subprocess.CalledProcessError(1, cmd, "", "instrument not found")
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", falla)
    with pytest.raises(RuntimeError, match="instrument not found"):
        dukascopy.descargar_mes("xauusd", "2024-01")
```

`fabrica/tests/test_datos.py`:
```python
import pandas as pd
import pytest

from fabrica import datos


def _un_minuto(mes: str) -> pd.DataFrame:
    t = pd.DatetimeIndex([pd.Timestamp(f"{mes}-01 00:00", tz="UTC")], name="tiempo")
    return pd.DataFrame({"open": [1.0], "high": [2.0], "low": [0.5], "close": [1.5], "volume": [1.0]}, index=t)


def test_meses():
    assert datos.meses("2019-11", "2020-02") == ["2019-11", "2019-12", "2020-01", "2020-02"]


def test_descargar_guarda_un_fichero_por_mes_y_no_repite(monkeypatch, tmp_path):
    llamadas = []

    def falso(simbolo, mes):
        llamadas.append((simbolo, mes))
        return _un_minuto(mes)

    monkeypatch.setattr(datos.binance, "descargar_mes", falso)
    assert datos.descargar("btcusd", "2020-01", "2020-03", tmp_path) == ["2020-01", "2020-02", "2020-03"]
    assert datos.descargar("btcusd", "2020-01", "2020-03", tmp_path) == []
    assert llamadas[0] == ("BTCUSDT", "2020-01") and len(llamadas) == 3
    assert len(datos.cargar_m1("btcusd", tmp_path)) == 3


def test_descarga_fallida_no_deja_ficheros_a_medias(monkeypatch, tmp_path):
    def falla(simbolo, mes):
        raise RuntimeError("sin conexión")

    monkeypatch.setattr(datos.binance, "descargar_mes", falla)
    with pytest.raises(RuntimeError):
        datos.descargar("btcusd", "2020-01", "2020-01", tmp_path)
    assert list((tmp_path / "btcusd").glob("*")) == []


def test_validar_ordena_quita_duplicados_y_velas_imposibles():
    t = pd.DatetimeIndex(["2020-01-01 00:02", "2020-01-01 00:00", "2020-01-01 00:00", "2020-01-01 00:01"],
                         tz="UTC", name="tiempo")
    df = pd.DataFrame({"open": [1.0, 1.0, 9.0, 1.0], "high": [2.0, 2.0, 9.0, 0.5],
                       "low": [0.5, 0.5, 9.0, 0.4], "close": [1.5, 1.5, 9.0, 0.45],
                       "volume": [1.0, 1.0, 1.0, 1.0]}, index=t)
    buenas, descartadas = datos.validar(df)
    # 00:00 duplicada (se queda la primera); 00:01 es imposible (high < open)
    assert list(buenas.index) == [pd.Timestamp("2020-01-01 00:00", tz="UTC"), pd.Timestamp("2020-01-01 00:02", tz="UTC")]
    assert descartadas == 1


def test_cargar_sin_datos_explica_que_hacer(tmp_path):
    with pytest.raises(FileNotFoundError, match="fabrica descargar"):
        datos.cargar_m1("btcusd", tmp_path)
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_descarga_dukascopy.py tests/test_datos.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/descarga/dukascopy.py`:
```python
"""Descarga de velas de 1 minuto de Dukascopy mediante la herramienta dukascopy-node."""
import shutil
import subprocess
import tempfile
from pathlib import Path

import pandas as pd

from fabrica.config import COLUMNAS_VELA

RAIZ_FABRICA = Path(__file__).resolve().parents[3]
CLI = RAIZ_FABRICA / "node_modules" / "dukascopy-node" / "dist" / "cli" / "index.js"


def comando(simbolo: str, desde: str, hasta: str, carpeta: Path, nombre: str) -> list[str]:
    node = shutil.which("node")
    if node is None:
        raise RuntimeError("No se encuentra Node.js. Instálalo desde https://nodejs.org")
    return [node, str(CLI), "-i", simbolo, "-from", desde, "-to", hasta,
            "-t", "m1", "-p", "bid", "-f", "csv", "-v", "-dir", str(carpeta),
            "-fn", nombre, "-r", "3", "-s"]


def velas_vacias() -> pd.DataFrame:
    return pd.DataFrame({c: pd.Series(dtype="float64") for c in COLUMNAS_VELA},
                        index=pd.DatetimeIndex([], tz="UTC", name="tiempo"))


def leer_csv_dukascopy(ruta: Path) -> pd.DataFrame:
    df = pd.read_csv(ruta)
    columna_tiempo = next((c for c in ("timestamp", "time", "date") if c in df.columns), None)
    faltan = set(COLUMNAS_VELA) - set(df.columns)
    if columna_tiempo is None or faltan:
        raise ValueError(f"Columnas inesperadas en {ruta.name}: {list(df.columns)}")
    tiempo = df.pop(columna_tiempo)
    if pd.api.types.is_numeric_dtype(tiempo):
        indice = pd.to_datetime(tiempo, unit="ms", utc=True)
    else:
        indice = pd.to_datetime(tiempo, utc=True)
    df.index = pd.DatetimeIndex(indice, name="tiempo")
    return df[COLUMNAS_VELA].astype("float64")


def descargar_mes(simbolo: str, mes: str) -> pd.DataFrame:
    """Velas M1 (precio bid) de un mes completo, en UTC."""
    inicio = pd.Timestamp(f"{mes}-01", tz="UTC")
    fin = inicio + pd.offsets.MonthBegin(1)
    with tempfile.TemporaryDirectory() as tmp:
        cmd = comando(simbolo, inicio.strftime("%Y-%m-%d"), fin.strftime("%Y-%m-%d"), Path(tmp), "velas")
        try:
            subprocess.run(cmd, check=True, capture_output=True, text=True)
        except subprocess.CalledProcessError as error:
            raise RuntimeError(f"dukascopy-node falló con {simbolo} {mes}: {error.stderr.strip()}") from error
        ruta = Path(tmp) / "velas.csv"
        if not ruta.exists():
            return velas_vacias()
        df = leer_csv_dukascopy(ruta)
    return df[(df.index >= inicio) & (df.index < fin)]
```

`fabrica/src/fabrica/datos.py`:
```python
"""Guarda y carga las velas M1 descargadas (un fichero parquet por mes)."""
from pathlib import Path

import pandas as pd

from fabrica.config import ACTIVOS, COLUMNAS_VELA
from fabrica.descarga import binance, dukascopy

CARPETA_DATOS = Path(__file__).resolve().parents[2] / "datos" / "crudos"


def meses(desde: str, hasta: str) -> list[str]:
    return [str(p) for p in pd.period_range(desde, hasta, freq="M")]


def descargar(activo_id: str, desde: str, hasta: str, carpeta: Path = CARPETA_DATOS) -> list[str]:
    """Descarga los meses que falten. Cada mes se escribe entero o no se escribe."""
    activo = ACTIVOS[activo_id]
    fuente = dukascopy if activo.fuente == "dukascopy" else binance
    destino = carpeta / activo_id
    destino.mkdir(parents=True, exist_ok=True)
    nuevos = []
    for mes in meses(desde, hasta):
        ruta = destino / f"{mes}.parquet"
        if ruta.exists():
            continue
        velas = fuente.descargar_mes(activo.simbolo_fuente, mes)
        temporal = destino / f"{mes}.tmp"
        velas.to_parquet(temporal)
        temporal.replace(ruta)
        nuevos.append(mes)
    return nuevos


def validar(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """Ordena, quita duplicados y velas imposibles. Devuelve (velas, descartadas)."""
    df = df[~df.index.duplicated(keep="first")].sort_index()
    buenas = (
        df[COLUMNAS_VELA].notna().all(axis=1)
        & (df["high"] >= df[["open", "close"]].max(axis=1))
        & (df["low"] <= df[["open", "close"]].min(axis=1))
        & (df["low"] > 0)
    )
    return df[buenas], int((~buenas).sum())


def cargar_m1(activo_id: str, carpeta: Path = CARPETA_DATOS) -> pd.DataFrame:
    rutas = sorted((carpeta / activo_id).glob("*.parquet"))
    if not rutas:
        raise FileNotFoundError(f"No hay datos de {activo_id}; ejecuta antes «fabrica descargar»")
    velas, _ = validar(pd.concat(pd.read_parquet(r) for r in rutas))
    return velas
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_descarga_dukascopy.py tests/test_datos.py -v`
Expected: 11 passed.

- [ ] **Step 5: Prueba real con un mes de oro (necesita internet)**

Run: `uv run --directory fabrica python -c "from fabrica.descarga import dukascopy as d; df = d.descargar_mes('xauusd', '2024-01'); print(len(df)); print(df.head(3)); print(df.tail(3))"`
Expected: entre 25.000 y 32.000 filas, con tiempos de enero de 2024 en UTC y precios del oro alrededor de 2.000–2.100.
- Si sale `Columnas inesperadas`: ejecuta `node fabrica/node_modules/dukascopy-node/dist/cli/index.js -i xauusd -from 2024-01-02 -to 2024-01-03 -t m1 -f csv -v -dir fabrica/datos/prueba -fn prueba`, mira la cabecera de `fabrica/datos/prueba/prueba.csv` y añade el nombre real de la columna de tiempo a la tupla `("timestamp", "time", "date")` de `leer_csv_dukascopy`.
- Si el volumen viene con otro nombre, pasa `-vu millions` y ajusta `COLUMNAS_VELA` en la lectura con un `df.rename`.

- [ ] **Step 6: Commit**

```bash
git add fabrica/src/fabrica/descarga/dukascopy.py fabrica/src/fabrica/datos.py fabrica/tests/test_descarga_dukascopy.py fabrica/tests/test_datos.py
git commit -m "feat(fabrica): descarga de Dukascopy y almacén local de velas por meses" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: Temporalidades

**Files:**
- Create: `fabrica/src/fabrica/temporalidades.py`, `fabrica/tests/sinteticos.py`
- Test: `fabrica/tests/test_temporalidades.py`

**Interfaces:**
- Consumes: `config.MINUTOS_TF`, `config.TF_ALINEADAS_NY`.
- Produces:
  - `temporalidades.NS_MINUTO: int`.
  - `claves(tiempos: pd.DatetimeIndex, tf: str) -> np.ndarray`: número de vela, que nunca decrece con el tiempo.
  - `clave_de(momento: pd.Timestamp, tf: str) -> int`.
  - `agregar(m1: pd.DataFrame, tf: str) -> pd.DataFrame`: el índice de cada vela es la hora de su primera vela de 1 minuto.
  - `sinteticos.m1_sintetico(desde="2019-01-01", hasta="2019-04-01", precio=1.1, vol=0.0002, semilla=1) -> pd.DataFrame`: mercado cerrado de viernes 17:00 a domingo 17:00, hora de Nueva York.

- [ ] **Step 1: Crear el generador de datos de prueba**

`fabrica/tests/sinteticos.py`:
```python
"""Velas M1 inventadas SOLO para pruebas automáticas (nunca llegan a la app)."""
import numpy as np
import pandas as pd


def m1_sintetico(desde: str = "2019-01-01", hasta: str = "2019-04-01", precio: float = 1.1,
                 vol: float = 0.0002, semilla: int = 1) -> pd.DataFrame:
    """Paseo aleatorio minuto a minuto. Cierra de viernes 17:00 a domingo 17:00 (Nueva York)."""
    rng = np.random.default_rng(semilla)
    t = pd.date_range(desde, hasta, freq="1min", tz="UTC", inclusive="left")
    ny = t.tz_convert("America/New_York")
    dia, hora = ny.dayofweek, ny.hour
    cerrado = (dia == 5) | ((dia == 4) & (hora >= 17)) | ((dia == 6) & (hora < 17))
    t = t[~cerrado]
    close = precio * np.exp(np.cumsum(rng.normal(0, vol, len(t))))
    open_ = np.r_[precio, close[:-1]]
    ruido = np.abs(rng.normal(0, vol / 2, len(t))) * close
    return pd.DataFrame(
        {"open": open_, "high": np.maximum(open_, close) + ruido, "low": np.minimum(open_, close) - ruido,
         "close": close, "volume": rng.uniform(0.1, 1.0, len(t))},
        index=pd.DatetimeIndex(t, name="tiempo"),
    )
```

- [ ] **Step 2: Escribir las pruebas que fallan**

`fabrica/tests/test_temporalidades.py`:
```python
import numpy as np
import pandas as pd

from fabrica.temporalidades import agregar, clave_de, claves


def _t(*textos):
    return pd.DatetimeIndex(list(textos), tz="UTC", name="tiempo")


def test_m5_alineada_a_la_hora_utc():
    k = claves(_t("2024-03-05 10:04", "2024-03-05 10:05", "2024-03-05 10:09"), "M5")
    assert k[1] == k[0] + 1 and k[2] == k[1]


def test_d1_empieza_a_las_17_de_nueva_york_en_invierno():
    # 5 de marzo de 2024: Nueva York en UTC-5 → 17:00 NY = 22:00 UTC
    k = claves(_t("2024-03-05 21:59", "2024-03-05 22:00"), "D1")
    assert k[1] == k[0] + 1


def test_d1_empieza_a_las_17_de_nueva_york_en_verano():
    # 2 de julio de 2024: Nueva York en UTC-4 → 17:00 NY = 21:00 UTC
    k = claves(_t("2024-07-02 20:59", "2024-07-02 21:00", "2024-07-02 21:59"), "D1")
    assert k[1] == k[0] + 1 and k[2] == k[1]


def test_h4_empieza_a_las_17_21_y_01_de_nueva_york():
    # invierno: 17:00 NY = 22:00 UTC, 21:00 NY = 02:00 UTC, 01:00 NY = 06:00 UTC
    k = claves(_t("2024-03-05 21:59", "2024-03-05 22:00", "2024-03-06 01:59",
                  "2024-03-06 02:00", "2024-03-06 06:00"), "H4")
    assert list(np.diff(k)) == [1, 0, 1, 1]


def test_claves_nunca_decrecen_en_los_cambios_de_hora():
    for inicio, fin in (("2024-03-09", "2024-03-12"), ("2024-11-02", "2024-11-05")):
        t = pd.date_range(inicio, fin, freq="1min", tz="UTC")
        for tf in ("H4", "D1"):
            assert np.all(np.diff(claves(t, tf)) >= 0)


def test_clave_de_un_instante():
    assert clave_de(pd.Timestamp("2024-03-05 10:07", tz="UTC"), "M5") == claves(_t("2024-03-05 10:05"), "M5")[0]


def test_agregar_m5():
    t = pd.date_range("2024-03-05 10:00", periods=10, freq="1min", tz="UTC")
    m1 = pd.DataFrame({"open": np.arange(10.0) + 1, "high": np.arange(10.0) + 2, "low": np.arange(10.0),
                       "close": np.arange(10.0) + 1.5, "volume": np.ones(10)},
                      index=pd.DatetimeIndex(t, name="tiempo"))
    v = agregar(m1, "M5")
    assert list(v.index) == [t[0], t[5]]
    assert v.iloc[0].tolist() == [1.0, 6.0, 0.0, 5.5, 5.0]
    assert v.iloc[1].tolist() == [6.0, 11.0, 5.0, 10.5, 5.0]
    assert v.index.name == "tiempo"


def test_agregar_m1_devuelve_una_copia():
    from sinteticos import m1_sintetico
    m1 = m1_sintetico(hasta="2019-01-03")
    v = agregar(m1, "M1")
    pd.testing.assert_frame_equal(v, m1)
    assert v is not m1
```

- [ ] **Step 3: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_temporalidades.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'fabrica.temporalidades'`.

- [ ] **Step 4: Implementar**

`fabrica/src/fabrica/temporalidades.py`:
```python
"""Construye todas las temporalidades a partir de las velas de 1 minuto."""
import numpy as np
import pandas as pd

from fabrica.config import MINUTOS_TF, TF_ALINEADAS_NY

NS_MINUTO = 60_000_000_000


def claves(tiempos: pd.DatetimeIndex, tf: str) -> np.ndarray:
    """Número de vela de cada instante en la temporalidad tf. Nunca decrece con el tiempo."""
    if tf not in TF_ALINEADAS_NY:
        return tiempos.asi8 // (MINUTOS_TF[tf] * NS_MINUTO)
    # H4 y D1: el día de trading empieza a las 17:00 de Nueva York (con su horario de verano)
    local = tiempos.tz_convert("America/New_York").tz_localize(None) - pd.Timedelta(hours=17)
    dia = local.normalize().asi8 // (1440 * NS_MINUTO)
    if tf == "D1":
        return dia
    return dia * 6 + local.hour.to_numpy() // 4


def clave_de(momento: pd.Timestamp, tf: str) -> int:
    return int(claves(pd.DatetimeIndex([momento]), tf)[0])


def agregar(m1: pd.DataFrame, tf: str) -> pd.DataFrame:
    """Velas de la temporalidad tf. El índice es la hora de su primera vela de 1 minuto."""
    if tf == "M1":
        return m1.copy()
    k = claves(m1.index, tf)
    if len(k) > 1 and np.any(np.diff(k) < 0):
        raise ValueError("Las velas de 1 minuto no están ordenadas")
    velas = m1.groupby(k, sort=False).agg(
        open=("open", "first"), high=("high", "max"), low=("low", "min"),
        close=("close", "last"), volume=("volume", "sum"),
    )
    velas.index = m1.index[np.r_[0, np.flatnonzero(np.diff(k)) + 1]] if len(k) else m1.index[:0]
    velas.index.name = "tiempo"
    return velas
```

- [ ] **Step 5: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_temporalidades.py -v`
Expected: 8 passed.

- [ ] **Step 6: Commit**

```bash
git add fabrica/src/fabrica/temporalidades.py fabrica/tests/sinteticos.py fabrica/tests/test_temporalidades.py
git commit -m "feat(fabrica): temporalidades desde M1 con día de trading de Nueva York" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: Indicadores

**Files:**
- Create: `fabrica/src/fabrica/indicadores.py`
- Test: `fabrica/tests/test_indicadores.py`

**Interfaces:**
- Consumes: nada del proyecto.
- Produces, todas con `pd.Series` de entrada y salida y `NaN` mientras se calientan:
  - `sma(s, n)`, `ema(s, n)` y `rma(s, n)`.
  - `rsi(close, n=14)`.
  - `macd(close, rapida=12, lenta=26, senal=9) -> DataFrame[macd, senal, hist]`.
  - `bollinger(close, n=20, k=2.0) -> DataFrame[media, sup, inf]`.
  - `atr(high, low, close, n=14)`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_indicadores.py`:
```python
import numpy as np
import pandas as pd
import pytest
import talib

from fabrica import indicadores as ind

COLA = slice(-300, None)   # comparamos cuando ya se han calentado


@pytest.fixture
def precios():
    rng = np.random.default_rng(7)
    close = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, 2000)))
    return pd.DataFrame({
        "high": close * (1 + np.abs(rng.normal(0, 0.005, 2000))),
        "low": close * (1 - np.abs(rng.normal(0, 0.005, 2000))),
        "close": close,
    })


def test_sma_y_ema_como_talib(precios):
    c = precios.close
    for n in (9, 21, 50, 200):
        np.testing.assert_allclose(ind.sma(c, n).to_numpy()[COLA], talib.SMA(c.to_numpy(), n)[COLA], rtol=1e-9)
        np.testing.assert_allclose(ind.ema(c, n).to_numpy()[COLA], talib.EMA(c.to_numpy(), n)[COLA], rtol=1e-9)


def test_ema_empieza_con_la_media_simple():
    s = pd.Series([1.0, 2.0, 3.0, 4.0])
    e = ind.ema(s, 3)
    assert np.isnan(e[0]) and np.isnan(e[1])
    assert e[2] == pytest.approx(2.0)
    assert e[3] == pytest.approx(0.5 * 4.0 + 0.5 * 2.0)


def test_rsi_como_talib(precios):
    c = precios.close
    np.testing.assert_allclose(ind.rsi(c, 14).to_numpy()[COLA], talib.RSI(c.to_numpy(), 14)[COLA], rtol=1e-6)


def test_rsi_sin_bajadas_vale_100():
    assert ind.rsi(pd.Series(np.arange(1.0, 40.0)), 14).iloc[-1] == 100.0


def test_macd_como_talib(precios):
    c = precios.close
    m = ind.macd(c)
    linea, senal, hist = talib.MACD(c.to_numpy(), 12, 26, 9)
    np.testing.assert_allclose(m["macd"].to_numpy()[COLA], linea[COLA], rtol=1e-6, atol=1e-9)
    np.testing.assert_allclose(m["senal"].to_numpy()[COLA], senal[COLA], rtol=1e-6, atol=1e-9)
    np.testing.assert_allclose(m["hist"].to_numpy()[COLA], hist[COLA], rtol=1e-6, atol=1e-9)


def test_bollinger_como_talib(precios):
    c = precios.close
    b = ind.bollinger(c, 20, 2.0)
    sup, media, inf = talib.BBANDS(c.to_numpy(), timeperiod=20, nbdevup=2.0, nbdevdn=2.0, matype=0)
    np.testing.assert_allclose(b["sup"].to_numpy()[COLA], sup[COLA], rtol=1e-9)
    np.testing.assert_allclose(b["media"].to_numpy()[COLA], media[COLA], rtol=1e-9)
    np.testing.assert_allclose(b["inf"].to_numpy()[COLA], inf[COLA], rtol=1e-9)


def test_atr_como_talib(precios):
    p = precios
    a = ind.atr(p.high, p.low, p.close, 14)
    esperado = talib.ATR(p.high.to_numpy(), p.low.to_numpy(), p.close.to_numpy(), 14)
    np.testing.assert_allclose(a.to_numpy()[COLA], esperado[COLA], rtol=1e-6)


def test_hueco_en_mitad_de_la_serie_da_error():
    with pytest.raises(ValueError, match="huecos"):
        ind.ema(pd.Series([1.0, 2.0, 3.0, np.nan, 5.0]), 2)
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_indicadores.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/indicadores.py`:
```python
"""Indicadores con las fórmulas de TradingView (las medias exponenciales empiezan con la media simple)."""
import numpy as np
import pandas as pd


def _suavizar(s: pd.Series, n: int, alpha: float) -> pd.Series:
    """Media exponencial que arranca con la media simple de los n primeros valores válidos."""
    valores = s.to_numpy(dtype="float64")
    salida = np.full(len(valores), np.nan)
    validos = np.flatnonzero(~np.isnan(valores))
    if len(validos) < n:
        return pd.Series(salida, index=s.index)
    p = validos[0]
    if np.isnan(valores[p:]).any():
        raise ValueError("Hay huecos (NaN) en mitad de la serie")
    anterior = valores[p:p + n].mean()
    salida[p + n - 1] = anterior
    for i in range(p + n, len(valores)):
        anterior = alpha * valores[i] + (1 - alpha) * anterior
        salida[i] = anterior
    return pd.Series(salida, index=s.index)


def sma(s: pd.Series, n: int) -> pd.Series:
    return s.rolling(n).mean()


def ema(s: pd.Series, n: int) -> pd.Series:
    return _suavizar(s, n, 2 / (n + 1))


def rma(s: pd.Series, n: int) -> pd.Series:
    """Media de Wilder, la que usan el RSI y el ATR."""
    return _suavizar(s, n, 1 / n)


def rsi(close: pd.Series, n: int = 14) -> pd.Series:
    cambio = close.diff()
    media_subida = rma(cambio.clip(lower=0), n)
    media_bajada = rma(-cambio.clip(upper=0), n)
    resultado = 100 - 100 / (1 + media_subida / media_bajada)
    return resultado.where(media_bajada != 0, 100.0)


def macd(close: pd.Series, rapida: int = 12, lenta: int = 26, senal: int = 9) -> pd.DataFrame:
    linea = ema(close, rapida) - ema(close, lenta)
    linea_senal = ema(linea, senal)
    return pd.DataFrame({"macd": linea, "senal": linea_senal, "hist": linea - linea_senal})


def bollinger(close: pd.Series, n: int = 20, k: float = 2.0) -> pd.DataFrame:
    media = sma(close, n)
    desviacion = close.rolling(n).std(ddof=0)
    return pd.DataFrame({"media": media, "sup": media + k * desviacion, "inf": media - k * desviacion})


def atr(high: pd.Series, low: pd.Series, close: pd.Series, n: int = 14) -> pd.Series:
    cierre_anterior = close.shift(1)
    rango = pd.concat([high - low, (high - cierre_anterior).abs(), (low - cierre_anterior).abs()],
                      axis=1).max(axis=1)
    return rma(rango, n)
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_indicadores.py -v`
Expected: 8 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/indicadores.py fabrica/tests/test_indicadores.py
git commit -m "feat(fabrica): indicadores con fórmulas de TradingView verificados contra TA-Lib" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: Estrategias

**Files:**
- Create: `fabrica/src/fabrica/estrategias.py`
- Test: `fabrica/tests/test_estrategias.py`

**Interfaces:**
- Consumes: `fabrica.indicadores` (todo), `temporalidades.agregar` (en las pruebas).
- Produces:
  - `Estrategia` (dataclass `id, nombre, ratio, indicadores: tuple[str, ...]`).
  - `ESTRATEGIAS: dict[str, Estrategia]`, con los ids `cruce_medias`, `rebote_rsi`, `cruce_macd`, `bollinger`, `ruptura_rango` y `retroceso_tendencia`.
  - `MULTIPLO_ATR_STOP = 1.5`.
  - `con_indicadores(velas) -> pd.DataFrame`, que añade las columnas `ema9, ema21, ema50, ema200, rsi14, macd, macd_senal, macd_hist, bb_sup, bb_inf, atr14, max20, min20`.
  - `senales(v, estrategia) -> pd.Series[int8]`, con +1 para compra, −1 para venta y 0 cuando no hay señal.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_estrategias.py`:
```python
import numpy as np
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.estrategias import ESTRATEGIAS, con_indicadores, senales
from fabrica.temporalidades import agregar

COLUMNAS = ["open", "high", "low", "close", "ema9", "ema21", "ema50", "ema200", "rsi14", "macd",
            "macd_senal", "macd_hist", "bb_sup", "bb_inf", "max20", "min20"]


def tabla(**columnas):
    n = len(next(iter(columnas.values())))
    datos = {c: [np.nan] * n for c in COLUMNAS}
    datos["atr14"] = [1.0] * n
    datos.update({k: [float(x) for x in v] for k, v in columnas.items()})
    return pd.DataFrame(datos, index=pd.date_range("2024-01-02", periods=n, freq="5min", tz="UTC"))


def test_cruce_medias_compra():
    v = tabla(ema9=[1, 1, 3, 3, 1], ema21=[2] * 5, ema50=[0] * 5, close=[5] * 5)
    assert senales(v, "cruce_medias").tolist() == [0, 0, 1, 0, 0]


def test_cruce_medias_venta():
    v = tabla(ema9=[1, 1, 3, 3, 1], ema21=[2] * 5, ema50=[0] * 5, close=[-5] * 5)
    assert senales(v, "cruce_medias").tolist() == [0, 0, 0, 0, -1]


def test_rebote_rsi():
    v = tabla(rsi14=[25, 29, 31, 72, 69])
    assert senales(v, "rebote_rsi").tolist() == [0, 0, 1, 0, -1]


def test_cruce_macd():
    v = tabla(macd=[-1, 1, 2, -1], macd_senal=[0, 0, 0, 0])
    assert senales(v, "cruce_macd").tolist() == [0, 1, 0, -1]


def test_bollinger():
    v = tabla(close=[5, 0.5, 1.5, 9.5, 8], bb_inf=[1] * 5, bb_sup=[9] * 5)
    assert senales(v, "bollinger").tolist() == [0, 0, 1, 0, -1]


def test_ruptura_rango_solo_la_primera_vela():
    v = tabla(close=[5, 11, 12, 5, -1], max20=[10] * 5, min20=[0] * 5)
    assert senales(v, "ruptura_rango").tolist() == [0, 1, 0, 0, -1]


def test_retroceso_tendencia():
    v = tabla(ema50=[2, 2, 0], ema200=[1, 1, 1], ema21=[10, 10, 10],
              low=[9, 11, 0], high=[12, 12, 11], close=[11, 12, 9])
    assert senales(v, "retroceso_tendencia").tolist() == [1, 0, -1]


def test_sin_atr_valido_no_hay_senal():
    v = tabla(rsi14=[25, 29, 31])
    v.loc[v.index[2], "atr14"] = np.nan
    assert senales(v, "rebote_rsi").tolist() == [0, 0, 0]


def test_estrategia_desconocida():
    with pytest.raises(ValueError, match="desconocida"):
        senales(tabla(close=[1]), "inventada")


@pytest.fixture(scope="module")
def velas_m5():
    return agregar(m1_sintetico(desde="2019-01-01", hasta="2019-05-01"), "M5")


@pytest.mark.parametrize("estrategia", list(ESTRATEGIAS))
def test_hay_compras_y_ventas_en_datos_de_prueba(velas_m5, estrategia):
    s = senales(con_indicadores(velas_m5), estrategia)
    assert (s == 1).sum() > 0 and (s == -1).sum() > 0


@pytest.mark.parametrize("estrategia", list(ESTRATEGIAS))
def test_las_senales_no_miran_el_futuro(velas_m5, estrategia):
    completo = senales(con_indicadores(velas_m5), estrategia)
    corte = 20_000
    recortado = senales(con_indicadores(velas_m5.iloc[:corte]), estrategia)
    assert recortado.tolist() == completo.iloc[:corte].tolist()


def test_ratios_del_spec():
    assert {e.id: e.ratio for e in ESTRATEGIAS.values()} == {
        "cruce_medias": 1.5, "rebote_rsi": 1.2, "cruce_macd": 1.5,
        "bollinger": 1.2, "ruptura_rango": 2.0, "retroceso_tendencia": 1.5,
    }
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_estrategias.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/estrategias.py`:
```python
"""Las 6 estrategias que generan los setups (se evalúan en la vela ya cerrada)."""
from dataclasses import dataclass

import pandas as pd

from fabrica import indicadores as ind


@dataclass(frozen=True)
class Estrategia:
    id: str
    nombre: str
    ratio: float                    # objetivo = distancia del stop × ratio
    indicadores: tuple[str, ...]    # lo que usa, para el filtro de la app


ESTRATEGIAS: dict[str, Estrategia] = {
    e.id: e
    for e in [
        Estrategia("cruce_medias", "Cruce de medias", 1.5, ("EMA",)),
        Estrategia("rebote_rsi", "Rebote de RSI", 1.2, ("RSI",)),
        Estrategia("cruce_macd", "Cruce de MACD", 1.5, ("MACD",)),
        Estrategia("bollinger", "Bollinger", 1.2, ("Bollinger",)),
        Estrategia("ruptura_rango", "Ruptura de rango", 2.0, ()),
        Estrategia("retroceso_tendencia", "Retroceso en tendencia", 1.5, ("EMA",)),
    ]
}

MULTIPLO_ATR_STOP = 1.5


def con_indicadores(velas: pd.DataFrame) -> pd.DataFrame:
    """Añade a las velas de la temporalidad de entrada todo lo que usan las estrategias."""
    v = velas.copy()
    c = v["close"]
    for n in (9, 21, 50, 200):
        v[f"ema{n}"] = ind.ema(c, n)
    v["rsi14"] = ind.rsi(c, 14)
    m = ind.macd(c)
    v["macd"] = m["macd"]
    v["macd_senal"] = m["senal"]
    v["macd_hist"] = m["hist"]
    b = ind.bollinger(c)
    v["bb_sup"] = b["sup"]
    v["bb_inf"] = b["inf"]
    v["atr14"] = ind.atr(v["high"], v["low"], c, 14)
    v["max20"] = v["high"].rolling(20).max().shift(1)
    v["min20"] = v["low"].rolling(20).min().shift(1)
    return v


def _cruce_arriba(a: pd.Series, b: pd.Series) -> pd.Series:
    return (a.shift(1) <= b.shift(1)) & (a > b)


def _cruce_abajo(a: pd.Series, b: pd.Series) -> pd.Series:
    return (a.shift(1) >= b.shift(1)) & (a < b)


def senales(v: pd.DataFrame, estrategia: str) -> pd.Series:
    """+1 compra, −1 venta, 0 nada, en cada vela cerrada de v."""
    c = v["close"]
    if estrategia == "cruce_medias":
        compra = _cruce_arriba(v["ema9"], v["ema21"]) & (c > v["ema50"])
        venta = _cruce_abajo(v["ema9"], v["ema21"]) & (c < v["ema50"])
    elif estrategia == "rebote_rsi":
        compra = (v["rsi14"].shift(1) < 30) & (v["rsi14"] >= 30)
        venta = (v["rsi14"].shift(1) > 70) & (v["rsi14"] <= 70)
    elif estrategia == "cruce_macd":
        compra = _cruce_arriba(v["macd"], v["macd_senal"])
        venta = _cruce_abajo(v["macd"], v["macd_senal"])
    elif estrategia == "bollinger":
        compra = (c.shift(1) < v["bb_inf"].shift(1)) & (c >= v["bb_inf"])
        venta = (c.shift(1) > v["bb_sup"].shift(1)) & (c <= v["bb_sup"])
    elif estrategia == "ruptura_rango":
        compra = (c > v["max20"]) & (c.shift(1) <= v["max20"].shift(1))
        venta = (c < v["min20"]) & (c.shift(1) >= v["min20"].shift(1))
    elif estrategia == "retroceso_tendencia":
        compra = (v["ema50"] > v["ema200"]) & (v["low"] <= v["ema21"]) & (c > v["ema21"])
        venta = (v["ema50"] < v["ema200"]) & (v["high"] >= v["ema21"]) & (c < v["ema21"])
    else:
        raise ValueError(f"Estrategia desconocida: {estrategia}")
    valido = v["atr14"].notna() & (v["atr14"] > 0)
    s = pd.Series(0, index=v.index, dtype="int8")
    s[compra & valido] = 1
    s[venta & valido] = -1
    return s
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_estrategias.py -v`
Expected: 22 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/estrategias.py fabrica/tests/test_estrategias.py
git commit -m "feat(fabrica): las 6 estrategias que generan setups" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: Resultado de cada setup

**Files:**
- Create: `fabrica/src/fabrica/resultado.py`
- Test: `fabrica/tests/test_resultado.py`

**Interfaces:**
- Consumes: `temporalidades.clave_de`.
- Produces:
  - `Resultado` (dataclass congelada `r: float, toca: str, fin: pd.Timestamp, minutos: int`). `toca` vale `"objetivo" | "stop" | "tiempo"`, y `fin` es el instante en que se resuelve (el minuto que toca, más 1 minuto).
  - `simular(m1, momento, limite, entrada, direccion, dist_stop, dist_objetivo, spread) -> Resultado`. Lanza `ValueError` si no hay velas entre `momento` y `limite`.
  - `limite_swing(tiempos_d1: pd.DatetimeIndex, claves_d1: np.ndarray, momento, dias: int) -> pd.Timestamp | None`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_resultado.py`:
```python
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.resultado import limite_swing, simular
from fabrica.temporalidades import agregar, claves

MOMENTO = pd.Timestamp("2024-03-05 10:00", tz="UTC")
LIMITE = MOMENTO + pd.Timedelta(hours=8)


def velas(altos, bajos, cierres=None, inicio="2024-03-05 10:00"):
    cierres = cierres or [(a + b) / 2 for a, b in zip(altos, bajos)]
    t = pd.date_range(inicio, periods=len(altos), freq="1min", tz="UTC")
    return pd.DataFrame({"open": cierres, "high": altos, "low": bajos, "close": cierres,
                         "volume": [1.0] * len(altos)}, index=pd.DatetimeIndex(t, name="tiempo"))


def test_compra_llega_al_objetivo():
    r = simular(velas([100.5, 101.6, 100.0], [99.5, 100.2, 99.0]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r, r.minutos) == ("objetivo", 1.5, 2)
    assert r.fin == MOMENTO + pd.Timedelta(minutes=2)


def test_compra_toca_el_stop():
    r = simular(velas([100.5, 100.8], [99.5, 98.9]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r, r.minutos) == ("stop", -1.0, 2)


def test_stop_y_objetivo_en_el_mismo_minuto_cuenta_como_stop():
    r = simular(velas([101.6], [98.9]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert r.toca == "stop" and r.r == -1.0


def test_venta_llega_al_objetivo():
    r = simular(velas([100.5, 100.8], [99.0, 98.4]), MOMENTO, LIMITE, 100.0, -1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r) == ("objetivo", 1.5)


def test_se_acaba_el_tiempo_y_cierra_al_precio_de_ese_minuto():
    m1 = velas([100.3, 100.4, 100.5], [100.1, 100.2, 100.3], cierres=[100.2, 100.3, 100.4])
    r = simular(m1, MOMENTO, MOMENTO + pd.Timedelta(minutes=3), 100.0, 1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r, r.minutos) == ("tiempo", 0.4, 3)


def test_el_spread_se_descuenta_en_r():
    r = simular(velas([101.6], [99.5]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.1)
    assert r.r == pytest.approx(1.4)


def test_ignora_velas_anteriores_al_momento():
    m1 = velas([100.0, 100.5, 101.6], [90.0, 99.5, 100.2], inicio="2024-03-05 09:59")
    r = simular(m1, MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert r.toca == "objetivo"


def test_sin_velas_despues_da_error():
    with pytest.raises(ValueError):
        simular(velas([100.5], [99.5], inicio="2024-03-05 09:00"), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)


def test_limite_swing_son_10_dias_de_trading():
    m1 = m1_sintetico(desde="2019-03-01", hasta="2019-04-15")
    d1 = agregar(m1, "D1")
    momento = pd.Timestamp("2019-03-05 15:00", tz="UTC")
    p = d1.index.searchsorted(momento, "right") - 1   # día de trading que contiene el momento
    assert limite_swing(d1.index, claves(d1.index, "D1"), momento, 10) == d1.index[p + 11]


def test_limite_swing_sin_datos_suficientes_es_none():
    m1 = m1_sintetico(desde="2019-03-01", hasta="2019-03-12")
    d1 = agregar(m1, "D1")
    assert limite_swing(d1.index, claves(d1.index, "D1"), pd.Timestamp("2019-03-05 15:00", tz="UTC"), 10) is None
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_resultado.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/resultado.py`:
```python
"""Qué pasó después de cada entrada, minuto a minuto."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fabrica.temporalidades import clave_de

UN_MINUTO = pd.Timedelta(minutes=1)


@dataclass(frozen=True)
class Resultado:
    r: float            # resultado en R, con el spread ya descontado
    toca: str           # "objetivo" | "stop" | "tiempo"
    fin: pd.Timestamp   # instante en que se resuelve la operación
    minutos: int


def simular(m1: pd.DataFrame, momento: pd.Timestamp, limite: pd.Timestamp, entrada: float,
            direccion: int, dist_stop: float, dist_objetivo: float, spread: float) -> Resultado:
    """Recorre las velas de 1 minuto desde el momento hasta el límite (sin incluirlo)."""
    i0 = m1.index.searchsorted(momento, side="left")
    i1 = m1.index.searchsorted(limite, side="left")
    if i1 <= i0:
        raise ValueError("No hay velas entre el momento del setup y el límite")
    alto = m1["high"].to_numpy()[i0:i1]
    bajo = m1["low"].to_numpy()[i0:i1]
    if direccion == 1:
        toca_stop, toca_obj = bajo <= entrada - dist_stop, alto >= entrada + dist_objetivo
    else:
        toca_stop, toca_obj = alto >= entrada + dist_stop, bajo <= entrada - dist_objetivo
    p_stop = int(np.argmax(toca_stop)) if toca_stop.any() else None
    p_obj = int(np.argmax(toca_obj)) if toca_obj.any() else None
    if p_stop is not None and (p_obj is None or p_stop <= p_obj):
        p, r, toca = p_stop, -1.0, "stop"
    elif p_obj is not None:
        p, r, toca = p_obj, dist_objetivo / dist_stop, "objetivo"
    else:
        p = i1 - i0 - 1
        cierre = m1["close"].to_numpy()[i0 + p]
        r, toca = direccion * (cierre - entrada) / dist_stop, "tiempo"
    fin = m1.index[i0 + p] + UN_MINUTO
    return Resultado(round(r - spread / dist_stop, 4), toca, fin, int((fin - momento) / UN_MINUTO))


def limite_swing(tiempos_d1: pd.DatetimeIndex, claves_d1: np.ndarray, momento: pd.Timestamp,
                 dias: int) -> pd.Timestamp | None:
    """Inicio del día de trading siguiente al décimo después del de la entrada (None si no hay datos)."""
    pos = int(np.searchsorted(claves_d1, clave_de(momento, "D1"), side="right")) - 1
    siguiente = pos + dias + 1
    if pos < 0 or siguiente >= len(tiempos_d1):
        return None
    return tiempos_d1[siguiente]
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_resultado.py -v`
Expected: 10 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/resultado.py fabrica/tests/test_resultado.py
git commit -m "feat(fabrica): simulación del resultado de cada setup en R" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 8: Contexto y dificultad

**Files:**
- Create: `fabrica/src/fabrica/contexto.py`
- Test: `fabrica/tests/test_contexto.py`

**Interfaces:**
- Consumes: `indicadores.ema`, `indicadores.atr`, `temporalidades.clave_de`.
- Produces:
  - `preparar_contexto(velas_ctx) -> pd.DataFrame`, con las columnas `close, ema50, ema200, atr_pct`.
  - `tendencia(close, ema50, ema200) -> str`, que devuelve `alcista | bajista | rango`.
  - `volatilidad(pct) -> str`, que devuelve `baja | normal | alta`.
  - `sesion(momento) -> str`, que devuelve `asia | londres | nueva_york | cierre`.
  - `dificultad(direccion, tend, vol, rsi, macd_hist) -> tuple[str, int]`, con el nivel `facil | media | dificil`.
  - `etiquetar(momento, direccion, fila_entrada: pd.Series, ctx, claves_ctx, tf_ctx, indicadores) -> dict | None`. El dict lleva las claves `tendencia, volatilidad, sesion, dificultad, puntos_dificultad, indicadores`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_contexto.py`:
```python
import numpy as np
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.contexto import dificultad, etiquetar, preparar_contexto, sesion, tendencia, volatilidad
from fabrica.temporalidades import agregar, claves


def test_tendencia():
    assert tendencia(10, 9, 8) == "alcista"
    assert tendencia(7, 8, 9) == "bajista"
    assert tendencia(8.5, 9, 8) == "rango"
    assert tendencia(10, np.nan, 8) == "rango"


def test_volatilidad():
    assert volatilidad(10) == "baja"
    assert volatilidad(50) == "normal"
    assert volatilidad(80) == "alta"
    assert volatilidad(np.nan) == "normal"


@pytest.mark.parametrize("texto, esperado", [
    ("2024-01-15 07:30", "asia"),         # invierno: Londres = UTC → 07:30
    ("2024-07-01 07:30", "londres"),      # verano: Londres = UTC+1 → 08:30
    ("2024-01-15 13:00", "nueva_york"),
    ("2024-01-15 22:30", "cierre"),
])
def test_sesion_con_hora_de_londres(texto, esperado):
    assert sesion(pd.Timestamp(texto, tz="UTC")) == esperado


def test_dificultad():
    assert dificultad(1, "alcista", "normal", 50, 0.1) == ("facil", 0)
    assert dificultad(1, "bajista", "normal", 50, 0.1) == ("media", 1)
    assert dificultad(1, "rango", "alta", 75, 0.1) == ("dificil", 3)
    assert dificultad(-1, "bajista", "normal", 25, -0.1) == ("media", 1)
    assert dificultad(-1, "bajista", "baja", 50, 0.2) == ("dificil", 2)


def _ctx():
    idx = pd.DatetimeIndex(["2024-03-05 10:00", "2024-03-05 11:00", "2024-03-05 12:00"], tz="UTC", name="tiempo")
    return pd.DataFrame({"close": [10.0, 10.0, 7.0], "ema50": [9.0, 9.0, 8.0],
                         "ema200": [8.0, 8.0, 9.0], "atr_pct": [50.0, 50.0, 90.0]}, index=idx)


def test_etiquetar_usa_la_ultima_vela_de_contexto_cerrada():
    ctx = _ctx()
    fila = pd.Series({"rsi14": 50.0, "macd_hist": 0.5})
    e = etiquetar(pd.Timestamp("2024-03-05 12:30", tz="UTC"), 1, fila, ctx, claves(ctx.index, "H1"), "H1", ("EMA",))
    assert e == {"tendencia": "alcista", "volatilidad": "normal", "sesion": "londres",
                 "dificultad": "facil", "puntos_dificultad": 0, "indicadores": ["EMA"]}


def test_etiquetar_sin_contexto_anterior_devuelve_none():
    ctx = _ctx()
    fila = pd.Series({"rsi14": 50.0, "macd_hist": 0.5})
    assert etiquetar(pd.Timestamp("2024-03-05 10:30", tz="UTC"), 1, fila, ctx,
                     claves(ctx.index, "H1"), "H1", ()) is None


def test_preparar_contexto():
    h1 = agregar(m1_sintetico(desde="2019-01-01", hasta="2019-03-01"), "H1")
    ctx = preparar_contexto(h1)
    assert list(ctx.columns) == ["close", "ema50", "ema200", "atr_pct"]
    validos = ctx["atr_pct"].dropna()
    assert len(validos) > 0 and validos.between(0, 100).all()
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_contexto.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/contexto.py`:
```python
"""Etiquetas de contexto y dificultad, calculadas solo con información anterior a la entrada."""
import numpy as np
import pandas as pd

from fabrica import indicadores as ind
from fabrica.temporalidades import clave_de


def preparar_contexto(velas_ctx: pd.DataFrame) -> pd.DataFrame:
    """Indicadores de la temporalidad de contexto (H1 en intradía, D1 en swing)."""
    c = velas_ctx["close"]
    ctx = pd.DataFrame(index=velas_ctx.index)
    ctx["close"] = c
    ctx["ema50"] = ind.ema(c, 50)
    ctx["ema200"] = ind.ema(c, 200)
    a = ind.atr(velas_ctx["high"], velas_ctx["low"], c, 14)
    # percentil del ATR actual frente a las 99 velas anteriores
    ctx["atr_pct"] = a.rolling(100).apply(lambda w: (w[:-1] < w[-1]).mean() * 100, raw=True)
    return ctx


def tendencia(close: float, ema50: float, ema200: float) -> str:
    if ema50 > ema200 and close > ema50:
        return "alcista"
    if ema50 < ema200 and close < ema50:
        return "bajista"
    return "rango"


def volatilidad(pct: float) -> str:
    if pct < 25:
        return "baja"
    if pct > 75:
        return "alta"
    return "normal"


def sesion(momento: pd.Timestamp) -> str:
    hora = momento.tz_convert("Europe/London").hour
    if hora < 8:
        return "asia"
    if hora < 13:
        return "londres"
    if hora < 22:
        return "nueva_york"
    return "cierre"


def dificultad(direccion: int, tend: str, vol: str, rsi: float, macd_hist: float) -> tuple[str, int]:
    puntos = 0
    if tend == "rango" or (tend == "alcista" and direccion == -1) or (tend == "bajista" and direccion == 1):
        puntos += 1
    if vol != "normal":
        puntos += 1
    en_contra = (rsi > 70 or macd_hist < 0) if direccion == 1 else (rsi < 30 or macd_hist > 0)
    if en_contra:
        puntos += 1
    nivel = "facil" if puntos == 0 else "media" if puntos == 1 else "dificil"
    return nivel, puntos


def etiquetar(momento: pd.Timestamp, direccion: int, fila_entrada: pd.Series, ctx: pd.DataFrame,
              claves_ctx: np.ndarray, tf_ctx: str, indicadores: tuple[str, ...]) -> dict | None:
    """Etiquetas del setup usando la última vela de contexto cerrada antes del momento."""
    pos = int(np.searchsorted(claves_ctx, clave_de(momento, tf_ctx), side="left")) - 1
    if pos < 0:
        return None
    fila = ctx.iloc[pos]
    tend = tendencia(fila["close"], fila["ema50"], fila["ema200"])
    vol = volatilidad(fila["atr_pct"])
    nivel, puntos = dificultad(direccion, tend, vol, float(fila_entrada["rsi14"]), float(fila_entrada["macd_hist"]))
    return {"tendencia": tend, "volatilidad": vol, "sesion": sesion(momento), "dificultad": nivel,
            "puntos_dificultad": puntos, "indicadores": list(indicadores)}
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_contexto.py -v`
Expected: 10 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/contexto.py fabrica/tests/test_contexto.py
git commit -m "feat(fabrica): etiquetas de contexto, sesión y dificultad" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 9: Control de calidad de los datos

**Files:**
- Create: `fabrica/src/fabrica/calidad.py`
- Test: `fabrica/tests/test_calidad.py`

**Interfaces:**
- Consumes: nada del proyecto.
- Produces:
  - `minuto_semana(tiempos, zona) -> np.ndarray`.
  - `horario_habitual(tiempos, zona) -> np.ndarray[bool]`, de 10.080 posiciones.
  - `hay_hueco(tiempos, habitual, zona, max_minutos=5) -> bool`.
  - `hay_vela_anomala(ventana_m1, atr_entrada, multiplo=10.0) -> bool`.
  - `cruza_cierre(tiempos, minutos=120) -> bool`.
  - `motivo_descarte(m1, momento, fin, limite, habitual, zona, atr_entrada, es_intradia) -> str | None`, que devuelve `"hueco" | "vela_anomala" | "cruza_cierre" | None`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_calidad.py`:
```python
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.calidad import (cruza_cierre, hay_hueco, hay_vela_anomala, horario_habitual,
                             minuto_semana, motivo_descarte)

NY = "America/New_York"


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-01-01", hasta="2019-04-01")


@pytest.fixture(scope="module")
def habitual(m1):
    return horario_habitual(m1.index, NY)


def _minuto(texto):
    return minuto_semana(pd.DatetimeIndex([pd.Timestamp(texto, tz="UTC")]), NY)[0]


def test_horario_habitual(habitual):
    assert not habitual[_minuto("2019-03-02 17:00")]   # sábado
    assert habitual[_minuto("2019-03-05 17:00")]       # martes


def _rango(inicio, fin, quitar=()):
    t = pd.date_range(inicio, fin, freq="1min", tz="UTC")
    return t[~t.isin(pd.DatetimeIndex(list(quitar), tz="UTC"))]


def test_seis_minutos_sin_velas_es_hueco(habitual):
    quitar = pd.date_range("2019-03-05 14:10", periods=6, freq="1min")
    assert hay_hueco(_rango("2019-03-05 14:00", "2019-03-05 14:30", quitar), habitual, NY)


def test_cinco_minutos_sin_velas_no_es_hueco(habitual):
    quitar = pd.date_range("2019-03-05 14:10", periods=5, freq="1min")
    assert not hay_hueco(_rango("2019-03-05 14:00", "2019-03-05 14:30", quitar), habitual, NY)


def test_el_fin_de_semana_no_es_hueco_ni_con_cambio_de_hora(habitual):
    # viernes 16:50 NY (invierno) → domingo 17:00 NY (ya en horario de verano, 10 de marzo de 2019)
    tiempos = _rango("2019-03-08 21:50", "2019-03-08 21:59").append(_rango("2019-03-10 21:00", "2019-03-10 21:10"))
    assert not hay_hueco(tiempos, habitual, NY)


def test_un_festivo_si_es_hueco(habitual):
    # falta un miércoles entero, que en las demás semanas sí tiene datos
    tiempos = _rango("2019-03-05 23:00", "2019-03-05 23:59").append(_rango("2019-03-07 00:00", "2019-03-07 01:00"))
    assert hay_hueco(tiempos, habitual, NY)


def test_vela_anomala():
    t = pd.date_range("2019-03-05 14:00", periods=2, freq="1min", tz="UTC")
    normal = pd.DataFrame({"high": [10.0, 10.5], "low": [9.5, 10.0]}, index=t)
    rara = pd.DataFrame({"high": [10.0, 21.0], "low": [9.5, 10.0]}, index=t)
    assert not hay_vela_anomala(normal, atr_entrada=1.0)
    assert hay_vela_anomala(rara, atr_entrada=1.0)


def test_cruza_cierre():
    base = pd.Timestamp("2019-03-05 14:00", tz="UTC")
    assert cruza_cierre(pd.DatetimeIndex([base, base + pd.Timedelta(minutes=121)]))
    assert not cruza_cierre(pd.DatetimeIndex([base, base + pd.Timedelta(minutes=119)]))


def test_motivo_descarte(m1, habitual):
    momento = pd.Timestamp("2019-03-05 14:00", tz="UTC")
    fin = momento + pd.Timedelta(minutes=30)
    limite = momento + pd.Timedelta(hours=8)
    assert motivo_descarte(m1, momento, fin, limite, habitual, NY, 1.0, True) is None
    con_hueco = m1.drop(pd.date_range("2019-03-05 14:10", periods=6, freq="1min", tz="UTC"))
    assert motivo_descarte(con_hueco, momento, fin, limite, habitual, NY, 1.0, True) == "hueco"
    viernes = pd.Timestamp("2019-03-08 18:00", tz="UTC")   # 13:00 NY: el cierre llega antes de 8 h
    assert motivo_descarte(m1, viernes, viernes + pd.Timedelta(minutes=30), viernes + pd.Timedelta(hours=8),
                           habitual, NY, 1.0, True) == "cruza_cierre"
    assert motivo_descarte(m1, viernes, viernes + pd.Timedelta(minutes=30), viernes + pd.Timedelta(hours=8),
                           habitual, NY, 1.0, False) is None
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_calidad.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/calidad.py`:
```python
"""Descarta setups con datos defectuosos."""
import numpy as np
import pandas as pd

MINUTOS_SEMANA = 7 * 1440
NS_MINUTO = 60_000_000_000


def minuto_semana(tiempos: pd.DatetimeIndex, zona: str) -> np.ndarray:
    local = tiempos.tz_convert(zona)
    return (local.dayofweek * 1440 + local.hour * 60 + local.minute).to_numpy()


def horario_habitual(tiempos: pd.DatetimeIndex, zona: str) -> np.ndarray:
    """Para cada minuto de la semana (hora local de la zona), True si hay datos en al menos la mitad de las semanas."""
    semanas = tiempos.tz_convert(zona).tz_localize(None).to_period("W").nunique()
    cuenta = np.bincount(minuto_semana(tiempos, zona), minlength=MINUTOS_SEMANA)
    return cuenta >= semanas / 2


def hay_hueco(tiempos: pd.DatetimeIndex, habitual: np.ndarray, zona: str, max_minutos: int = 5) -> bool:
    """True si faltan más de max_minutos de velas en horario habitual de mercado."""
    if len(tiempos) < 2:
        return False
    minutos = minuto_semana(tiempos, zona)
    saltos = np.diff(tiempos.asi8) // NS_MINUTO
    for pos in np.flatnonzero(saltos > max_minutos):
        faltan = (minutos[pos] + np.arange(1, saltos[pos])) % MINUTOS_SEMANA
        if habitual[faltan].sum() > max_minutos:
            return True
    return False


def hay_vela_anomala(ventana_m1: pd.DataFrame, atr_entrada: float, multiplo: float = 10.0) -> bool:
    """True si alguna vela de 1 minuto mide más de «multiplo» veces el ATR de la temporalidad de entrada."""
    return bool(((ventana_m1["high"] - ventana_m1["low"]) > multiplo * atr_entrada).any())


def cruza_cierre(tiempos: pd.DatetimeIndex, minutos: int = 120) -> bool:
    """True si entre las velas dadas hay un cierre de mercado (más de 2 horas sin velas)."""
    return len(tiempos) > 1 and bool((np.diff(tiempos.asi8) > minutos * NS_MINUTO).any())


def motivo_descarte(m1: pd.DataFrame, momento: pd.Timestamp, fin: pd.Timestamp, limite: pd.Timestamp,
                    habitual: np.ndarray, zona: str, atr_entrada: float, es_intradia: bool) -> str | None:
    """Motivo por el que se descarta un setup, o None si está bien."""
    i_a = m1.index.searchsorted(momento - pd.Timedelta(minutes=60))
    i_b = m1.index.searchsorted(fin)
    ventana = m1.iloc[i_a:i_b]
    if hay_hueco(ventana.index, habitual, zona):
        return "hueco"
    if hay_vela_anomala(ventana, atr_entrada):
        return "vela_anomala"
    if es_intradia:
        i_m = m1.index.searchsorted(momento)
        i_l = m1.index.searchsorted(limite)
        if cruza_cierre(m1.index[i_m:i_l + 1]):   # +1: incluye la primera vela tras el límite
            return "cruza_cierre"
    return None
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_calidad.py -v`
Expected: 8 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/calidad.py fabrica/tests/test_calidad.py
git commit -m "feat(fabrica): control de calidad (huecos, velas anómalas, cierres)" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 10: Ventanas «antes» y «después» (con prueba antichivatos)

**Files:**
- Create: `fabrica/src/fabrica/ventanas.py`
- Test: `fabrica/tests/test_ventanas.py`

**Interfaces:**
- Consumes: `config.TEMPORALIDADES`, `config.VELAS_ANTES`, `config.MAX_VELAS_DESPUES`, `temporalidades.agregar`, `temporalidades.claves` y `temporalidades.clave_de`.
- Produces:
  - `Serie` (dataclass con `velas: pd.DataFrame`, `claves_velas: np.ndarray` y `claves_m1: np.ndarray`).
  - `preparar_series(m1) -> dict[str, Serie]`.
  - `antes(m1, series, momento, n=VELAS_ANTES) -> dict[str, pd.DataFrame]`.
  - `despues(m1, series, momento, hasta, max_velas=MAX_VELAS_DESPUES) -> dict[str, pd.DataFrame]`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_ventanas.py`:
```python
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.config import TEMPORALIDADES
from fabrica.temporalidades import agregar, clave_de
from fabrica.ventanas import antes, despues, preparar_series


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-01-01", hasta="2019-04-01")


@pytest.fixture(scope="module")
def series(m1):
    return preparar_series(m1)


MOMENTOS = [
    "2019-03-05 10:35",   # martes, a mitad de una vela H4 y D1
    "2019-03-06 22:05",   # justo después del cambio de día de trading (17:05 NY en invierno)
    "2019-03-11 00:00",   # lunes, tras el cambio de hora de EE. UU.
    "2019-03-15 21:55",   # viernes con el mercado ya cerrado
    "2019-03-18 13:37",   # minuto no alineado
]


@pytest.mark.parametrize("texto", MOMENTOS)
def test_antichivatos_antes_es_igual_que_reconstruir_con_datos_hasta_el_momento(m1, series, texto):
    momento = pd.Timestamp(texto, tz="UTC")
    visto = antes(m1, series, momento, n=500)
    truncado = m1[m1.index < momento]
    for tf in TEMPORALIDADES:
        esperado = agregar(truncado, tf).iloc[-500:]
        pd.testing.assert_frame_equal(visto[tf], esperado, check_freq=False)
        assert visto[tf].index.max() < momento
        assert len(visto[tf]) <= 500


def test_despues_empieza_en_la_vela_del_momento(m1, series):
    momento = pd.Timestamp("2019-03-06 21:05", tz="UTC")
    hasta = momento + pd.Timedelta(hours=3)
    d = despues(m1, series, momento, hasta)
    for tf in TEMPORALIDADES:
        assert clave_de(d[tf].index[0], tf) == clave_de(momento, tf)
        assert d[tf].index[-1] < hasta
    assert d["M1"].index[0] == momento
    assert len(d["M1"]) == 180


def test_despues_respeta_el_maximo_de_velas(m1, series):
    momento = pd.Timestamp("2019-03-06 21:05", tz="UTC")
    d = despues(m1, series, momento, momento + pd.Timedelta(days=5), max_velas=10)
    assert all(len(v) <= 10 for v in d.values())
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_ventanas.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/ventanas.py`:
```python
"""Velas que se ven antes del setup y velas que se revelan después."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fabrica.config import MAX_VELAS_DESPUES, TEMPORALIDADES, VELAS_ANTES
from fabrica.temporalidades import agregar, clave_de, claves


@dataclass
class Serie:
    """Una temporalidad ya agregada, con sus claves precalculadas para buscar rápido."""
    velas: pd.DataFrame
    claves_velas: np.ndarray
    claves_m1: np.ndarray


def preparar_series(m1: pd.DataFrame) -> dict[str, Serie]:
    series = {}
    for tf in TEMPORALIDADES:
        velas = agregar(m1, tf)
        series[tf] = Serie(velas, claves(velas.index, tf), claves(m1.index, tf))
    return series


def _una_vela(trozo: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame(
        {"open": [trozo["open"].iloc[0]], "high": [trozo["high"].max()], "low": [trozo["low"].min()],
         "close": [trozo["close"].iloc[-1]], "volume": [trozo["volume"].sum()]},
        index=trozo.index[:1],
    )


def antes(m1: pd.DataFrame, series: dict[str, Serie], momento: pd.Timestamp,
          n: int = VELAS_ANTES) -> dict[str, pd.DataFrame]:
    """Las últimas n velas de cada temporalidad tal como se veían en el momento del setup."""
    if n < 2:
        raise ValueError("n tiene que ser al menos 2")
    fin_m1 = m1.index.searchsorted(momento, side="left")
    resultado = {}
    for tf, s in series.items():
        k = clave_de(momento, tf)
        completas = s.velas.iloc[: int(np.searchsorted(s.claves_velas, k, side="left"))]
        inicio_parcial = int(np.searchsorted(s.claves_m1, k, side="left"))
        if inicio_parcial < fin_m1:   # la vela que se estaba formando, solo con lo ocurrido hasta el momento
            parcial = _una_vela(m1.iloc[inicio_parcial:fin_m1])
            resultado[tf] = pd.concat([completas.iloc[-(n - 1):], parcial])
        else:
            resultado[tf] = completas.iloc[-n:]
    return resultado


def despues(m1: pd.DataFrame, series: dict[str, Serie], momento: pd.Timestamp, hasta: pd.Timestamp,
            max_velas: int = MAX_VELAS_DESPUES) -> dict[str, pd.DataFrame]:
    """Velas desde la que contiene el momento (ya completa) hasta la última que empieza antes de «hasta»."""
    fin_m1 = m1.index.searchsorted(hasta, side="left")
    resultado = {}
    for tf, s in series.items():
        desde = int(np.searchsorted(s.claves_velas, clave_de(momento, tf), side="left"))
        ultima = int(np.searchsorted(s.claves_velas, s.claves_m1[fin_m1 - 1], side="right"))
        resultado[tf] = s.velas.iloc[desde:min(ultima, desde + max_velas)]
    return resultado
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_ventanas.py -v`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/ventanas.py fabrica/tests/test_ventanas.py
git commit -m "feat(fabrica): ventanas antes/después con prueba antichivatos" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 11: Modelo del setup y exportación

**Files:**
- Create: `fabrica/src/fabrica/modelo.py`, `fabrica/src/fabrica/exportar.py`
- Test: `fabrica/tests/test_exportar.py`

**Interfaces:**
- Consumes: `config.Activo`, `resultado.Resultado`.
- Produces:
  - `modelo.SetupFinal`: dataclass modificable con los campos `id, activo, estilo, estrategia, direccion, momento, entrada, dist_stop, dist_objetivo, ratio, compra: Resultado, venta: Resultado, etiquetas: dict, reserva: bool = False` y la propiedad `propio -> Resultado`.
  - `exportar.nuevo_id(rng: random.Random) -> str`.
  - `exportar.a_filas(velas, momento, entrada, activo) -> list[list]`, con filas `[t_seg_relativo, o, h, l, c, v]`.
  - `exportar.documento_antes(s, velas_antes, activo) -> dict`.
  - `exportar.documento_despues(s, velas_despues, activo) -> dict`.
  - `exportar.entrada_catalogo(s) -> dict`.
  - `exportar.escribir_json_gz(ruta, datos) -> int`, que devuelve los bytes escritos.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_exportar.py`:
```python
import gzip
import json
import random
import re

import pandas as pd

from fabrica.config import Activo
from fabrica.exportar import (ALFABETO, a_filas, documento_antes, documento_despues, entrada_catalogo,
                              escribir_json_gz, nuevo_id)
from fabrica.modelo import SetupFinal
from fabrica.resultado import Resultado

ACTIVO = Activo("prueba", "Prueba", "metales", "dukascopy", "prueba", "$", 1.0, 2, 0.3)
MOMENTO = pd.Timestamp("2019-03-05 10:05", tz="UTC")


def _velas():
    t = pd.DatetimeIndex(["2019-03-05 10:03", "2019-03-05 10:04"], tz="UTC", name="tiempo")
    return pd.DataFrame({"open": [99.0, 101.0], "high": [100.5, 102.5], "low": [98.75, 99.25],
                         "close": [101.0, 100.0], "volume": [0.123456, 1.0]}, index=t)


def _setup():
    fin = MOMENTO + pd.Timedelta(minutes=30)
    return SetupFinal("abc", "prueba", "intradia", "rebote_rsi", 1, MOMENTO, 100.0, 2.0, 2.4, 1.2,
                      Resultado(1.05, "objetivo", fin, 30), Resultado(-1.15, "stop", fin, 30),
                      {"tendencia": "alcista", "volatilidad": "normal", "sesion": "londres",
                       "dificultad": "facil", "puntos_dificultad": 0, "indicadores": ["RSI"]})


def test_nuevo_id_es_aleatorio_pero_reproducible():
    a = nuevo_id(random.Random(1))
    assert len(a) == 12 and set(a) <= set(ALFABETO)
    assert a == nuevo_id(random.Random(1))
    assert a != nuevo_id(random.Random(2))


def test_a_filas_relativas_al_momento_y_a_la_entrada():
    filas = a_filas(_velas(), MOMENTO, 100.0, ACTIVO)
    assert filas == [[-120, -1.0, 0.5, -1.25, 1.0, 0.1235], [-60, 1.0, 2.5, -0.75, 0.0, 1.0]]


def test_documento_antes_sin_resultados_ni_fechas():
    doc = documento_antes(_setup(), {"M1": _velas()}, ACTIVO)
    assert doc["direccion"] == "compra" and doc["stop"] == 2.0 and doc["objetivo"] == 2.4
    assert doc["dia_semana"] == 1 and doc["hora_utc"] == "10:05"
    assert not {"compra", "venta", "r", "toca", "momento", "entrada"} & set(doc)
    texto = json.dumps(doc)
    assert not re.search(r"\d{4}-\d{2}-\d{2}", texto)
    assert "100.0" not in texto   # el precio real de entrada no aparece


def test_documento_despues_trae_los_dos_resultados():
    doc = documento_despues(_setup(), {"M1": _velas()}, ACTIVO)
    assert doc["compra"] == {"r": 1.05, "toca": "objetivo", "minutos": 30}
    assert doc["venta"] == {"r": -1.15, "toca": "stop", "minutos": 30}


def test_entrada_catalogo():
    assert entrada_catalogo(_setup()) == {
        "id": "abc", "estrategia": "rebote_rsi", "direccion": "compra",
        "etiquetas": _setup().etiquetas,
    }


def test_escribir_json_gz_es_reproducible(tmp_path):
    a = escribir_json_gz(tmp_path / "a" / "x.json.gz", {"b": 1, "a": [1.5]})
    escribir_json_gz(tmp_path / "b" / "x.json.gz", {"b": 1, "a": [1.5]})
    assert a > 0
    assert (tmp_path / "a" / "x.json.gz").read_bytes() == (tmp_path / "b" / "x.json.gz").read_bytes()
    assert json.loads(gzip.decompress((tmp_path / "a" / "x.json.gz").read_bytes())) == {"b": 1, "a": [1.5]}
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_exportar.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar**

`fabrica/src/fabrica/modelo.py`:
```python
"""El setup tal como sale de la fábrica."""
from dataclasses import dataclass

import pandas as pd

from fabrica.resultado import Resultado


@dataclass
class SetupFinal:
    id: str
    activo: str
    estilo: str
    estrategia: str
    direccion: int          # +1 compra, −1 venta
    momento: pd.Timestamp   # cierre de la vela de señal (UTC)
    entrada: float          # precio real de entrada (solo para auditoría)
    dist_stop: float        # en precio
    dist_objetivo: float    # en precio
    ratio: float
    compra: Resultado
    venta: Resultado
    etiquetas: dict
    reserva: bool = False

    @property
    def propio(self) -> Resultado:
        """Resultado en la dirección que marcó la estrategia."""
        return self.compra if self.direccion == 1 else self.venta
```

`fabrica/src/fabrica/exportar.py`:
```python
"""Convierte los setups en los ficheros que usará la app."""
import gzip
import json
import random
from pathlib import Path

import pandas as pd

from fabrica.config import Activo
from fabrica.modelo import SetupFinal
from fabrica.resultado import Resultado

ALFABETO = "abcdefghijkmnpqrstuvwxyz23456789"   # sin 0, 1, l ni o para evitar confusiones


def nuevo_id(rng: random.Random) -> str:
    return "".join(rng.choice(ALFABETO) for _ in range(12))


def a_filas(velas: pd.DataFrame, momento: pd.Timestamp, entrada: float, activo: Activo) -> list[list]:
    """[segundos respecto al momento, open, high, low, close, volumen] con precios como distancia a la entrada."""
    segundos = (velas.index.asi8 - momento.value) // 1_000_000_000
    precios = ((velas[["open", "high", "low", "close"]].to_numpy() - entrada) / activo.tamano_unidad).round(activo.decimales)
    volumen = velas["volume"].to_numpy().round(4)
    return [[int(t), *(float(x) for x in p), float(v)] for t, p, v in zip(segundos, precios, volumen)]


def _direccion(s: SetupFinal) -> str:
    return "compra" if s.direccion == 1 else "venta"


def documento_antes(s: SetupFinal, velas_antes: dict[str, pd.DataFrame], activo: Activo) -> dict:
    return {
        "v": 1, "id": s.id, "activo": activo.id, "nombre": activo.nombre, "familia": activo.familia,
        "estilo": s.estilo, "estrategia": s.estrategia, "direccion": _direccion(s),
        "unidad": activo.unidad, "decimales": activo.decimales,
        "stop": round(s.dist_stop / activo.tamano_unidad, activo.decimales),
        "objetivo": round(s.dist_objetivo / activo.tamano_unidad, activo.decimales),
        "ratio": s.ratio,
        "dia_semana": int(s.momento.dayofweek), "hora_utc": s.momento.strftime("%H:%M"),
        "etiquetas": s.etiquetas,
        "velas": {tf: a_filas(v, s.momento, s.entrada, activo) for tf, v in velas_antes.items()},
    }


def _resultado(r: Resultado) -> dict:
    return {"r": r.r, "toca": r.toca, "minutos": r.minutos}


def documento_despues(s: SetupFinal, velas_despues: dict[str, pd.DataFrame], activo: Activo) -> dict:
    return {
        "v": 1, "id": s.id,
        "velas": {tf: a_filas(v, s.momento, s.entrada, activo) for tf, v in velas_despues.items()},
        "compra": _resultado(s.compra), "venta": _resultado(s.venta),
    }


def entrada_catalogo(s: SetupFinal) -> dict:
    return {"id": s.id, "estrategia": s.estrategia, "direccion": _direccion(s), "etiquetas": s.etiquetas}


def escribir_json_gz(ruta: Path, datos) -> int:
    """Escribe JSON comprimido (idéntico byte a byte con los mismos datos). Devuelve el tamaño."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
    contenido = gzip.compress(texto.encode("utf-8"), mtime=0)
    ruta.write_bytes(contenido)
    return len(contenido)
```

- [ ] **Step 4: Comprobar que pasan**

Run: `uv run --directory fabrica pytest tests/test_exportar.py -v`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/modelo.py fabrica/src/fabrica/exportar.py fabrica/tests/test_exportar.py
git commit -m "feat(fabrica): modelo del setup y ficheros para la app" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 12: Proceso completo, órdenes e informe

**Files:**
- Create: `fabrica/src/fabrica/generar.py`, `fabrica/src/fabrica/cli.py`
- Test: `fabrica/tests/test_generar.py`

**Interfaces:**
- Consumes: todo lo anterior. En concreto:
  - `ESTILOS`, `MINUTOS_TF`, `MARGEN_VELAS_DESPUES` y `FRACCION_RESERVA`.
  - `con_indicadores`, `senales`, `ESTRATEGIAS` y `MULTIPLO_ATR_STOP`.
  - `simular` y `limite_swing`.
  - `preparar_contexto` y `etiquetar`.
  - `horario_habitual` y `motivo_descarte`.
  - `preparar_series`, `antes` y `despues`.
  - `SetupFinal` y las funciones de `exportar`.
  - `cargar_m1`, `descargar` y `CARPETA_DATOS`.
- Produces:
  - `generar.CARPETA_SALIDA: Path`.
  - `generar.generar_activo(activo, m1, desde, hasta, max_por_grupo, rng, info) -> tuple[list[SetupFinal], dict[str, Serie]]`.
  - `generar.generar(activos, desde, hasta, max_por_grupo, semilla, carpeta_datos, salida) -> dict`, que devuelve el informe.
  - `cli.main(argv=None)`, con las órdenes `descargar` y `generar`.
- Ficheros de salida: `publico/catalogo/{activo}-{estilo}.json.gz`, `publico/antes/{id}.json.gz`, `privado/despues/{id}.json.gz`, `privado/reserva/antes/{id}.json.gz`, `privado/reserva.json`, `auditoria/setups.csv`, `informe.json` y la marca `.salida-fabrica`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`fabrica/tests/test_generar.py`:
```python
import gzip
import json
import random
import re
from collections import defaultdict

import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica import config
from fabrica.calidad import cruza_cierre
from fabrica.cli import main
from fabrica.config import Activo
from fabrica.generar import generar_activo

PRUEBA = Activo("prueba", "Prueba", "divisas", "dukascopy", "prueba", "pips", 0.0001, 1, 1.0)
DESDE = pd.Timestamp("2020-01-01", tz="UTC")
HASTA = pd.Timestamp("2020-02-20", tz="UTC")
CLAVES_ETIQUETAS = {"tendencia", "volatilidad", "sesion", "dificultad", "puntos_dificultad", "indicadores"}


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-02-01", hasta="2020-03-01")


@pytest.fixture(scope="module")
def resultado(m1):
    info = {"estilos": {}}
    setups, _ = generar_activo(PRUEBA, m1, DESDE, HASTA, 15, random.Random(1), info)
    return setups, info


def test_genera_setups_validos(resultado):
    setups, info = resultado
    assert setups
    assert len({s.id for s in setups}) == len(setups)
    for s in setups:
        assert DESDE <= s.momento < HASTA
        assert set(s.etiquetas) == CLAVES_ETIQUETAS
        assert s.dist_objetivo / s.dist_stop == pytest.approx(s.ratio)
    assert set(info["estilos"]) == {"intradia", "swing"}


def test_no_se_solapan_y_reservan_el_10_por_ciento(resultado):
    setups, _ = resultado
    grupos = defaultdict(list)
    for s in setups:
        grupos[(s.estilo, s.estrategia)].append(s)
    for lista in grupos.values():
        lista.sort(key=lambda s: s.momento)
        for a, b in zip(lista, lista[1:]):
            assert b.momento >= a.propio.fin
        assert len(lista) <= 15
        assert sum(s.reserva for s in lista) == round(len(lista) * 0.10)


def test_intradia_nunca_cruza_un_cierre_de_mercado(resultado, m1):
    setups, _ = resultado
    for s in setups:
        if s.estilo == "intradia":
            i = m1.index.searchsorted(s.momento)
            j = m1.index.searchsorted(s.momento + pd.Timedelta(hours=8))
            assert not cruza_cierre(m1.index[i:j + 1])


def test_todos_tienen_datos_despues(resultado, m1):
    setups, _ = resultado
    assert all(s.propio.fin <= m1.index[-1] + pd.Timedelta(minutes=1) for s in setups)


def _leer(ruta):
    return json.loads(gzip.decompress(ruta.read_bytes()))


@pytest.fixture(scope="module")
def carpeta_datos(m1, tmp_path_factory):
    carpeta = tmp_path_factory.mktemp("datos")
    (carpeta / "prueba").mkdir()
    for mes, trozo in m1.groupby(m1.index.strftime("%Y-%m")):
        trozo.to_parquet(carpeta / "prueba" / f"{mes}.parquet")
    return carpeta


def _generar(salida, carpeta_datos):
    main(["generar", "--activos", "prueba", "--desde", "2020-01-01", "--hasta", "2020-02-20",
          "--max-por-grupo", "10", "--datos", str(carpeta_datos), "--salida", str(salida)])


def test_orden_generar_escribe_todos_los_ficheros(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    reserva = set(json.loads((salida / "privado" / "reserva.json").read_text())["ids"])
    publicos = set()
    for estilo in ("intradia", "swing"):
        catalogo = _leer(salida / "publico" / "catalogo" / f"prueba-{estilo}.json.gz")
        publicos |= {e["id"] for e in catalogo["setups"]}
    assert publicos and not (publicos & reserva)
    for id_ in publicos:
        doc = _leer(salida / "publico" / "antes" / f"{id_}.json.gz")
        assert not {"compra", "venta", "r", "toca"} & set(doc)
        assert not re.search(r"\d{4}-\d{2}-\d{2}", json.dumps(doc))
        assert (salida / "privado" / "despues" / f"{id_}.json.gz").exists()
        assert len(doc["velas"]["M1"]) <= 500
    for id_ in reserva:
        assert (salida / "privado" / "reserva" / "antes" / f"{id_}.json.gz").exists()
        assert not (salida / "publico" / "antes" / f"{id_}.json.gz").exists()
    informe = json.loads((salida / "informe.json").read_text(encoding="utf-8"))
    assert informe["total_setups"] == len(publicos) + len(reserva)
    assert (salida / "auditoria" / "setups.csv").exists()


def test_misma_semilla_mismo_resultado(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    _generar(tmp_path / "a", carpeta_datos)
    _generar(tmp_path / "b", carpeta_datos)
    ruta = "publico/catalogo/prueba-intradia.json.gz"
    assert (tmp_path / "a" / ruta).read_bytes() == (tmp_path / "b" / ruta).read_bytes()


def test_no_borra_una_carpeta_que_no_es_de_la_fabrica(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    ajena = tmp_path / "mis_documentos"
    ajena.mkdir()
    (ajena / "importante.txt").write_text("no borrar")
    with pytest.raises(SystemExit):
        _generar(ajena, carpeta_datos)
    assert (ajena / "importante.txt").exists()


def test_descargar_rechaza_un_mes_sin_terminar():
    with pytest.raises(SystemExit):
        main(["descargar", "--activos", "btcusd", "--hasta", "2999-01"])
```

- [ ] **Step 2: Comprobar que fallan**

Run: `uv run --directory fabrica pytest tests/test_generar.py -v`
Expected: FAIL con `ImportError`.

- [ ] **Step 3: Implementar el proceso**

`fabrica/src/fabrica/generar.py`:
```python
"""Proceso completo: de las velas M1 a los ficheros de setups y el informe."""
import csv
import json
import random
import shutil
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

from fabrica.calidad import horario_habitual, motivo_descarte
from fabrica.config import (ACTIVOS, ESTILOS, FRACCION_RESERVA, MARGEN_VELAS_DESPUES, MINUTOS_TF, Activo)
from fabrica.contexto import etiquetar, preparar_contexto
from fabrica.datos import cargar_m1
from fabrica.estrategias import ESTRATEGIAS, MULTIPLO_ATR_STOP, con_indicadores, senales
from fabrica.exportar import (documento_antes, documento_despues, entrada_catalogo, escribir_json_gz, nuevo_id)
from fabrica.modelo import SetupFinal
from fabrica.resultado import limite_swing, simular
from fabrica.ventanas import Serie, antes, despues, preparar_series

CARPETA_SALIDA = Path(__file__).resolve().parents[2] / "salida"
MARCA = ".salida-fabrica"


def generar_activo(activo: Activo, m1: pd.DataFrame, desde: pd.Timestamp, hasta: pd.Timestamp,
                   max_por_grupo: int, rng: random.Random, info: dict) -> tuple[list[SetupFinal], dict[str, Serie]]:
    series = preparar_series(m1)
    habitual = horario_habitual(m1.index, activo.zona_horario)
    ultimo_m1 = m1.index[-1]
    d1 = series["D1"]
    elegidos: list[SetupFinal] = []
    for estilo in ESTILOS.values():
        minutos_tf = MINUTOS_TF[estilo.tf_entrada]
        v = con_indicadores(series[estilo.tf_entrada].velas)
        ctx = preparar_contexto(series[estilo.tf_contexto].velas)
        claves_ctx = series[estilo.tf_contexto].claves_velas
        info_estilo = info["estilos"].setdefault(estilo.id, {})
        for est in ESTRATEGIAS.values():
            cuenta: Counter = Counter()
            candidatos: list[SetupFinal] = []
            ultima_fin = None
            sen = senales(v, est.id).to_numpy()
            for pos in np.flatnonzero(sen):
                momento = v.index[pos].floor(f"{minutos_tf}min") + pd.Timedelta(minutes=minutos_tf)
                if momento < desde or momento >= hasta:
                    continue
                cuenta["senales"] += 1
                if ultima_fin is not None and momento < ultima_fin:
                    cuenta["solapada"] += 1
                    continue
                if estilo.duracion_max is not None:
                    limite = momento + estilo.duracion_max
                else:
                    limite = limite_swing(d1.velas.index, d1.claves_velas, momento, estilo.dias_trading_max)
                if (limite is None or limite > ultimo_m1
                        or m1.index.searchsorted(momento) >= m1.index.searchsorted(limite)):
                    cuenta["sin_datos_despues"] += 1
                    continue
                fila = v.iloc[pos]
                direccion = int(sen[pos])
                entrada = float(fila["close"])
                dist_stop = MULTIPLO_ATR_STOP * float(fila["atr14"])
                dist_obj = dist_stop * est.ratio
                spread = activo.spread_en_precio(entrada)
                compra = simular(m1, momento, limite, entrada, 1, dist_stop, dist_obj, spread)
                venta = simular(m1, momento, limite, entrada, -1, dist_stop, dist_obj, spread)
                propio = compra if direccion == 1 else venta
                ultima_fin = propio.fin
                motivo = motivo_descarte(m1, momento, propio.fin, limite, habitual, activo.zona_horario,
                                         float(fila["atr14"]), estilo.id == "intradia")
                if motivo:
                    cuenta[motivo] += 1
                    continue
                etiquetas = etiquetar(momento, direccion, fila, ctx, claves_ctx, estilo.tf_contexto, est.indicadores)
                if etiquetas is None:
                    cuenta["sin_contexto"] += 1
                    continue
                candidatos.append(SetupFinal("", activo.id, estilo.id, est.id, direccion, momento, entrada,
                                             dist_stop, dist_obj, est.ratio, compra, venta, etiquetas))
            cuenta["validos"] = len(candidatos)
            if len(candidatos) > max_por_grupo:
                candidatos = [candidatos[i] for i in sorted(rng.sample(range(len(candidatos)), max_por_grupo))]
            n_reserva = round(len(candidatos) * FRACCION_RESERVA)
            for i in rng.sample(range(len(candidatos)), n_reserva):
                candidatos[i].reserva = True
            for s in candidatos:
                s.id = nuevo_id(rng)
            cuenta["elegidos"] = len(candidatos)
            cuenta["reserva"] = n_reserva
            info_estilo[est.id] = dict(cuenta)
            elegidos.extend(candidatos)
    return elegidos, series


def _preparar_salida(salida: Path) -> None:
    """Vacía la carpeta de salida, pero solo si la creó la fábrica."""
    if salida.exists() and any(salida.iterdir()) and not (salida / MARCA).exists():
        raise SystemExit(f"La carpeta {salida} no es de la fábrica; elige otra con --salida")
    if salida.exists():
        shutil.rmtree(salida)
    salida.mkdir(parents=True)
    (salida / MARCA).write_text("Carpeta generada por la fábrica de setups.\n")


def generar(activos: list[str], desde: pd.Timestamp, hasta: pd.Timestamp, max_por_grupo: int,
            semilla: int, carpeta_datos: Path, salida: Path) -> dict:
    _preparar_salida(salida)
    rng = random.Random(semilla)
    informe: dict = {"desde": str(desde.date()), "hasta": str(hasta.date()), "semilla": semilla,
                     "activos": {}, "avisos": []}
    catalogos: dict[tuple[str, str], list] = {}
    reserva: list[str] = []
    auditoria: list[list] = []
    dificultades: Counter = Counter()
    bytes_totales = 0
    for activo_id in activos:
        activo = ACTIVOS[activo_id]
        m1 = cargar_m1(activo_id, carpeta_datos)
        info = {"velas_m1": len(m1), "estilos": {}}
        setups, series = generar_activo(activo, m1, desde, hasta, max_por_grupo, rng, info)
        for s in setups:
            margen = pd.Timedelta(minutes=MARGEN_VELAS_DESPUES * MINUTOS_TF[ESTILOS[s.estilo].tf_entrada])
            hasta_despues = max(s.compra.fin, s.venta.fin) + margen
            doc_antes = documento_antes(s, antes(m1, series, s.momento), activo)
            doc_despues = documento_despues(s, despues(m1, series, s.momento, hasta_despues), activo)
            carpeta_antes = salida / "privado" / "reserva" / "antes" if s.reserva else salida / "publico" / "antes"
            bytes_totales += escribir_json_gz(carpeta_antes / f"{s.id}.json.gz", doc_antes)
            bytes_totales += escribir_json_gz(salida / "privado" / "despues" / f"{s.id}.json.gz", doc_despues)
            if s.reserva:
                reserva.append(s.id)
            else:
                catalogos.setdefault((activo_id, s.estilo), []).append(entrada_catalogo(s))
            auditoria.append([s.id, activo_id, s.estilo, s.estrategia, s.direccion,
                              s.momento.isoformat(), s.entrada, s.reserva])
            dificultades[s.etiquetas["dificultad"]] += 1
        informe["activos"][activo_id] = info
    # El catálogo se escribe al final: nunca queda publicado un catálogo a medias.
    for (activo_id, estilo), entradas in catalogos.items():
        escribir_json_gz(salida / "publico" / "catalogo" / f"{activo_id}-{estilo}.json.gz",
                         {"v": 1, "activo": activo_id, "estilo": estilo, "setups": entradas})
    (salida / "privado" / "reserva.json").write_text(json.dumps({"v": 1, "ids": reserva}))
    (salida / "auditoria").mkdir(parents=True, exist_ok=True)
    with open(salida / "auditoria" / "setups.csv", "w", newline="", encoding="utf-8") as f:
        escritor = csv.writer(f)
        escritor.writerow(["id", "activo", "estilo", "estrategia", "direccion", "momento_utc",
                           "precio_entrada", "reserva"])
        escritor.writerows(auditoria)
    total = sum(dificultades.values())
    informe["total_setups"] = total
    informe["dificultad"] = {k: dificultades.get(k, 0) for k in ("facil", "media", "dificil")}
    for nivel, n in informe["dificultad"].items():
        if total and n / total < 0.15:
            informe["avisos"].append(f"Dificultad «{nivel}» solo tiene el {n / total:.0%} de los setups (mínimo 15 %)")
    if total:
        kb_medio = bytes_totales / total / 1024
        estimado_gb = kb_medio * 100_000 / 1024 / 1024
        informe["tamano"] = {"kb_medio_por_setup": round(kb_medio, 1), "total_mb": round(bytes_totales / 2**20, 1),
                             "estimado_100k_setups_gb": round(estimado_gb, 2)}
        if estimado_gb > 8:
            informe["avisos"].append("100.000 setups superarían 8 GB: reduce --max-por-grupo")
    (salida / "informe.json").write_text(json.dumps(informe, ensure_ascii=False, indent=2), encoding="utf-8")
    return informe
```

`fabrica/src/fabrica/cli.py`:
```python
"""Órdenes de la fábrica: «descargar» y «generar»."""
import argparse
from pathlib import Path

import pandas as pd

from fabrica.config import ACTIVOS, INICIO_DATOS, INICIO_SETUPS
from fabrica.datos import CARPETA_DATOS, descargar
from fabrica.generar import CARPETA_SALIDA, generar


def _activos(texto: str, parser: argparse.ArgumentParser) -> list[str]:
    activos = [a.strip() for a in texto.split(",") if a.strip()]
    desconocidos = [a for a in activos if a not in ACTIVOS]
    if desconocidos:
        parser.error(f"Activos desconocidos: {', '.join(desconocidos)}")
    return activos


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="fabrica", description="Fábrica de setups")
    ordenes = parser.add_subparsers(dest="orden", required=True)

    d = ordenes.add_parser("descargar", help="Descarga velas de 1 minuto por meses")
    d.add_argument("--activos", required=True, help="p. ej. xauusd,eurusd,btcusd")
    d.add_argument("--desde", default=INICIO_DATOS, help="mes inicial, AAAA-MM")
    d.add_argument("--hasta", required=True, help="último mes ya terminado, AAAA-MM")
    d.add_argument("--datos", default=str(CARPETA_DATOS))

    g = ordenes.add_parser("generar", help="Genera los setups y el informe")
    g.add_argument("--activos", required=True)
    g.add_argument("--desde", default=str(INICIO_SETUPS.date()), help="AAAA-MM-DD")
    g.add_argument("--hasta", required=True, help="AAAA-MM-DD (no incluido)")
    g.add_argument("--max-por-grupo", type=int, default=1000)
    g.add_argument("--semilla", type=int, default=20260921)
    g.add_argument("--datos", default=str(CARPETA_DATOS))
    g.add_argument("--salida", default=str(CARPETA_SALIDA))

    args = parser.parse_args(argv)
    activos = _activos(args.activos, parser)
    if args.orden == "descargar":
        mes_actual = pd.Period(pd.Timestamp.now(tz="UTC").strftime("%Y-%m"), "M")
        if pd.Period(args.hasta, "M") >= mes_actual:
            parser.error("--hasta tiene que ser un mes ya terminado")
        for activo in activos:
            nuevos = descargar(activo, args.desde, args.hasta, Path(args.datos))
            print(f"{activo}: {len(nuevos)} meses nuevos")
    else:
        informe = generar(activos, pd.Timestamp(args.desde, tz="UTC"), pd.Timestamp(args.hasta, tz="UTC"),
                          args.max_por_grupo, args.semilla, Path(args.datos), Path(args.salida))
        print(f"Setups generados: {informe['total_setups']}")
        print(f"Dificultad: {informe['dificultad']}")
        for aviso in informe["avisos"]:
            print(f"AVISO: {aviso}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 4: Comprobar que pasan, y toda la batería**

Run: `uv run --directory fabrica pytest tests/test_generar.py -v`
Expected: 8 passed. Puede tardar un minuto, porque genera setups con más de un año de datos sintéticos.

Run: `uv run --directory fabrica pytest`
Expected: todas las pruebas de las tareas 1–12 pasan (107 passed).

- [ ] **Step 5: Commit**

```bash
git add fabrica/src/fabrica/generar.py fabrica/src/fabrica/cli.py fabrica/tests/test_generar.py
git commit -m "feat(fabrica): proceso completo, órdenes descargar/generar e informe" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 13: Ejecución real con oro, EUR/USD y Bitcoin

**Files:**
- Modify: `fabrica/README.md` (resultados de la primera ejecución)
- Se generan `fabrica/datos/` y `fabrica/salida/`, que están en `.gitignore` y no se suben.

**Interfaces:**
- Consumes: `fabrica descargar` y `fabrica generar` (tarea 12).
- Produces: el primer catálogo real y un informe para revisarlo con el usuario.

- [ ] **Step 1: Descargar el histórico (necesita internet; tarda entre 30 y 60 minutos)**

Run, en segundo plano: `uv run --directory fabrica fabrica descargar --activos xauusd,eurusd,btcusd --desde 2018-01 --hasta 2026-08`
Expected: una línea por activo, como `xauusd: 104 meses nuevos`. Si se corta, se relanza el mismo comando y continúa por el mes siguiente.

- [ ] **Step 2: Comprobar lo descargado**

Run: `uv run --directory fabrica python -c "from fabrica.datos import cargar_m1; [print(a, len(d), d.index[0], d.index[-1]) for a in ('xauusd','eurusd','btcusd') for d in [cargar_m1(a)]]"`
Expected, por activo: ~3,0–3,4 millones de velas en oro y EUR/USD, y ~4,5 millones en Bitcoin (opera 24/7). La primera vela es de enero de 2018 y la última de agosto de 2026.

- [ ] **Step 3: Generar los setups**

Run: `uv run --directory fabrica fabrica generar --activos xauusd,eurusd,btcusd --hasta 2026-09-01`
Expected: `Setups generados: N`, con N entre 20.000 y 36.000 (3 activos × 2 estilos × 6 estrategias × máximo 1.000), la distribución de dificultad y los avisos si los hay.

- [ ] **Step 4: Revisar el informe**

Leer `fabrica/salida/informe.json` y comprobar:
- **Cada estrategia y estilo** tiene `elegidos > 0`. Si alguno tiene 0, mirar sus `senales` y sus descartes para ver el motivo, antes de seguir.
- **Descartes:** `hueco`, `vela_anomala` y `cruza_cierre` no pueden superar el 30 % de las `senales` de ningún grupo. Si lo superan, revisar los datos de ese activo.
- **`tamano.estimado_100k_setups_gb`** tiene que ser menor que 8.
- **Avisos de dificultad:** si alguna categoría tiene menos del 15 %, se anota para decidir el ajuste con el usuario (spec 4.5). Los umbrales no se cambian sin su visto bueno.

- [ ] **Step 5: Comprobación manual con el usuario (5 setups contra TradingView)**

Run: `uv run --directory fabrica python -c "import pandas as pd; a = pd.read_csv('salida/auditoria/setups.csv').sample(5, random_state=3); a['hora_madrid'] = pd.to_datetime(a.momento_utc).dt.tz_convert('Europe/Madrid'); print(a[['activo','estilo','estrategia','hora_madrid','precio_entrada']].to_string())"`

Expected: 5 filas. Para cada una, el usuario abre TradingView con el mismo activo (XAUUSD, EURUSD o BTCUSDT) en M5 si es intradía o en H1 si es swing, y busca la vela que **termina** a la `hora_madrid` indicada. Su cierre tiene que parecerse al `precio_entrada`, con diferencias normales entre proveedores: ±0,5 $ en oro, ±1 pip en EUR/USD y ±30 $ en Bitcoin. Si alguna no cuadra, se investiga antes de dar el hito por terminado.

- [ ] **Step 6: Anotar los resultados y hacer commit**

Añadir al final de `fabrica/README.md`:
```markdown
## Primera ejecución

Anota aquí, con los valores reales de `salida/informe.json` de tu ejecución: la fecha, el total de setups, la distribución de dificultad (fácil/media/difícil), el tamaño medio por setup en KB y la estimación para 100.000 setups en GB, los avisos y el resultado de la comprobación manual con TradingView.
```
Rellenar ese párrafo con los valores reales antes del commit. En el README no pueden quedar marcadores sin completar.

```bash
git add fabrica/README.md
git commit -m "docs(fabrica): resultados de la primera ejecución real" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Qué queda para los siguientes hitos (no es parte de este plan)

- **Hito 2:** núcleo, base de datos y API. También la subida de `salida/publico` y `salida/privado` a Cloudflare R2, que necesita que el usuario cree su cuenta.
- **Hito 8:** los 23 activos restantes. Hay que comprobar sus nombres en dukascopy-node y ajustar `zona_horario` para los índices europeos y asiáticos.
