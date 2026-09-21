import gzip
import json
import re

import pandas as pd

from fabrica.config import Activo
from fabrica.exportar import (ALFABETO, a_filas, documento_antes, documento_despues, entrada_catalogo,
                              escribir_json_gz, id_estable)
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


def test_a_filas_relativas_al_momento_y_a_la_entrada():
    filas = a_filas(_velas(), MOMENTO, 100.0, ACTIVO)
    assert filas == [[-120, -1.0, 0.5, -1.25, 1.0, 0.1235], [-60, 1.0, 2.5, -0.75, 0.0, 1.0]]


def test_documento_antes_sin_resultados_ni_fechas():
    doc = documento_antes(_setup(), {"M1": _velas()}, ACTIVO)
    assert doc["direccion"] == "compra" and doc["stop"] == 2.0 and doc["objetivo"] == 2.4
    assert doc["dia_semana"] == 1 and doc["hora_utc"] == "10:05"
    assert not {"compra", "venta", "r", "toca", "momento", "entrada"} & set(doc)
    texto = json.dumps(doc)
    assert not re.search(r"\d{4}-\d{2}-\d{2}", texto)
    assert "100.0" not in texto   # el precio real de entrada no aparece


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
