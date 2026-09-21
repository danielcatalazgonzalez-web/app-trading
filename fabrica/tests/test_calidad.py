import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.calidad import (cruza_cierre, hay_hueco, hay_vela_anomala, horario_habitual,
                             minuto_semana, motivo_descarte)

NY = "America/New_York"


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-01-01", hasta="2019-04-01")


@pytest.fixture(scope="module")
def habitual(m1):
    return horario_habitual(m1.index, NY)


def _minuto(texto):
    return minuto_semana(pd.DatetimeIndex([pd.Timestamp(texto, tz="UTC")]), NY)[0]


def test_horario_habitual(habitual):
    assert not habitual[_minuto("2019-03-02 17:00")]   # sábado
    assert habitual[_minuto("2019-03-05 17:00")]       # martes


def _rango(inicio, fin, quitar=()):
    t = pd.date_range(inicio, fin, freq="1min", tz="UTC")
    return t[~t.isin(pd.DatetimeIndex(list(quitar), tz="UTC"))]


def test_seis_minutos_sin_velas_es_hueco(habitual):
    quitar = pd.date_range("2019-03-05 14:10", periods=6, freq="1min")
    assert hay_hueco(_rango("2019-03-05 14:00", "2019-03-05 14:30", quitar), habitual, NY)


def test_cinco_minutos_sin_velas_no_es_hueco(habitual):
    quitar = pd.date_range("2019-03-05 14:10", periods=5, freq="1min")
    assert not hay_hueco(_rango("2019-03-05 14:00", "2019-03-05 14:30", quitar), habitual, NY)


def test_el_fin_de_semana_no_es_hueco_ni_con_cambio_de_hora(habitual):
    # viernes 16:50 NY (invierno) → domingo 17:00 NY (ya en horario de verano, 10 de marzo de 2019)
    tiempos = _rango("2019-03-08 21:50", "2019-03-08 21:59").append(_rango("2019-03-10 21:00", "2019-03-10 21:10"))
    assert not hay_hueco(tiempos, habitual, NY)


def test_el_fin_de_semana_de_otono_tampoco_es_hueco(habitual):
    # viernes 1 de noviembre de 2019, 16:50 NY (verano) → domingo 3, 17:00 NY (ya en horario de invierno)
    tiempos = _rango("2019-11-01 20:50", "2019-11-01 20:59").append(_rango("2019-11-03 22:00", "2019-11-03 22:10"))
    assert not hay_hueco(tiempos, habitual, NY)


def test_un_festivo_si_es_hueco(habitual):
    # falta un miércoles entero, que en las demás semanas sí tiene datos
    tiempos = _rango("2019-03-05 23:00", "2019-03-05 23:59").append(_rango("2019-03-07 00:00", "2019-03-07 01:00"))
    assert hay_hueco(tiempos, habitual, NY)


def test_vela_anomala():
    t = pd.date_range("2019-03-05 14:00", periods=2, freq="1min", tz="UTC")
    normal = pd.DataFrame({"high": [10.0, 10.5], "low": [9.5, 10.0]}, index=t)
    rara = pd.DataFrame({"high": [10.0, 21.0], "low": [9.5, 10.0]}, index=t)
    assert not hay_vela_anomala(normal, atr_entrada=1.0)
    assert hay_vela_anomala(rara, atr_entrada=1.0)


def test_cruza_cierre():
    base = pd.Timestamp("2019-03-05 14:00", tz="UTC")
    assert cruza_cierre(pd.DatetimeIndex([base, base + pd.Timedelta(minutes=121)]))
    assert not cruza_cierre(pd.DatetimeIndex([base, base + pd.Timedelta(minutes=119)]))


def test_motivo_descarte(m1, habitual):
    momento = pd.Timestamp("2019-03-05 14:00", tz="UTC")
    fin = momento + pd.Timedelta(minutes=30)
    limite = momento + pd.Timedelta(hours=8)
    assert motivo_descarte(m1, momento, fin, limite, habitual, NY, 1.0, True) is None
    con_hueco = m1.drop(pd.date_range("2019-03-05 14:10", periods=6, freq="1min", tz="UTC"))
    assert motivo_descarte(con_hueco, momento, fin, limite, habitual, NY, 1.0, True) == "hueco"
    viernes = pd.Timestamp("2019-03-08 18:00", tz="UTC")   # 13:00 NY: el cierre llega antes de 8 h
    assert motivo_descarte(m1, viernes, viernes + pd.Timedelta(minutes=30), viernes + pd.Timedelta(hours=8),
                           habitual, NY, 1.0, True) == "cruza_cierre"
    assert motivo_descarte(m1, viernes, viernes + pd.Timedelta(minutes=30), viernes + pd.Timedelta(hours=8),
                           habitual, NY, 1.0, False) is None
