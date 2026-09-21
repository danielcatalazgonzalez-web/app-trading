"""Descarga de velas de 1 minuto de Dukascopy mediante la herramienta dukascopy-node."""
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

import pandas as pd

from fabrica.config import COLUMNAS_VELA

RAIZ_FABRICA = Path(__file__).resolve().parents[3]
CLI = RAIZ_FABRICA / "node_modules" / "dukascopy-node" / "dist" / "cli" / "index.js"
CACHE = RAIZ_FABRICA / "datos" / "cache-dukascopy"   # días ya bajados: un reintento no los repite
MAX_INTENTOS = 6
ESPERA_INICIAL = 60   # segundos tras un 429 (Dukascopy limita); se duplica en cada intento


def comando(simbolo: str, desde: str, hasta: str, carpeta: Path, nombre: str) -> list[str]:
    node = shutil.which("node")
    if node is None:
        raise RuntimeError("No se encuentra Node.js. Instálalo desde https://nodejs.org")
    return [node, str(CLI), "-i", simbolo, "-from", desde, "-to", hasta,
            "-t", "m1", "-p", "bid", "-f", "csv", "-v", "-dir", str(carpeta), "-fn", nombre,
            "-bs", "2", "-bp", "2000", "-r", "5", "-rp", "5000", "-ch", "-chpath", str(CACHE)]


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
    for intento in range(1, MAX_INTENTOS + 1):
        with tempfile.TemporaryDirectory() as tmp:
            cmd = comando(simbolo, inicio.strftime("%Y-%m-%d"), fin.strftime("%Y-%m-%d"), Path(tmp), "velas")
            try:
                subprocess.run(cmd, check=True, capture_output=True, text=True, encoding="utf-8", errors="replace")
            except subprocess.CalledProcessError as error:
                salida = f"{error.stdout or ''}{error.stderr or ''}".strip()
                if "429" in salida and intento < MAX_INTENTOS:
                    time.sleep(ESPERA_INICIAL * 2 ** (intento - 1))
                    continue
                raise RuntimeError(f"dukascopy-node falló con {simbolo} {mes}: {salida[-300:]}") from error
            ruta = Path(tmp) / "velas.csv"
            if not ruta.exists():
                return velas_vacias()
            df = leer_csv_dukascopy(ruta)
        return df[(df.index >= inicio) & (df.index < fin)]
