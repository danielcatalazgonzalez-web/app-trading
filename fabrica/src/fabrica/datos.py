"""Guarda y carga las velas M1 descargadas (un fichero parquet por mes)."""
from pathlib import Path

import pandas as pd

from fabrica.config import ACTIVOS, COLUMNAS_VELA
from fabrica.descarga import binance, dukascopy, histdata

CARPETA_DATOS = Path(__file__).resolve().parents[2] / "datos" / "crudos"
FUENTES = {"binance": binance, "dukascopy": dukascopy, "histdata": histdata}


def meses(desde: str, hasta: str) -> list[str]:
    return [str(p) for p in pd.period_range(desde, hasta, freq="M")]


def descargar(activo_id: str, desde: str, hasta: str, carpeta: Path = CARPETA_DATOS) -> list[str]:
    """Descarga los meses que falten. Cada mes se escribe entero o no se escribe."""
    activo = ACTIVOS[activo_id]
    fuente = FUENTES[activo.fuente]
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


def rellenar(activo_id: str, desde: str, hasta: str, carpeta: Path = CARPETA_DATOS) -> dict[str, int]:
    """Completa con Dukascopy los minutos que faltan en los meses ya descargados. Devuelve {mes: velas añadidas}."""
    destino = carpeta / activo_id
    anadidas = {}
    for mes in meses(desde, hasta):
        ruta = destino / f"{mes}.parquet"
        if not ruta.exists():
            raise FileNotFoundError(f"Falta {activo_id} {mes}; ejecuta antes «fabrica descargar»")
        guardadas = pd.read_parquet(ruta)
        otra = dukascopy.descargar_mes(activo_id, mes)   # en dukascopy-node el nombre coincide con el id
        nuevas = otra[~otra.index.isin(guardadas.index)].assign(volume=0.0)   # HistData no trae volumen
        if len(nuevas):
            temporal = destino / f"{mes}.tmp"
            pd.concat([guardadas, nuevas]).sort_index().to_parquet(temporal)
            temporal.replace(ruta)
        anadidas[mes] = len(nuevas)
    return anadidas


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
