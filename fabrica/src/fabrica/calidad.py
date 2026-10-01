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


def horarios_por_anio(tiempos: pd.DatetimeIndex, zona: str) -> dict[int, np.ndarray]:
    """El horario habitual de cada año (en hora local). Si un mercado cambia de horario (el DAX de HistData no abre de
    noche de mediados de 2020 a 2023), cada año se juzga con el suyo y no con el de toda la historia."""
    anios = tiempos.tz_convert(zona).year
    return {int(a): horario_habitual(tiempos[anios == a], zona) for a in np.unique(anios)}


def hay_hueco(tiempos: pd.DatetimeIndex, habitual: np.ndarray, zona: str, max_minutos: int = 5) -> bool:
    """True si faltan más de max_minutos de velas en horario habitual de mercado."""
    if len(tiempos) < 2:
        return False
    saltos = np.diff(tiempos.asi8) // NS_MINUTO
    for pos in np.flatnonzero(saltos > max_minutos):
        # cada minuto que falta, pasado a hora local uno a uno (así el cambio de hora no descuadra)
        faltan = pd.date_range(tiempos[pos] + pd.Timedelta(minutes=1), periods=int(saltos[pos]) - 1, freq="min")
        if habitual[minuto_semana(faltan, zona)].sum() > max_minutos:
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
