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
