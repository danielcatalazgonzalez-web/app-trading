from zoneinfo import ZoneInfo

import pytest

from fabrica.config import ACTIVOS, ESTILOS, FAMILIAS, MINUTOS_TF, TEMPORALIDADES, VELAS_ANTES


IDS = ["eurusd", "gbpusd", "usdjpy", "usdchf", "audusd", "usdcad", "nzdusd", "eurgbp", "eurjpy", "gbpjpy",
       "eurchf", "audjpy", "xauusd", "xagusd", "brentusd", "spx500", "nas100", "ger40",
       "uk100", "jp225", "btcusd", "ethusd"]


def test_los_22_activos_en_el_orden_de_la_spec():
    assert list(ACTIVOS) == IDS
    assert ACTIVOS["btcusd"].fuente == "binance"
    assert ACTIVOS["btcusd"].simbolo_fuente == "BTCUSDT"
    assert (ACTIVOS["xauusd"].fuente, ACTIVOS["xauusd"].simbolo_fuente) == ("histdata", "XAUUSD")
    assert (ACTIVOS["eurusd"].fuente, ACTIVOS["eurusd"].simbolo_fuente) == ("histdata", "EURUSD")


def test_cada_activo_esta_bien_configurado():
    for a in ACTIVOS.values():
        assert a.familia in FAMILIAS
        assert a.fuente in {"histdata", "binance"}
        ZoneInfo(a.zona_horario)
        assert a.spread > 0 and a.tamano_unidad > 0
        assert a.tradingview
        assert all(x == x.lower() and x.isascii() for x in a.alias)


def test_valores_de_la_spec():
    assert (ACTIVOS["brentusd"].simbolo_fuente, ACTIVOS["brentusd"].familia) == ("BCOUSD", "materias_primas")
    assert ACTIVOS["usdjpy"].tamano_unidad == 0.01 and ACTIVOS["gbpjpy"].tamano_unidad == 0.01
    # el CFD del Nikkei para con el horario de Nueva York, no con el de Tokio (comprobado con comprobar_horario.py)
    assert ACTIVOS["jp225"].decimales == 0 and ACTIVOS["jp225"].zona_horario == "America/New_York"
    assert ACTIVOS["ger40"].zona_horario == "Europe/Berlin" and ACTIVOS["uk100"].zona_horario == "Europe/London"
    assert ACTIVOS["ethusd"].spread_en_precio(2000.0) == pytest.approx(1.2)   # 0,06 %
    assert ACTIVOS["usdjpy"].spread_en_precio(150.0) == pytest.approx(0.012)  # 1,2 pips de 0,01
    assert "us500" in ACTIVOS["spx500"].alias and "crudo" in ACTIVOS["brentusd"].alias
    assert VELAS_ANTES == 400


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
