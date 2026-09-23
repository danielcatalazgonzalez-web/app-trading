"""Velas M1 inventadas SOLO para pruebas automáticas (nunca llegan a la app)."""
import numpy as np
import pandas as pd


def m1_sintetico(desde: str = "2019-01-01", hasta: str = "2019-04-01", precio: float = 1.1,
                 vol: float = 0.0002, semilla: int = 1) -> pd.DataFrame:
    """Paseo aleatorio minuto a minuto. Cierra de viernes 17:00 a domingo 17:00 (Nueva York)."""
    rng = np.random.default_rng(semilla)
    t = pd.date_range(desde, hasta, freq="1min", tz="UTC", inclusive="left")
    ny = t.tz_convert("America/New_York")
    dia, hora = ny.dayofweek, ny.hour
    cerrado = (dia == 5) | ((dia == 4) & (hora >= 17)) | ((dia == 6) & (hora < 17))
    t = t[~cerrado]
    close = precio * np.exp(np.cumsum(rng.normal(0, vol, len(t))))
    open_ = np.r_[precio, close[:-1]]
    ruido = np.abs(rng.normal(0, vol / 2, len(t))) * close
    return pd.DataFrame(
        {"open": open_, "high": np.maximum(open_, close) + ruido, "low": np.minimum(open_, close) - ruido,
         "close": close, "volume": rng.uniform(0.1, 1.0, len(t))},
        index=pd.DatetimeIndex(t, name="tiempo"),
    )
