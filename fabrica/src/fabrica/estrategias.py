"""Las 6 estrategias que generan los setups (se evalúan en la vela ya cerrada)."""
from dataclasses import dataclass

import pandas as pd

from fabrica import indicadores as ind


@dataclass(frozen=True)
class Estrategia:
    id: str
    nombre: str
    ratio: float                    # objetivo = distancia del stop × ratio
    indicadores: tuple[str, ...]    # lo que usa, para el filtro de la app
    rebote: bool = False            # opera contra el movimiento reciente (afecta a la dificultad)


ESTRATEGIAS: dict[str, Estrategia] = {
    e.id: e
    for e in [
        Estrategia("cruce_medias", "Cruce de medias", 1.5, ("EMA",)),
        Estrategia("rebote_rsi", "Rebote de RSI", 1.2, ("RSI",), rebote=True),
        Estrategia("cruce_macd", "Cruce de MACD", 1.5, ("MACD",)),
        Estrategia("bollinger", "Bollinger", 1.2, ("Bollinger",), rebote=True),
        Estrategia("ruptura_rango", "Ruptura de rango", 2.0, ()),
        Estrategia("retroceso_tendencia", "Retroceso en tendencia", 1.5, ("EMA",)),
    ]
}

MULTIPLO_ATR_STOP = 1.5


def con_indicadores(velas: pd.DataFrame) -> pd.DataFrame:
    """Añade a las velas de la temporalidad de entrada todo lo que usan las estrategias."""
    v = velas.copy()
    c = v["close"]
    for n in (9, 21, 50, 200):
        v[f"ema{n}"] = ind.ema(c, n)
    v["rsi14"] = ind.rsi(c, 14)
    m = ind.macd(c)
    v["macd"] = m["macd"]
    v["macd_senal"] = m["senal"]
    v["macd_hist"] = m["hist"]
    b = ind.bollinger(c)
    v["bb_sup"] = b["sup"]
    v["bb_inf"] = b["inf"]
    v["atr14"] = ind.atr(v["high"], v["low"], c, 14)
    v["max20"] = v["high"].rolling(20).max().shift(1)
    v["min20"] = v["low"].rolling(20).min().shift(1)
    return v


def _cruce_arriba(a: pd.Series, b: pd.Series) -> pd.Series:
    return (a.shift(1) <= b.shift(1)) & (a > b)


def _cruce_abajo(a: pd.Series, b: pd.Series) -> pd.Series:
    return (a.shift(1) >= b.shift(1)) & (a < b)


def senales(v: pd.DataFrame, estrategia: str) -> pd.Series:
    """+1 compra, −1 venta, 0 nada, en cada vela cerrada de v."""
    c = v["close"]
    if estrategia == "cruce_medias":
        compra = _cruce_arriba(v["ema9"], v["ema21"]) & (c > v["ema50"])
        venta = _cruce_abajo(v["ema9"], v["ema21"]) & (c < v["ema50"])
    elif estrategia == "rebote_rsi":
        compra = (v["rsi14"].shift(1) < 30) & (v["rsi14"] >= 30)
        venta = (v["rsi14"].shift(1) > 70) & (v["rsi14"] <= 70)
    elif estrategia == "cruce_macd":
        compra = _cruce_arriba(v["macd"], v["macd_senal"])
        venta = _cruce_abajo(v["macd"], v["macd_senal"])
    elif estrategia == "bollinger":
        compra = (c.shift(1) < v["bb_inf"].shift(1)) & (c >= v["bb_inf"])
        venta = (c.shift(1) > v["bb_sup"].shift(1)) & (c <= v["bb_sup"])
    elif estrategia == "ruptura_rango":
        compra = (c > v["max20"]) & (c.shift(1) <= v["max20"].shift(1))
        venta = (c < v["min20"]) & (c.shift(1) >= v["min20"].shift(1))
    elif estrategia == "retroceso_tendencia":
        compra = (v["ema50"] > v["ema200"]) & (v["low"] <= v["ema21"]) & (c > v["ema21"])
        venta = (v["ema50"] < v["ema200"]) & (v["high"] >= v["ema21"]) & (c < v["ema21"])
    else:
        raise ValueError(f"Estrategia desconocida: {estrategia}")
    valido = v["atr14"].notna() & (v["atr14"] > 0)
    s = pd.Series(0, index=v.index, dtype="int8")
    s[compra & valido] = 1
    s[venta & valido] = -1
    return s
