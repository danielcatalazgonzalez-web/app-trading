import pytest

from fabrica.config import ACTIVOS, ESTILOS, MINUTOS_TF, TEMPORALIDADES


def test_activos_de_la_primera_tanda():
    assert set(ACTIVOS) == {"xauusd", "eurusd", "btcusd"}
    assert ACTIVOS["btcusd"].fuente == "binance"
    assert ACTIVOS["btcusd"].simbolo_fuente == "BTCUSDT"
    assert (ACTIVOS["xauusd"].fuente, ACTIVOS["xauusd"].simbolo_fuente) == ("histdata", "XAUUSD")
    assert (ACTIVOS["eurusd"].fuente, ACTIVOS["eurusd"].simbolo_fuente) == ("histdata", "EURUSD")


def test_spread_en_precio():
    assert ACTIVOS["eurusd"].spread_en_precio(1.1) == pytest.approx(0.0001)
    assert ACTIVOS["xauusd"].spread_en_precio(2000.0) == pytest.approx(0.30)
    assert ACTIVOS["btcusd"].spread_en_precio(50000.0) == pytest.approx(25.0)


def test_estilos_y_temporalidades():
    assert ESTILOS["intradia"].tf_entrada == "M5"
    assert ESTILOS["intradia"].tf_contexto == "H1"
    assert ESTILOS["swing"].tf_entrada == "H1"
    assert ESTILOS["swing"].tf_contexto == "D1"
    assert ESTILOS["swing"].dias_trading_max == 10
    assert all(tf in MINUTOS_TF for tf in TEMPORALIDADES)
