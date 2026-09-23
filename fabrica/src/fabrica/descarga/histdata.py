"""Descarga de velas de 1 minuto (precio bid) de HistData.com: gratis y sin cuenta.

Las horas no vienen en UTC. Hasta 2018 son las de Nueva York; desde 2019 son UTC-5 en invierno y UTC-4
con el horario de verano europeo (las de Londres menos 5 horas). Comprobado contra Dukascopy y con la pausa
diaria del oro (17:00-18:00 en Nueva York) en las semanas en que EE. UU. y Europa no coinciden.
Los años cerrados van en un fichero por año; el año en curso, en uno por mes.
"""
import io
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

import pandas as pd

from fabrica.config import COLUMNAS_VELA

PAGINA = "https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes"
DESCARGA = "https://www.histdata.com/get.php"
CACHE = Path(__file__).resolve().parents[3] / "datos" / "cache-histdata"   # zips ya bajados
ZONA = "America/New_York"
CAMBIO_DE_RELOJ = pd.Timestamp("2019-01-01")   # desde aquí, horario de verano europeo
PAUSA = 3   # segundos entre peticiones, para no molestar
MAX_INTENTOS = 5
AGENTE = "Mozilla/5.0 (fabrica de setups)"


def leer_zip(contenido: bytes) -> pd.DataFrame:
    """Velas M1 del zip de HistData, con índice UTC."""
    with zipfile.ZipFile(io.BytesIO(contenido)) as z:
        nombre = next(n for n in z.namelist() if n.lower().endswith(".csv"))
        df = pd.read_csv(z.open(nombre), sep=";", header=None, names=["tiempo", *COLUMNAS_VELA])
    df.index = a_utc(pd.DatetimeIndex(pd.to_datetime(df.pop("tiempo"), format="%Y%m%d %H%M%S")))
    return df[df.index.notna()].astype("float64")


def a_utc(local: pd.DatetimeIndex) -> pd.DatetimeIndex:
    # las horas que no existen o se repiten al cambiar la hora caen en fin de semana, con el mercado cerrado
    nueva_york = local.tz_localize(ZONA, ambiguous="NaT", nonexistent="NaT").tz_convert("UTC")
    europeo = (local + pd.Timedelta(hours=5)).tz_localize("Europe/London", ambiguous="NaT",
                                                          nonexistent="NaT").tz_convert("UTC")
    return nueva_york.where(local < CAMBIO_DE_RELOJ, europeo).rename("tiempo")


def periodos_locales(mes: str) -> list[tuple[int, int]]:
    """Meses de Nueva York que cubren un mes UTC: el anterior aporta sus últimas horas."""
    inicio = pd.Timestamp(f"{mes}-01", tz="UTC")
    ultimo = inicio + pd.offsets.MonthBegin(1) - pd.Timedelta(minutes=1)
    return sorted({(t.year, t.month) for t in (inicio.tz_convert(ZONA), ultimo.tz_convert(ZONA))})


def descargar_mes(simbolo: str, mes: str) -> pd.DataFrame:
    inicio = pd.Timestamp(f"{mes}-01", tz="UTC")
    fin = inicio + pd.offsets.MonthBegin(1)
    anterior, propio = periodos_locales(mes)
    if (ruta := fichero(simbolo, *propio)) is None:
        # si se guardara vacío, «descargar» no lo volvería a pedir nunca
        raise RuntimeError(f"HistData todavía no tiene {simbolo} {mes}; prueba dentro de unos días")
    rutas = {ruta, fichero(simbolo, *anterior)} - {None}   # el anterior solo aporta sus últimas horas
    df = pd.concat(leer_zip(r.read_bytes()) for r in sorted(rutas)).sort_index()
    return df[(df.index >= inicio) & (df.index < fin)]


def fichero(par: str, anio: int, mes: int) -> Path | None:
    """Zip que contiene ese mes de Nueva York: el anual si existe; si no, el mensual. Se guarda en la caché."""
    periodos = [(anio, None), (anio, mes)]
    rutas = {p: CACHE / f"{par.lower()}_{anio}{'' if p[1] is None else f'-{p[1]:02d}'}.zip" for p in periodos}
    for periodo in periodos:
        if rutas[periodo].exists():
            return rutas[periodo]
    for periodo in periodos:
        time.sleep(PAUSA)
        tk = _token(par, *periodo)
        if not tk:
            continue
        time.sleep(PAUSA)
        contenido = _bajar(par, *periodo, tk)
        CACHE.mkdir(parents=True, exist_ok=True)
        temporal = rutas[periodo].with_suffix(".tmp")
        temporal.write_bytes(contenido)
        temporal.replace(rutas[periodo])
        return rutas[periodo]
    return None


def _pagina(par: str, anio: int, mes: int | None) -> str:
    return f"{PAGINA}/{par.lower()}/{anio}" + ("" if mes is None else f"/{mes}")


def _token(par: str, anio: int, mes: int | None) -> str:
    """La página de descarga lleva un código de un solo uso; vacío si ese periodo no tiene fichero."""
    html = _pedir(urllib.request.Request(_pagina(par, anio, mes), headers={"User-Agent": AGENTE}))
    encontrado = re.search(rb'name="tk" id="tk" value="([^"]*)"', html)
    return encontrado.group(1).decode() if encontrado else ""


def _bajar(par: str, anio: int, mes: int | None, tk: str) -> bytes:
    formulario = {"tk": tk, "date": anio, "datemonth": f"{anio}" if mes is None else f"{anio}{mes:02d}",
                  "platform": "ASCII", "timeframe": "M1", "fxpair": par.upper()}
    contenido = _pedir(urllib.request.Request(
        DESCARGA, data=urllib.parse.urlencode(formulario).encode(),
        headers={"User-Agent": AGENTE, "Referer": _pagina(par, anio, mes)}))
    if not contenido.startswith(b"PK"):
        raise RuntimeError(f"HistData no devolvió un zip para {par} {anio}/{mes}: {contenido[:200]!r}")
    return contenido


def _pedir(peticion: urllib.request.Request) -> bytes:
    for intento in range(1, MAX_INTENTOS + 1):
        try:
            with urllib.request.urlopen(peticion, timeout=120) as respuesta:
                return respuesta.read()
        except urllib.error.HTTPError as error:
            if (error.code == 429 or error.code >= 500) and intento < MAX_INTENTOS:
                time.sleep(PAUSA * 2 ** intento)
                continue
            raise RuntimeError(f"HistData respondió {error.code} en {peticion.full_url}") from error
        except urllib.error.URLError as error:
            if intento < MAX_INTENTOS:
                time.sleep(PAUSA * 2 ** intento)
                continue
            raise RuntimeError(f"No se pudo conectar con HistData: {error.reason}") from error
    raise RuntimeError("HistData sigue fallando")
