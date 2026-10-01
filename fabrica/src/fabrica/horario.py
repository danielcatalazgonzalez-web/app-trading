"""Dónde caen las pausas de un mercado, en su hora local (spec del hito 10, §9)."""
import numpy as np
import pandas as pd

NS_MINUTO = 60_000_000_000


def huecos_locales(tiempos: pd.DatetimeIndex, zona: str, inicio: str, fin: str,
                   min_minutos: int = 30) -> list[tuple[pd.Timestamp, pd.Timestamp]]:
    """Huecos de al menos `min_minutos` entre velas M1 seguidas dentro de [inicio, fin), en hora local de la zona.
    Cada hueco va del final de la última vela antes de él hasta la primera vela después."""
    local = tiempos.tz_convert(zona)
    dentro = local[(local >= pd.Timestamp(inicio, tz=zona)) & (local < pd.Timestamp(fin, tz=zona))]
    if len(dentro) < 2:
        return []
    falta = np.diff(dentro.asi8) // NS_MINUTO - 1   # minutos sin vela entre una y la siguiente
    return [(dentro[i] + pd.Timedelta(minutes=1), dentro[i + 1]) for i in np.flatnonzero(falta >= min_minutos)]
