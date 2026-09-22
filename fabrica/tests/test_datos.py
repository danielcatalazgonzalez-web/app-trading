import pandas as pd
import pytest

from fabrica import datos


def _un_minuto(mes: str) -> pd.DataFrame:
    t = pd.DatetimeIndex([pd.Timestamp(f"{mes}-01 00:00", tz="UTC")], name="tiempo")
    return pd.DataFrame({"open": [1.0], "high": [2.0], "low": [0.5], "close": [1.5], "volume": [1.0]}, index=t)


def test_meses():
    assert datos.meses("2019-11", "2020-02") == ["2019-11", "2019-12", "2020-01", "2020-02"]


def test_descargar_guarda_un_fichero_por_mes_y_no_repite(monkeypatch, tmp_path):
    llamadas = []

    def falso(simbolo, mes):
        llamadas.append((simbolo, mes))
        return _un_minuto(mes)

    monkeypatch.setattr(datos.binance, "descargar_mes", falso)
    assert datos.descargar("btcusd", "2020-01", "2020-03", tmp_path) == ["2020-01", "2020-02", "2020-03"]
    assert datos.descargar("btcusd", "2020-01", "2020-03", tmp_path) == []
    assert llamadas[0] == ("BTCUSDT", "2020-01") and len(llamadas) == 3
    assert len(datos.cargar_m1("btcusd", tmp_path)) == 3


def test_el_oro_se_descarga_de_histdata(monkeypatch, tmp_path):
    pedidos = []
    monkeypatch.setattr(datos.histdata, "descargar_mes", lambda simbolo, mes: pedidos.append(simbolo) or _un_minuto(mes))
    datos.descargar("xauusd", "2020-01", "2020-01", tmp_path)
    assert pedidos == ["XAUUSD"]


def test_descarga_fallida_no_deja_ficheros_a_medias(monkeypatch, tmp_path):
    def falla(simbolo, mes):
        raise RuntimeError("sin conexión")

    monkeypatch.setattr(datos.binance, "descargar_mes", falla)
    with pytest.raises(RuntimeError):
        datos.descargar("btcusd", "2020-01", "2020-01", tmp_path)
    assert list((tmp_path / "btcusd").glob("*")) == []


def test_validar_ordena_quita_duplicados_y_velas_imposibles():
    t = pd.DatetimeIndex(["2020-01-01 00:02", "2020-01-01 00:00", "2020-01-01 00:00", "2020-01-01 00:01"],
                         tz="UTC", name="tiempo")
    df = pd.DataFrame({"open": [1.0, 1.0, 9.0, 1.0], "high": [2.0, 2.0, 9.0, 0.5],
                       "low": [0.5, 0.5, 9.0, 0.4], "close": [1.5, 1.5, 9.0, 0.45],
                       "volume": [1.0, 1.0, 1.0, 1.0]}, index=t)
    buenas, descartadas = datos.validar(df)
    # 00:00 duplicada (se queda la primera); 00:01 es imposible (high < open)
    assert list(buenas.index) == [pd.Timestamp("2020-01-01 00:00", tz="UTC"), pd.Timestamp("2020-01-01 00:02", tz="UTC")]
    assert descartadas == 1


def test_cargar_sin_datos_explica_que_hacer(tmp_path):
    with pytest.raises(FileNotFoundError, match="fabrica descargar"):
        datos.cargar_m1("btcusd", tmp_path)
