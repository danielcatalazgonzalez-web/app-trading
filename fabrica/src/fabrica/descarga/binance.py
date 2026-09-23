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
