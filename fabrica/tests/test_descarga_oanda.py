import io
import urllib.error

import pandas as pd
import pytest

from fabrica.descarga import oanda


def _vela(tiempo: str, c: float, completa: bool = True) -> dict:
    return {"complete": completa, "volume": 7, "time": tiempo,
            "bid": {"o": str(c - 0.5), "h": str(c + 1), "l": str(c - 1), "c": str(c)}}


def test_url_de_la_primera_peticion_y_de_las_siguientes():
    primera = oanda.url_velas("XAU_USD", pd.Timestamp("2018-01-01", tz="UTC"), primera=True)
    siguiente = oanda.url_velas("XAU_USD", pd.Timestamp("2018-01-05 10:00", tz="UTC"), primera=False)
    assert primera.startswith("https://api-fxpractice.oanda.com/v3/instruments/XAU_USD/candles?")
    for trozo in ("price=B", "granularity=M1", "count=5000", "from=2018-01-01T00%3A00%3A00Z"):
        assert trozo in primera
    assert "includeFirst" not in primera
    assert "includeFirst=false" in siguiente


def test_leer_velas_se_queda_solo_con_las_completas():
    df = oanda.leer_velas({"candles": [
        _vela("2018-01-02T00:00:00.000000000Z", 1300.0),
        _vela("2018-01-02T00:01:00.000000000Z", 1301.0, completa=False),
    ]})
    assert len(df) == 1
    assert df.index[0] == pd.Timestamp("2018-01-02 00:00", tz="UTC")
    assert df.index.name == "tiempo"
    assert df.iloc[0].tolist() == [1299.5, 1301.0, 1299.0, 1300.0, 7.0]
    assert list(df.columns) == ["open", "high", "low", "close", "volume"]


def test_descargar_mes_pide_por_paginas_hasta_acabar_el_mes(monkeypatch):
    paginas = [
        {"candles": [_vela("2018-01-31T23:58:00.000000000Z", 1.0), _vela("2018-01-31T23:59:00.000000000Z", 2.0)]},
        {"candles": [_vela("2018-02-01T00:00:00.000000000Z", 3.0), _vela("2018-02-01T00:01:00.000000000Z", 4.0)]},
    ]
    pedidas = []

    def pedir(url):
        pedidas.append(url)
        return paginas[len(pedidas) - 1]

    monkeypatch.setattr(oanda, "POR_PETICION", 2)
    monkeypatch.setattr(oanda, "_pedir", pedir)
    df = oanda.descargar_mes("XAU_USD", "2018-01")
    assert list(df["close"]) == [1.0, 2.0]          # lo de febrero se descarta
    assert len(pedidas) == 2
    assert "includeFirst=false" in pedidas[1] and "2018-01-31T23%3A59%3A00Z" in pedidas[1]


def test_mes_sin_velas_devuelve_vacio(monkeypatch):
    monkeypatch.setattr(oanda, "_pedir", lambda url: {"candles": []})
    df = oanda.descargar_mes("XAU_USD", "2018-01")
    assert df.empty and list(df.columns) == ["open", "high", "low", "close", "volume"]


def test_sin_token_explica_que_hacer(monkeypatch, tmp_path):
    monkeypatch.setattr(oanda, "RUTA_TOKEN", tmp_path / "no-existe.txt")
    with pytest.raises(RuntimeError, match="oanda-token.txt"):
        oanda.token()


def test_reintenta_si_oanda_limita(monkeypatch):
    llamadas, esperas = [], []

    def abrir(peticion, timeout):
        llamadas.append(peticion)
        if len(llamadas) == 1:
            raise urllib.error.HTTPError(peticion.full_url, 429, "Too Many Requests", {}, io.BytesIO(b""))
        return io.BytesIO(b'{"candles": []}')

    monkeypatch.setattr(oanda, "token", lambda: "clave-de-prueba")
    monkeypatch.setattr(oanda.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(oanda.time, "sleep", esperas.append)
    assert oanda._pedir("https://ejemplo") == {"candles": []}
    assert esperas == [2]
    assert llamadas[0].get_header("Authorization") == "Bearer clave-de-prueba"


def test_otros_errores_se_explican_sin_reintentar(monkeypatch):
    def abrir(peticion, timeout):
        raise urllib.error.HTTPError(peticion.full_url, 401, "Unauthorized", {},
                                     io.BytesIO(b'{"errorMessage": "Insufficient authorization"}'))

    monkeypatch.setattr(oanda, "token", lambda: "mala")
    monkeypatch.setattr(oanda.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(oanda.time, "sleep", lambda s: pytest.fail("no debe esperar"))
    with pytest.raises(RuntimeError, match="Insufficient authorization"):
        oanda._pedir("https://ejemplo")
