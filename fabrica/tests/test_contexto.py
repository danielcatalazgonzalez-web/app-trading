import numpy as np
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.contexto import dificultad, etiquetar, preparar_contexto, sesion, tendencia, volatilidad
from fabrica.temporalidades import agregar, claves


def test_tendencia():
    assert tendencia(10, 9, 8) == "alcista"
    assert tendencia(7, 8, 9) == "bajista"
    assert tendencia(8.5, 9, 8) == "rango"
    assert tendencia(10, np.nan, 8) == "rango"


def test_volatilidad():
    assert volatilidad(10) == "baja"
    assert volatilidad(50) == "normal"
    assert volatilidad(80) == "alta"
    assert volatilidad(np.nan) == "normal"


@pytest.mark.parametrize("texto, esperado", [
    ("2024-01-15 07:30", "asia"),         # invierno: Londres = UTC → 07:30
    ("2024-07-01 07:30", "londres"),      # verano: Londres = UTC+1 → 08:30
    ("2024-01-15 13:00", "nueva_york"),
    ("2024-01-15 22:30", "cierre"),
])
def test_sesion_con_hora_de_londres(texto, esperado):
    assert sesion(pd.Timestamp(texto, tz="UTC")) == esperado


def test_dificultad():
    assert dificultad(1, "alcista", 50, 50, 0.1, False) == ("facil", 0)
    assert dificultad(1, "bajista", 50, 50, 0.1, False) == ("media", 1)
    assert dificultad(1, "rango", 95, 75, 0.1, False) == ("dificil", 3)
    assert dificultad(-1, "bajista", 50, 25, -0.1, False) == ("media", 1)
    assert dificultad(-1, "bajista", 5, 50, 0.2, False) == ("dificil", 2)


def test_solo_la_volatilidad_extrema_suma_dificultad():
    assert dificultad(1, "alcista", 20, 50, 0.1, False) == ("facil", 0)    # baja, pero no extrema
    assert dificultad(1, "alcista", 85, 50, 0.1, False) == ("facil", 0)    # alta, pero no extrema
    assert dificultad(1, "alcista", 9, 50, 0.1, False) == ("media", 1)
    assert dificultad(1, "alcista", 91, 50, 0.1, False) == ("media", 1)
    assert dificultad(1, "alcista", np.nan, 50, 0.1, False) == ("facil", 0)


def test_en_las_estrategias_de_rebote_el_macd_en_contra_no_penaliza():
    # comprar un rebote con el MACD aún negativo es lo normal en ese tipo de estrategia
    assert dificultad(1, "alcista", 50, 35, -0.5, True) == ("facil", 0)
    assert dificultad(1, "alcista", 50, 35, -0.5, False) == ("media", 1)


def _ctx():
    idx = pd.DatetimeIndex(["2024-03-05 10:00", "2024-03-05 11:00", "2024-03-05 12:00"], tz="UTC", name="tiempo")
    return pd.DataFrame({"close": [10.0, 10.0, 7.0], "ema50": [9.0, 9.0, 8.0],
                         "ema200": [8.0, 8.0, 9.0], "atr_pct": [50.0, 50.0, 90.0]}, index=idx)


def test_etiquetar_usa_la_ultima_vela_de_contexto_cerrada():
    ctx = _ctx()
    fila = pd.Series({"rsi14": 50.0, "macd_hist": 0.5})
    e = etiquetar(pd.Timestamp("2024-03-05 12:30", tz="UTC"), 1, fila, ctx, claves(ctx.index, "H1"), "H1",
                  ("EMA",), False)
    assert e == {"tendencia": "alcista", "volatilidad": "normal", "sesion": "londres",
                 "dificultad": "facil", "puntos_dificultad": 0, "indicadores": ["EMA"]}


def test_etiquetar_sin_contexto_anterior_devuelve_none():
    ctx = _ctx()
    fila = pd.Series({"rsi14": 50.0, "macd_hist": 0.5})
    assert etiquetar(pd.Timestamp("2024-03-05 10:30", tz="UTC"), 1, fila, ctx,
                     claves(ctx.index, "H1"), "H1", (), False) is None


def test_preparar_contexto():
    h1 = agregar(m1_sintetico(desde="2019-01-01", hasta="2019-03-01"), "H1")
    ctx = preparar_contexto(h1)
    assert list(ctx.columns) == ["close", "ema50", "ema200", "atr_pct"]
    validos = ctx["atr_pct"].dropna()
    assert len(validos) > 0 and validos.between(0, 100).all()
