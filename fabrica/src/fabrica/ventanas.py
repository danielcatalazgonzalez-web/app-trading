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
