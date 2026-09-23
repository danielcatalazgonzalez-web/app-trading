import numpy as np
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica.estrategias import ESTRATEGIAS, con_indicadores, senales
from fabrica.temporalidades import agregar

COLUMNAS = ["open", "high", "low", "close", "ema9", "ema21", "ema50", "ema200", "rsi14", "macd",
            "macd_senal", "macd_hist", "bb_sup", "bb_inf", "max20", "min20"]


def tabla(**columnas):
    n = len(next(iter(columnas.values())))
    datos = {c: [np.nan] * n for c in COLUMNAS}
    datos["atr14"] = [1.0] * n
    datos.update({k: [float(x) for x in v] for k, v in columnas.items()})
    return pd.DataFrame(datos, index=pd.date_range("2024-01-02", periods=n, freq="5min", tz="UTC"))


def test_cruce_medias_compra():
    v = tabla(ema9=[1, 1, 3, 3, 1], ema21=[2] * 5, ema50=[0] * 5, close=[5] * 5)
    assert senales(v, "cruce_medias").tolist() == [0, 0, 1, 0, 0]


def test_cruce_medias_venta():
    v = tabla(ema9=[1, 1, 3, 3, 1], ema21=[2] * 5, ema50=[0] * 5, close=[-5] * 5)
    assert senales(v, "cruce_medias").tolist() == [0, 0, 0, 0, -1]


def test_rebote_rsi():
    v = tabla(rsi14=[25, 29, 31, 72, 69])
    assert senales(v, "rebote_rsi").tolist() == [0, 0, 1, 0, -1]


def test_cruce_macd():
    v = tabla(macd=[-1, 1, 2, -1], macd_senal=[0, 0, 0, 0])
    assert senales(v, "cruce_macd").tolist() == [0, 1, 0, -1]


def test_bollinger():
    v = tabla(close=[5, 0.5, 1.5, 9.5, 8], bb_inf=[1] * 5, bb_sup=[9] * 5)
    assert senales(v, "bollinger").tolist() == [0, 0, 1, 0, -1]


def test_ruptura_rango_solo_la_primera_vela():
    v = tabla(close=[5, 11, 12, 5, -1], max20=[10] * 5, min20=[0] * 5)
    assert senales(v, "ruptura_rango").tolist() == [0, 1, 0, 0, -1]


def test_retroceso_tendencia():
    v = tabla(ema50=[2, 2, 0], ema200=[1, 1, 1], ema21=[10, 10, 10],
              low=[9, 11, 0], high=[12, 12, 11], close=[11, 12, 9])
    assert senales(v, "retroceso_tendencia").tolist() == [1, 0, -1]


def test_sin_atr_valido_no_hay_senal():
    v = tabla(rsi14=[25, 29, 31])
    v.loc[v.index[2], "atr14"] = np.nan
    assert senales(v, "rebote_rsi").tolist() == [0, 0, 0]


def test_estrategia_desconocida():
    with pytest.raises(ValueError, match="desconocida"):
        senales(tabla(close=[1]), "inventada")


@pytest.fixture(scope="module")
def velas_m5():
    return agregar(m1_sintetico(desde="2019-01-01", hasta="2019-05-01"), "M5")


@pytest.mark.parametrize("estrategia", list(ESTRATEGIAS))
def test_hay_compras_y_ventas_en_datos_de_prueba(velas_m5, estrategia):
    s = senales(con_indicadores(velas_m5), estrategia)
    assert (s == 1).sum() > 0 and (s == -1).sum() > 0


@pytest.mark.parametrize("estrategia", list(ESTRATEGIAS))
def test_las_senales_no_miran_el_futuro(velas_m5, estrategia):
    completo = senales(con_indicadores(velas_m5), estrategia)
    corte = 20_000
    recortado = senales(con_indicadores(velas_m5.iloc[:corte]), estrategia)
    assert recortado.tolist() == completo.iloc[:corte].tolist()


def test_estrategias_de_rebote():
    assert {e.id for e in ESTRATEGIAS.values() if e.rebote} == {"rebote_rsi", "bollinger"}


def test_ratios_del_spec():
    assert {e.id: e.ratio for e in ESTRATEGIAS.values()} == {
        "cruce_medias": 1.5, "rebote_rsi": 1.2, "cruce_macd": 1.5,
        "bollinger": 1.2, "ruptura_rango": 2.0, "retroceso_tendencia": 1.5,
    }
