import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.resultado import limite_swing, simular
from fabrica.temporalidades import agregar, claves

MOMENTO = pd.Timestamp("2024-03-05 10:00", tz="UTC")
LIMITE = MOMENTO + pd.Timedelta(hours=8)


def velas(altos, bajos, cierres=None, inicio="2024-03-05 10:00"):
    cierres = cierres or [(a + b) / 2 for a, b in zip(altos, bajos)]
    t = pd.date_range(inicio, periods=len(altos), freq="1min", tz="UTC")
    return pd.DataFrame({"open": cierres, "high": altos, "low": bajos, "close": cierres,
                         "volume": [1.0] * len(altos)}, index=pd.DatetimeIndex(t, name="tiempo"))


def test_compra_llega_al_objetivo():
    r = simular(velas([100.5, 101.6, 100.0], [99.5, 100.2, 99.0]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r, r.minutos) == ("objetivo", 1.5, 2)
    assert r.fin == MOMENTO + pd.Timedelta(minutes=2)


def test_compra_toca_el_stop():
    r = simular(velas([100.5, 100.8], [99.5, 98.9]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r, r.minutos) == ("stop", -1.0, 2)


def test_stop_y_objetivo_en_el_mismo_minuto_cuenta_como_stop():
    r = simular(velas([101.6], [98.9]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert r.toca == "stop" and r.r == -1.0


def test_venta_llega_al_objetivo():
    r = simular(velas([100.5, 100.8], [99.0, 98.4]), MOMENTO, LIMITE, 100.0, -1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r) == ("objetivo", 1.5)


def test_se_acaba_el_tiempo_y_cierra_al_precio_de_ese_minuto():
    m1 = velas([100.3, 100.4, 100.5], [100.1, 100.2, 100.3], cierres=[100.2, 100.3, 100.4])
    r = simular(m1, MOMENTO, MOMENTO + pd.Timedelta(minutes=3), 100.0, 1, 1.0, 1.5, 0.0)
    assert (r.toca, r.r, r.minutos) == ("tiempo", 0.4, 3)


def test_el_spread_se_descuenta_en_r():
    r = simular(velas([101.6], [99.5]), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.1)
    assert r.r == pytest.approx(1.4)


def test_ignora_velas_anteriores_al_momento():
    m1 = velas([100.0, 100.5, 101.6], [90.0, 99.5, 100.2], inicio="2024-03-05 09:59")
    r = simular(m1, MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)
    assert r.toca == "objetivo"


def test_sin_velas_despues_da_error():
    with pytest.raises(ValueError):
        simular(velas([100.5], [99.5], inicio="2024-03-05 09:00"), MOMENTO, LIMITE, 100.0, 1, 1.0, 1.5, 0.0)


def test_limite_swing_son_10_dias_de_trading():
    m1 = m1_sintetico(desde="2019-03-01", hasta="2019-04-15")
    d1 = agregar(m1, "D1")
    momento = pd.Timestamp("2019-03-05 15:00", tz="UTC")
    p = d1.index.searchsorted(momento, "right") - 1   # día de trading que contiene el momento
    assert limite_swing(d1.index, claves(d1.index, "D1"), momento, 10) == d1.index[p + 11]


def test_limite_swing_sin_datos_suficientes_es_none():
    m1 = m1_sintetico(desde="2019-03-01", hasta="2019-03-12")
    d1 = agregar(m1, "D1")
    assert limite_swing(d1.index, claves(d1.index, "D1"), pd.Timestamp("2019-03-05 15:00", tz="UTC"), 10) is None
