"""Indicadores con las fórmulas de TradingView (las medias exponenciales empiezan con la media simple)."""
import numpy as np
import pandas as pd


def _suavizar(s: pd.Series, n: int, alpha: float) -> pd.Series:
    """Media exponencial que arranca con la media simple de los n primeros valores válidos."""
    valores = s.to_numpy(dtype="float64")
    salida = np.full(len(valores), np.nan)
    validos = np.flatnonzero(~np.isnan(valores))
    if len(validos) < n:
        return pd.Series(salida, index=s.index)
    p = validos[0]
    if np.isnan(valores[p:]).any():
        raise ValueError("Hay huecos (NaN) en mitad de la serie")
    anterior = valores[p:p + n].mean()
    salida[p + n - 1] = anterior
    for i in range(p + n, len(valores)):
        anterior = alpha * valores[i] + (1 - alpha) * anterior
        salida[i] = anterior
    return pd.Series(salida, index=s.index)


def sma(s: pd.Series, n: int) -> pd.Series:
    return s.rolling(n).mean()


def ema(s: pd.Series, n: int) -> pd.Series:
    return _suavizar(s, n, 2 / (n + 1))


def rma(s: pd.Series, n: int) -> pd.Series:
    """Media de Wilder, la que usan el RSI y el ATR."""
    return _suavizar(s, n, 1 / n)


def rsi(close: pd.Series, n: int = 14) -> pd.Series:
    cambio = close.diff()
    media_subida = rma(cambio.clip(lower=0), n)
    media_bajada = rma(-cambio.clip(upper=0), n)
    resultado = 100 - 100 / (1 + media_subida / media_bajada)
    return resultado.where(media_bajada != 0, 100.0)


def macd(close: pd.Series, rapida: int = 12, lenta: int = 26, senal: int = 9) -> pd.DataFrame:
    linea = ema(close, rapida) - ema(close, lenta)
    linea_senal = ema(linea, senal)
    return pd.DataFrame({"macd": linea, "senal": linea_senal, "hist": linea - linea_senal})


def bollinger(close: pd.Series, n: int = 20, k: float = 2.0) -> pd.DataFrame:
    media = sma(close, n)
    desviacion = close.rolling(n).std(ddof=0)
    return pd.DataFrame({"media": media, "sup": media + k * desviacion, "inf": media - k * desviacion})


def atr(high: pd.Series, low: pd.Series, close: pd.Series, n: int = 14) -> pd.Series:
    cierre_anterior = close.shift(1)
    rango = pd.concat([high - low, (high - cierre_anterior).abs(), (low - cierre_anterior).abs()],
                      axis=1).max(axis=1)
    return rma(rango, n)
