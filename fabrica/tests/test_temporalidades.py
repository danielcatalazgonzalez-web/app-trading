import numpy as np
import pandas as pd

from fabrica.temporalidades import agregar, clave_de, claves


def _t(*textos):
    return pd.DatetimeIndex(list(textos), tz="UTC", name="tiempo")


def test_m5_alineada_a_la_hora_utc():
    k = claves(_t("2024-03-05 10:04", "2024-03-05 10:05", "2024-03-05 10:09"), "M5")
    assert k[1] == k[0] + 1 and k[2] == k[1]


def test_d1_empieza_a_las_17_de_nueva_york_en_invierno():
    # 5 de marzo de 2024: Nueva York en UTC-5 → 17:00 NY = 22:00 UTC
    k = claves(_t("2024-03-05 21:59", "2024-03-05 22:00"), "D1")
    assert k[1] == k[0] + 1


def test_d1_empieza_a_las_17_de_nueva_york_en_verano():
    # 2 de julio de 2024: Nueva York en UTC-4 → 17:00 NY = 21:00 UTC
    k = claves(_t("2024-07-02 20:59", "2024-07-02 21:00", "2024-07-02 21:59"), "D1")
    assert k[1] == k[0] + 1 and k[2] == k[1]


def test_h4_empieza_a_las_17_21_y_01_de_nueva_york():
    # invierno: 17:00 NY = 22:00 UTC, 21:00 NY = 02:00 UTC, 01:00 NY = 06:00 UTC
    k = claves(_t("2024-03-05 21:59", "2024-03-05 22:00", "2024-03-06 01:59",
                  "2024-03-06 02:00", "2024-03-06 06:00"), "H4")
    assert list(np.diff(k)) == [1, 0, 1, 1]


def test_claves_nunca_decrecen_en_los_cambios_de_hora():
    for inicio, fin in (("2024-03-09", "2024-03-12"), ("2024-11-02", "2024-11-05")):
        t = pd.date_range(inicio, fin, freq="1min", tz="UTC")
        for tf in ("H4", "D1"):
            assert np.all(np.diff(claves(t, tf)) >= 0)


def test_clave_de_un_instante():
    assert clave_de(pd.Timestamp("2024-03-05 10:07", tz="UTC"), "M5") == claves(_t("2024-03-05 10:05"), "M5")[0]


def test_agregar_m5():
    t = pd.date_range("2024-03-05 10:00", periods=10, freq="1min", tz="UTC")
    m1 = pd.DataFrame({"open": np.arange(10.0) + 1, "high": np.arange(10.0) + 2, "low": np.arange(10.0),
                       "close": np.arange(10.0) + 1.5, "volume": np.ones(10)},
                      index=pd.DatetimeIndex(t, name="tiempo"))
    v = agregar(m1, "M5")
    assert list(v.index) == [t[0], t[5]]
    assert v.iloc[0].tolist() == [1.0, 6.0, 0.0, 5.5, 5.0]
    assert v.iloc[1].tolist() == [6.0, 11.0, 5.0, 10.5, 5.0]
    assert v.index.name == "tiempo"


def test_agregar_m1_devuelve_una_copia():
    from sinteticos import m1_sintetico
    m1 = m1_sintetico(hasta="2019-01-03")
    v = agregar(m1, "M1")
    pd.testing.assert_frame_equal(v, m1)
    assert v is not m1
