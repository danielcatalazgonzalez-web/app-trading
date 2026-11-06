import gzip
import json
import re

import pandas as pd

import pytest

from fabrica.config import Activo
from fabrica.exportar import (ALFABETO, DIA_FIJO, ESCALA_MAX, ESCALA_MIN, a_filas, bases_volumen, documento_antes,
                              documento_despues, entrada_catalogo, escala_de, escribir_json_gz, id_estable)
from fabrica.modelo import SetupFinal
from fabrica.resultado import Resultado

ACTIVO = Activo("prueba", "Prueba", "metales", "dukascopy", "prueba", "$", 1.0, 2, 0.3)
MOMENTO = pd.Timestamp("2019-03-05 10:05", tz="UTC")


def _velas():
    t = pd.DatetimeIndex(["2019-03-05 10:03", "2019-03-05 10:04"], tz="UTC", name="tiempo")
    return pd.DataFrame({"open": [99.0, 101.0], "high": [100.5, 102.5], "low": [98.75, 99.25],
                         "close": [101.0, 100.0], "volume": [0.123456, 1.0]}, index=t)


def _setup():
    fin = MOMENTO + pd.Timedelta(minutes=30)
    return SetupFinal("abc", "prueba", "intradia", "rebote_rsi", 1, MOMENTO, 100.0, 2.0, 2.4, 1.2,
                      Resultado(1.05, "objetivo", fin, 30), Resultado(-1.15, "stop", fin, 30),
                      {"tendencia": "alcista", "volatilidad": "normal", "sesion": "londres",
                       "dificultad": "facil", "puntos_dificultad": 0, "indicadores": ["RSI"]})


def test_id_estable_depende_del_setup_y_del_secreto():
    a = id_estable(b"secreto", "xauusd", "intradia", "rebote_rsi", "2024-03-05T10:05:00+00:00")
    assert len(a) == 12 and set(a) <= set(ALFABETO)
    assert a == id_estable(b"secreto", "xauusd", "intradia", "rebote_rsi", "2024-03-05T10:05:00+00:00")
    assert a != id_estable(b"otro", "xauusd", "intradia", "rebote_rsi", "2024-03-05T10:05:00+00:00")
    assert a != id_estable(b"secreto", "xauusd", "intradia", "rebote_rsi", "2024-03-05T10:10:00+00:00")


def test_a_filas_relativas_al_momento_a_la_entrada_y_al_volumen_medio():
    filas = a_filas(_velas(), MOMENTO, 100.0, ACTIVO, 1.0, 0.561728)
    # el volumen, relativo a la media de las velas del «antes» (auditoría del 2026-11-04, §3.2.3): el real, con 4
    # decimales, bastaba para encontrar la vela en los datos públicos de Binance
    assert filas == [[-120, -1.0, 0.5, -1.25, 1.0, 0.22], [-60, 1.0, 2.5, -0.75, 0.0, 1.78]]
    assert a_filas(_velas(), MOMENTO, 100.0, ACTIVO, 1.0, 0.0)[0][5] == 0.0   # sin volumen (HistData), cero


def test_bases_volumen_es_la_media_de_cada_temporalidad():
    assert bases_volumen({"M1": _velas()}) == {"M1": pytest.approx(0.561728)}


def test_documento_antes_sin_resultados_ni_fechas():
    doc = documento_antes(_setup(), {"M1": _velas()}, ACTIVO)
    assert doc["direccion"] == "compra" and doc["stop"] == 2.0 and doc["objetivo"] == 2.4
    assert not {"compra", "venta", "r", "toca", "momento", "entrada"} & set(doc)
    texto = json.dumps(doc)
    assert not re.search(r"\d{4}-\d{2}-\d{2}", texto)
    assert "100.0" not in texto   # el precio real de entrada no aparece


def test_documento_antes_con_el_dia_fijo_y_las_velas_de_una_hora_en_punto():
    # el día, fijo (auditoría del 2026-11-04, §3.2.3): mover días enteros no descuadra ninguna vela. La hora no se
    # redondea: con la hora en punto y las velas a su distancia real, las de 1 h se pintaban a «:55» (revisión final)
    h1 = pd.DataFrame({"open": [99.0], "high": [100.5], "low": [98.75], "close": [101.0], "volume": [1.0]},
                      index=pd.DatetimeIndex([MOMENTO.floor("h") - pd.Timedelta(hours=1)], tz="UTC", name="tiempo"))
    doc = documento_antes(_setup(), {"H1": h1}, ACTIVO)   # un setup de las 10:05 y su vela de 1 h de las 9:00
    assert doc["dia_semana"] == DIA_FIJO
    h, m = map(int, doc["hora_utc"].split(":"))
    pintada = h * 3600 + m * 60 + doc["velas"]["H1"][0][0]   # donde la pinta la app: la hora del setup + su desfase
    assert pintada % 3600 == 0


def test_la_escala_de_cada_setup_es_fija_secreta_y_acotada():
    a = escala_de(b"secreto", "abcdefghjkmn")
    assert a == escala_de(b"secreto", "abcdefghjkmn")
    assert a != escala_de(b"otro", "abcdefghjkmn")
    escalas = [escala_de(b"secreto", f"setup{i:07d}") for i in range(500)]
    assert all(ESCALA_MIN <= e <= ESCALA_MAX for e in escalas)
    assert min(escalas) < 0.85 and max(escalas) > 1.2   # se reparte por todo el intervalo


def test_los_precios_y_las_distancias_van_escalados_y_la_r_no():
    doc = documento_antes(_setup(), {"M1": _velas()}, ACTIVO, 1.1)
    assert doc["stop"] == 2.2 and doc["objetivo"] == 2.64   # 2,0 y 2,4 por 1,1: el ratio no cambia
    assert doc["velas"]["M1"][0][1:5] == [-1.1, 0.55, -1.38, 1.1]
    despues = documento_despues(_setup(), {"M1": _velas()}, ACTIVO, 1.1, {"M1": 0.561728})
    assert despues["velas"]["M1"][1][1:6] == [1.1, 2.75, -0.82, 0.0, 1.78]
    assert despues["compra"]["r"] == 1.05 and despues["venta"]["r"] == -1.15


def test_documento_despues_trae_los_dos_resultados():
    doc = documento_despues(_setup(), {"M1": _velas()}, ACTIVO)
    assert doc["compra"] == {"r": 1.05, "toca": "objetivo", "minutos": 30}
    assert doc["venta"] == {"r": -1.15, "toca": "stop", "minutos": 30}


def test_entrada_catalogo():
    assert entrada_catalogo(_setup()) == {
        "id": "abc", "estrategia": "rebote_rsi", "direccion": "compra",
        "etiquetas": _setup().etiquetas,
    }


def test_escribir_json_gz_es_reproducible(tmp_path):
    a = escribir_json_gz(tmp_path / "a" / "x.json.gz", {"b": 1, "a": [1.5]})
    escribir_json_gz(tmp_path / "b" / "x.json.gz", {"b": 1, "a": [1.5]})
    assert a > 0
    assert (tmp_path / "a" / "x.json.gz").read_bytes() == (tmp_path / "b" / "x.json.gz").read_bytes()
    assert json.loads(gzip.decompress((tmp_path / "a" / "x.json.gz").read_bytes())) == {"b": 1, "a": [1.5]}
