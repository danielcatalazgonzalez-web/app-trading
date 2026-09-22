"""Descarga de velas de 1 minuto (precio bid) de la API de OANDA, con una cuenta demo gratuita."""
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import pandas as pd

from fabrica.config import COLUMNAS_VELA

URL_BASE = "https://api-fxpractice.oanda.com/v3/instruments"
RUTA_TOKEN = Path(__file__).resolve().parents[3] / "datos" / "oanda-token.txt"
POR_PETICION = 5000   # máximo de velas que OANDA da por petición
MAX_INTENTOS = 5


def token() -> str:
    if not RUTA_TOKEN.exists():
        raise RuntimeError(f"Falta la clave de OANDA: guárdala en {RUTA_TOKEN} (fichero oanda-token.txt)")
    return RUTA_TOKEN.read_text(encoding="utf-8").strip()


def url_velas(simbolo: str, desde: pd.Timestamp, primera: bool) -> str:
    parametros = {"price": "B", "granularity": "M1", "count": POR_PETICION,
                  "from": desde.strftime("%Y-%m-%dT%H:%M:%SZ")}
    if not primera:
        parametros["includeFirst"] = "false"   # la vela de «from» ya vino en la página anterior
    return f"{URL_BASE}/{simbolo}/candles?{urllib.parse.urlencode(parametros)}"


def leer_velas(datos: dict) -> pd.DataFrame:
    """Velas M1 completas con índice UTC."""
    filas = [(v["time"], *(float(v["bid"][k]) for k in "ohlc"), float(v["volume"]))
             for v in datos.get("candles", []) if v.get("complete")]
    df = pd.DataFrame(filas, columns=["tiempo", *COLUMNAS_VELA])
    df.index = pd.DatetimeIndex(pd.to_datetime(df.pop("tiempo"), utc=True), name="tiempo")
    return df.astype("float64")


def descargar_mes(simbolo: str, mes: str) -> pd.DataFrame:
    inicio = pd.Timestamp(f"{mes}-01", tz="UTC")
    fin = inicio + pd.offsets.MonthBegin(1)
    trozos, desde, primera = [], inicio, True
    while desde < fin:
        pagina = leer_velas(_pedir(url_velas(simbolo, desde, primera)))
        if pagina.empty:
            break
        trozos.append(pagina)
        desde, primera = pagina.index[-1], False
        if len(pagina) < POR_PETICION:
            break
    if not trozos:
        return leer_velas({})
    df = pd.concat(trozos)
    return df[(df.index >= inicio) & (df.index < fin)]


def _pedir(url: str) -> dict:
    peticion = urllib.request.Request(url, headers={"Authorization": f"Bearer {token()}",
                                                    "Accept-Datetime-Format": "RFC3339"})
    for intento in range(1, MAX_INTENTOS + 1):
        try:
            with urllib.request.urlopen(peticion, timeout=60) as respuesta:
                return json.loads(respuesta.read())
        except urllib.error.HTTPError as error:
            if error.code == 429 and intento < MAX_INTENTOS:
                time.sleep(2 ** intento)
                continue
            detalle = error.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"OANDA respondió {error.code}: {detalle[:300]}") from error
    raise RuntimeError("OANDA sigue limitando las peticiones")
