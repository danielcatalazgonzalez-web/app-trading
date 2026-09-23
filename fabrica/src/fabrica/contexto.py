"""Etiquetas de contexto y dificultad, calculadas solo con información anterior a la entrada."""
import numpy as np
import pandas as pd

from fabrica import indicadores as ind
from fabrica.temporalidades import clave_de


def preparar_contexto(velas_ctx: pd.DataFrame) -> pd.DataFrame:
    """Indicadores de la temporalidad de contexto (H1 en intradía, D1 en swing)."""
    c = velas_ctx["close"]
    ctx = pd.DataFrame(index=velas_ctx.index)
    ctx["close"] = c
    ctx["ema50"] = ind.ema(c, 50)
    ctx["ema200"] = ind.ema(c, 200)
    a = ind.atr(velas_ctx["high"], velas_ctx["low"], c, 14)
    # percentil del ATR actual frente a las 99 velas anteriores
    ctx["atr_pct"] = a.rolling(100).apply(lambda w: (w[:-1] < w[-1]).mean() * 100, raw=True)
    return ctx


def tendencia(close: float, ema50: float, ema200: float) -> str:
    if ema50 > ema200 and close > ema50:
        return "alcista"
    if ema50 < ema200 and close < ema50:
        return "bajista"
    return "rango"


def volatilidad(pct: float) -> str:
    if pct < 25:
        return "baja"
    if pct > 75:
        return "alta"
    return "normal"


def sesion(momento: pd.Timestamp) -> str:
    hora = momento.tz_convert("Europe/London").hour
    if hora < 8:
        return "asia"
    if hora < 13:
        return "londres"
    if hora < 22:
        return "nueva_york"
    return "cierre"


def dificultad(direccion: int, tend: str, atr_pct: float, rsi: float, macd_hist: float,
               rebote: bool) -> tuple[str, int]:
    puntos = 0
    if tend == "rango" or (tend == "alcista" and direccion == -1) or (tend == "bajista" and direccion == 1):
        puntos += 1
    if atr_pct < 10 or atr_pct > 90:   # solo la volatilidad extrema complica el setup
        puntos += 1
    en_contra = (rsi > 70 or macd_hist < 0) if direccion == 1 else (rsi < 30 or macd_hist > 0)
    if en_contra and not rebote:   # en un rebote, que los indicadores aún vayan en contra es lo normal
        puntos += 1
    nivel = "facil" if puntos == 0 else "media" if puntos == 1 else "dificil"
    return nivel, puntos


def etiquetar(momento: pd.Timestamp, direccion: int, fila_entrada: pd.Series, ctx: pd.DataFrame,
              claves_ctx: np.ndarray, tf_ctx: str, indicadores: tuple[str, ...], rebote: bool) -> dict | None:
    """Etiquetas del setup usando la última vela de contexto cerrada antes del momento."""
    pos = int(np.searchsorted(claves_ctx, clave_de(momento, tf_ctx), side="left")) - 1
    if pos < 0:
        return None
    fila = ctx.iloc[pos]
    tend = tendencia(fila["close"], fila["ema50"], fila["ema200"])
    vol = volatilidad(fila["atr_pct"])
    nivel, puntos = dificultad(direccion, tend, fila["atr_pct"], float(fila_entrada["rsi14"]),
                               float(fila_entrada["macd_hist"]), rebote)
    return {"tendencia": tend, "volatilidad": vol, "sesion": sesion(momento), "dificultad": nivel,
            "puntos_dificultad": puntos, "indicadores": list(indicadores)}
