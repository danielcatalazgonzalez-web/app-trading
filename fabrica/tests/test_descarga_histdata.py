import io
import urllib.error
import zipfile

import pandas as pd
import pytest

from fabrica.descarga import histdata


def _zip(*lineas: str) -> bytes:
    """Un zip como los de HistData: el CSV con las velas y un informe de texto."""
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, "w") as z:
        z.writestr("DAT_ASCII_XAUUSD_M1_2024.csv", "\n".join(lineas) + "\n")
        z.writestr("DAT_ASCII_XAUUSD_M1_2024.txt", "HistData.com (c) 2012")
    return salida.getvalue()


def test_leer_zip_pasa_la_hora_de_nueva_york_a_utc():
    df = histdata.leer_zip(_zip(
        "20240110 180000;2030.100000;2031.000000;2029.500000;2030.500000;0",   # invierno: NY = UTC-5
        "20240710 180000;2370.100000;2371.000000;2369.500000;2370.500000;0",   # verano: NY = UTC-4
    ))
    assert list(df.index) == [pd.Timestamp("2024-01-10 23:00", tz="UTC"), pd.Timestamp("2024-07-10 22:00", tz="UTC")]
    assert df.index.name == "tiempo"
    assert list(df.columns) == ["open", "high", "low", "close", "volume"]
    assert df.iloc[0].tolist() == [2030.1, 2031.0, 2029.5, 2030.5, 0.0]
    assert (df.dtypes == "float64").all()


def test_desde_2019_el_reloj_cambia_de_hora_con_el_calendario_europeo():
    # En las semanas en que EE. UU. ya cambió de hora y Europa aún no (o al revés en otoño),
    # HistData sigue en UTC-5 desde 2019; hasta 2018 seguía la hora de Nueva York.
    df = histdata.leer_zip(_zip(
        "20180315 050000;1;2;0.5;1.5;0",   # 2018, EE. UU. en verano: Nueva York = UTC-4
        "20240315 050000;1;2;0.5;1.6;0",   # 2024, entre el cambio de EE. UU. (10 mar) y el europeo (31 mar)
        "20240410 050000;1;2;0.5;1.7;0",   # los dos en verano: UTC-4
        "20241030 050000;1;2;0.5;1.8;0",   # entre el cambio europeo (27 oct) y el de EE. UU. (3 nov)
    ))
    assert list(df.index) == [pd.Timestamp("2018-03-15 09:00", tz="UTC"), pd.Timestamp("2024-03-15 10:00", tz="UTC"),
                              pd.Timestamp("2024-04-10 09:00", tz="UTC"), pd.Timestamp("2024-10-30 10:00", tz="UTC")]


def test_un_mes_utc_empieza_la_tarde_anterior_en_nueva_york():
    assert histdata.periodos_locales("2026-03") == [(2026, 2), (2026, 3)]
    assert histdata.periodos_locales("2018-01") == [(2017, 12), (2018, 1)]


def test_descargar_mes_junta_los_ficheros_y_recorta_el_mes_utc(monkeypatch, tmp_path):
    ficheros = {
        (2024, 1): _zip("20240131 190000;1;2;0.5;1.5;0",     # = 1 feb 00:00 UTC → febrero
                        "20240131 185900;1;2;0.5;1.4;0"),    # = 31 ene 23:59 UTC → fuera
        (2024, 2): _zip("20240229 185900;1;2;0.5;1.6;0",     # = 29 feb 23:59 UTC → febrero
                        "20240229 190000;1;2;0.5;1.7;0"),    # = 1 mar 00:00 UTC → fuera
    }
    rutas = {}
    for (anio, mes), contenido in ficheros.items():
        rutas[(anio, mes)] = tmp_path / f"{anio}-{mes}.zip"
        rutas[(anio, mes)].write_bytes(contenido)
    monkeypatch.setattr(histdata, "fichero", lambda par, anio, mes: rutas[(anio, mes)])
    df = histdata.descargar_mes("XAUUSD", "2024-02")
    assert list(df["close"]) == [1.5, 1.6]


def test_el_mismo_fichero_anual_no_duplica_velas(monkeypatch, tmp_path):
    ruta = tmp_path / "anual.zip"
    ruta.write_bytes(_zip("20240301 180000;1;2;0.5;1.5;0"))
    monkeypatch.setattr(histdata, "fichero", lambda par, anio, mes: ruta)
    assert len(histdata.descargar_mes("XAUUSD", "2024-03")) == 1


def test_mes_que_histdata_aun_no_ha_publicado_da_error(monkeypatch):
    # si se guardara vacío, «descargar» no lo volvería a pedir nunca
    monkeypatch.setattr(histdata, "fichero", lambda par, anio, mes: None)
    with pytest.raises(RuntimeError, match="todavía no tiene XAUUSD 2024-03"):
        histdata.descargar_mes("XAUUSD", "2024-03")


def test_si_falta_solo_el_mes_anterior_sigue(monkeypatch, tmp_path):
    ruta = tmp_path / "2018-01.zip"
    ruta.write_bytes(_zip("20180102 180000;1;2;0.5;1.5;0"))
    monkeypatch.setattr(histdata, "fichero", lambda par, anio, mes: ruta if (anio, mes) == (2018, 1) else None)
    assert len(histdata.descargar_mes("XAUUSD", "2018-01")) == 1


def test_usa_el_fichero_anual_y_si_no_hay_el_mensual_y_lo_guarda(monkeypatch, tmp_path):
    bajados = []
    monkeypatch.setattr(histdata, "CACHE", tmp_path)
    monkeypatch.setattr(histdata.time, "sleep", lambda s: None)
    monkeypatch.setattr(histdata, "_token", lambda par, anio, mes: "" if mes is None else "tk-mes")
    monkeypatch.setattr(histdata, "_bajar", lambda par, anio, mes, tk: bajados.append((anio, mes, tk)) or b"PK-zip")
    ruta = histdata.fichero("XAUUSD", 2026, 3)
    assert ruta == tmp_path / "xauusd_2026-03.zip" and ruta.read_bytes() == b"PK-zip"
    assert bajados == [(2026, 3, "tk-mes")]
    monkeypatch.setattr(histdata, "_token", lambda par, anio, mes: pytest.fail("ya estaba guardado"))
    assert histdata.fichero("XAUUSD", 2026, 3) == ruta


def test_el_fichero_anual_guardado_sirve_para_todos_sus_meses(monkeypatch, tmp_path):
    (tmp_path / "eurusd_2019.zip").write_bytes(b"PK-anual")
    monkeypatch.setattr(histdata, "CACHE", tmp_path)
    monkeypatch.setattr(histdata, "_token", lambda par, anio, mes: pytest.fail("no debe ir a internet"))
    assert histdata.fichero("EURUSD", 2019, 7) == tmp_path / "eurusd_2019.zip"


def test_periodo_sin_datos_en_histdata(monkeypatch, tmp_path):
    monkeypatch.setattr(histdata, "CACHE", tmp_path)
    monkeypatch.setattr(histdata.time, "sleep", lambda s: None)
    monkeypatch.setattr(histdata, "_token", lambda par, anio, mes: "")
    assert histdata.fichero("XAUUSD", 2030, 1) is None


def test_token_de_la_pagina(monkeypatch):
    pedidas = []
    html = b'<input type="hidden" name="tk" id="tk" value="535925a16e70b4f0" />'
    monkeypatch.setattr(histdata, "_pedir", lambda peticion: pedidas.append(peticion.full_url) or html)
    assert histdata._token("XAUUSD", 2024, None) == "535925a16e70b4f0"
    assert histdata._token("XAUUSD", 2026, 3) == "535925a16e70b4f0"
    assert pedidas == [
        "https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/xauusd/2024",
        "https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/xauusd/2026/3",
    ]
    monkeypatch.setattr(histdata, "_pedir", lambda peticion: b'name="tk" id="tk" value=""')
    assert histdata._token("XAUUSD", 2026, None) == ""


def test_bajar_manda_el_formulario_de_histdata(monkeypatch):
    enviadas = []
    monkeypatch.setattr(histdata, "_pedir", lambda peticion: enviadas.append(peticion) or b"PK\x03\x04resto")
    assert histdata._bajar("XAUUSD", 2026, 3, "tk1") == b"PK\x03\x04resto"
    peticion = enviadas[0]
    assert peticion.full_url == "https://www.histdata.com/get.php"
    assert peticion.data == b"tk=tk1&date=2026&datemonth=202603&platform=ASCII&timeframe=M1&fxpair=XAUUSD"
    assert peticion.get_header("Referer").endswith("/1-minute-bar-quotes/xauusd/2026/3")


def test_si_no_devuelve_un_zip_avisa(monkeypatch):
    monkeypatch.setattr(histdata, "_pedir", lambda peticion: b"<html>error</html>")
    with pytest.raises(RuntimeError, match="zip"):
        histdata._bajar("XAUUSD", 2024, None, "tk1")


def test_reintenta_si_histdata_falla_un_momento(monkeypatch):
    llamadas, esperas = [], []

    def abrir(peticion, timeout):
        llamadas.append(peticion)
        if len(llamadas) == 1:
            raise urllib.error.HTTPError(peticion.full_url, 503, "Service Unavailable", {}, io.BytesIO(b""))
        return io.BytesIO(b"ok")

    monkeypatch.setattr(histdata.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(histdata.time, "sleep", esperas.append)
    assert histdata._pedir(histdata.urllib.request.Request("https://ejemplo")) == b"ok"
    assert len(llamadas) == 2 and len(esperas) == 1


def test_un_error_404_no_se_reintenta(monkeypatch):
    def abrir(peticion, timeout):
        raise urllib.error.HTTPError(peticion.full_url, 404, "Not Found", {}, io.BytesIO(b"no"))

    monkeypatch.setattr(histdata.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(histdata.time, "sleep", lambda s: pytest.fail("no debe esperar"))
    with pytest.raises(RuntimeError, match="404"):
        histdata._pedir(histdata.urllib.request.Request("https://ejemplo"))
