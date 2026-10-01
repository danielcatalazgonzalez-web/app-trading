import pandas as pd

from fabrica.horario import huecos_locales


def test_huecos_locales_en_la_hora_del_mercado():
    # dos días de julio de 2025 con todas las velas menos las de 21:00 a 22:00 UTC del lunes (17:00-18:00 en Nueva York)
    minutos = pd.date_range("2025-07-14 00:00", "2025-07-15 23:59", freq="min", tz="UTC")
    indice = minutos[~((minutos >= "2025-07-14 21:00") & (minutos < "2025-07-14 22:00"))]
    huecos = huecos_locales(indice, "America/New_York", "2025-07-14", "2025-07-15")
    assert [(a.strftime("%H:%M"), b.strftime("%H:%M")) for a, b in huecos] == [("17:00", "18:00")]


def test_los_huecos_cortos_no_cuentan():
    minutos = pd.date_range("2025-01-13 00:00", "2025-01-13 23:59", freq="min", tz="UTC")
    indice = minutos[~((minutos >= "2025-01-13 10:00") & (minutos < "2025-01-13 10:20"))]   # 20 minutos
    assert huecos_locales(indice, "Europe/Berlin", "2025-01-13", "2025-01-14") == []
