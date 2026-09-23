import numpy as np
import pandas as pd
import pytest
import talib

from fabrica import indicadores as ind

COLA = slice(-300, None)   # comparamos cuando ya se han calentado


@pytest.fixture
def precios():
    rng = np.random.default_rng(7)
    close = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, 2000)))
    return pd.DataFrame({
        "high": close * (1 + np.abs(rng.normal(0, 0.005, 2000))),
        "low": close * (1 - np.abs(rng.normal(0, 0.005, 2000))),
        "close": close,
    })


def test_sma_y_ema_como_talib(precios):
    c = precios.close
    for n in (9, 21, 50, 200):
        np.testing.assert_allclose(ind.sma(c, n).to_numpy()[COLA], talib.SMA(c.to_numpy(), n)[COLA], rtol=1e-9)
        np.testing.assert_allclose(ind.ema(c, n).to_numpy()[COLA], talib.EMA(c.to_numpy(), n)[COLA], rtol=1e-9)


def test_ema_empieza_con_la_media_simple():
    s = pd.Series([1.0, 2.0, 3.0, 4.0])
    e = ind.ema(s, 3)
    assert np.isnan(e[0]) and np.isnan(e[1])
    assert e[2] == pytest.approx(2.0)
    assert e[3] == pytest.approx(0.5 * 4.0 + 0.5 * 2.0)


def test_rsi_como_talib(precios):
    c = precios.close
    np.testing.assert_allclose(ind.rsi(c, 14).to_numpy()[COLA], talib.RSI(c.to_numpy(), 14)[COLA], rtol=1e-6)


def test_rsi_sin_bajadas_vale_100():
    assert ind.rsi(pd.Series(np.arange(1.0, 40.0)), 14).iloc[-1] == 100.0


def test_macd_como_talib(precios):
    c = precios.close
    m = ind.macd(c)
    linea, senal, hist = talib.MACD(c.to_numpy(), 12, 26, 9)
    np.testing.assert_allclose(m["macd"].to_numpy()[COLA], linea[COLA], rtol=1e-6, atol=1e-9)
    np.testing.assert_allclose(m["senal"].to_numpy()[COLA], senal[COLA], rtol=1e-6, atol=1e-9)
    np.testing.assert_allclose(m["hist"].to_numpy()[COLA], hist[COLA], rtol=1e-6, atol=1e-9)


def test_bollinger_como_talib(precios):
    c = precios.close
    b = ind.bollinger(c, 20, 2.0)
    sup, media, inf = talib.BBANDS(c.to_numpy(), timeperiod=20, nbdevup=2.0, nbdevdn=2.0, matype=0)
    np.testing.assert_allclose(b["sup"].to_numpy()[COLA], sup[COLA], rtol=1e-9)
    np.testing.assert_allclose(b["media"].to_numpy()[COLA], media[COLA], rtol=1e-9)
    np.testing.assert_allclose(b["inf"].to_numpy()[COLA], inf[COLA], rtol=1e-9)


def test_atr_como_talib(precios):
    p = precios
    a = ind.atr(p.high, p.low, p.close, 14)
    esperado = talib.ATR(p.high.to_numpy(), p.low.to_numpy(), p.close.to_numpy(), 14)
    np.testing.assert_allclose(a.to_numpy()[COLA], esperado[COLA], rtol=1e-6)


def test_hueco_en_mitad_de_la_serie_da_error():
    with pytest.raises(ValueError, match="huecos"):
        ind.ema(pd.Series([1.0, 2.0, 3.0, np.nan, 5.0]), 2)
