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
