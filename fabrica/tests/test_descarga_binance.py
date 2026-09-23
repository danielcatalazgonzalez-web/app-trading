import hashlib
import io
import zipfile

import pandas as pd
import pytest

from fabrica.descarga import binance

FILAS_MS = (
    b"1577836800000,7195.24,7196.25,7183.14,7186.68,51.64,1577836859999,371099.4,493,19.1,137000.0,0\n"
    b"1577836860000,7187.67,7188.06,7182.44,7184.03,7.24,1577836919999,52050.9,135,2.0,14620.0,0\n"
)
FILAS_US = (
    b"1735689600000000,93576.0,93610.93,93537.5,93610.93,8.21,1735689659999999,768000.0,1313,3.1,290000.0,0\n"
)


def test_url_del_mes():
    assert binance.url_mes("BTCUSDT", "2020-01") == (
        "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2020-01.zip"
    )


def test_lee_tiempos_en_milisegundos():
    df = binance.leer_csv_binance(FILAS_MS)
    assert df.index[0] == pd.Timestamp("2020-01-01 00:00", tz="UTC")
    assert df.index.name == "tiempo"
    assert df.iloc[0].tolist() == [7195.24, 7196.25, 7183.14, 7186.68, 51.64]
    assert list(df.columns) == ["open", "high", "low", "close", "volume"]


def test_lee_tiempos_en_microsegundos_desde_2025():
    df = binance.leer_csv_binance(FILAS_US)
    assert df.index[0] == pd.Timestamp("2025-01-01 00:00", tz="UTC")


def test_ignora_la_cabecera_si_la_hay():
    cabecera = b"open_time,open,high,low,close,volume,close_time,quote_volume,count,taker_buy_volume,taker_buy_quote_volume,ignore\n"
    df = binance.leer_csv_binance(cabecera + FILAS_MS)
    assert len(df) == 2
    assert df.index[1] == pd.Timestamp("2020-01-01 00:01", tz="UTC")


def _zip(contenido: bytes) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("BTCUSDT-1m-2020-01.csv", contenido)
    return buffer.getvalue()


def test_descargar_mes_comprueba_el_checksum(monkeypatch):
    datos = _zip(FILAS_MS)
    suma = hashlib.sha256(datos).hexdigest()
    respuestas = {
        binance.url_mes("BTCUSDT", "2020-01"): datos,
        binance.url_mes("BTCUSDT", "2020-01") + ".CHECKSUM": f"{suma}  BTCUSDT-1m-2020-01.zip".encode(),
    }
    monkeypatch.setattr(binance, "_bajar", lambda url: respuestas[url])
    assert len(binance.descargar_mes("BTCUSDT", "2020-01")) == 2


def test_descargar_mes_rechaza_un_checksum_incorrecto(monkeypatch):
    datos = _zip(FILAS_MS)
    respuestas = {
        binance.url_mes("BTCUSDT", "2020-01"): datos,
        binance.url_mes("BTCUSDT", "2020-01") + ".CHECKSUM": b"0" * 64 + b"  x.zip",
    }
    monkeypatch.setattr(binance, "_bajar", lambda url: respuestas[url])
    with pytest.raises(ValueError, match="Checksum"):
        binance.descargar_mes("BTCUSDT", "2020-01")
