import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.config import TEMPORALIDADES
from fabrica.temporalidades import agregar, clave_de
from fabrica.ventanas import antes, despues, preparar_series


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-01-01", hasta="2019-04-01")


@pytest.fixture(scope="module")
def series(m1):
    return preparar_series(m1)


MOMENTOS = [
    "2019-03-05 10:35",   # martes, a mitad de una vela H4 y D1
    "2019-03-06 22:05",   # justo después del cambio de día de trading (17:05 NY en invierno)
    "2019-03-11 00:00",   # lunes, tras el cambio de hora de EE. UU.
    "2019-03-15 21:55",   # viernes con el mercado ya cerrado
    "2019-03-18 13:37",   # minuto no alineado
]


@pytest.mark.parametrize("texto", MOMENTOS)
def test_antichivatos_antes_es_igual_que_reconstruir_con_datos_hasta_el_momento(m1, series, texto):
    momento = pd.Timestamp(texto, tz="UTC")
    visto = antes(m1, series, momento, n=500)
    truncado = m1[m1.index < momento]
    for tf in TEMPORALIDADES:
        esperado = agregar(truncado, tf).iloc[-500:]
        pd.testing.assert_frame_equal(visto[tf], esperado, check_freq=False)
        assert visto[tf].index.max() < momento
        assert len(visto[tf]) <= 500


def test_despues_empieza_en_la_vela_del_momento(m1, series):
    momento = pd.Timestamp("2019-03-06 21:05", tz="UTC")
    hasta = momento + pd.Timedelta(hours=3)
    d = despues(m1, series, momento, hasta)
    for tf in TEMPORALIDADES:
        assert clave_de(d[tf].index[0], tf) == clave_de(momento, tf)
        assert d[tf].index[-1] < hasta
    assert d["M1"].index[0] == momento
    assert len(d["M1"]) == 180


def test_despues_respeta_el_maximo_de_velas(m1, series):
    momento = pd.Timestamp("2019-03-06 21:05", tz="UTC")
    d = despues(m1, series, momento, momento + pd.Timedelta(days=5), max_velas=10)
    assert all(len(v) <= 10 for v in d.values())
