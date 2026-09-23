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


def _minutos(*minutos: int) -> pd.DatetimeIndex:
    return pd.DatetimeIndex([pd.Timestamp(f"2023-03-01 00:{m:02d}", tz="UTC") for m in minutos], name="tiempo")


def test_rellenar_anade_solo_los_minutos_que_faltan_y_sin_volumen(monkeypatch, tmp_path):
    guardadas = pd.DataFrame({"open": [1.0, 1.0], "high": [2.0, 2.0], "low": [0.5, 0.5],
                              "close": [1.5, 1.5], "volume": [0.0, 0.0]}, index=_minutos(0, 2))
    (tmp_path / "xauusd").mkdir()
    guardadas.to_parquet(tmp_path / "xauusd" / "2023-03.parquet")
    otra_fuente = pd.DataFrame({"open": [9.0] * 3, "high": [9.5] * 3, "low": [8.0] * 3,
                                "close": [9.0] * 3, "volume": [7.0] * 3}, index=_minutos(0, 1, 2))
    pedidos = []
    monkeypatch.setattr(datos.dukascopy, "descargar_mes",
                        lambda simbolo, mes: pedidos.append((simbolo, mes)) or otra_fuente)
    assert datos.rellenar("xauusd", "2023-03", "2023-03", tmp_path) == {"2023-03": 1}
    df = pd.read_parquet(tmp_path / "xauusd" / "2023-03.parquet")
    assert list(df.index) == list(_minutos(0, 1, 2))
    assert list(df["close"]) == [1.5, 9.0, 1.5]      # lo que ya había no se toca
    assert list(df["volume"]) == [0.0, 0.0, 0.0]     # HistData no trae volumen: el relleno tampoco
    assert pedidos == [("xauusd", "2023-03")]
    assert datos.rellenar("xauusd", "2023-03", "2023-03", tmp_path) == {"2023-03": 0}


def test_rellenar_un_mes_sin_descargar_explica_que_hacer(tmp_path):
    with pytest.raises(FileNotFoundError, match="descargar"):
        datos.rellenar("xauusd", "2023-03", "2023-03", tmp_path)


def test_orden_rellenar(monkeypatch, tmp_path, capsys):
    from fabrica import cli
    llamadas = []
    monkeypatch.setattr(cli, "rellenar", lambda activo, desde, hasta, carpeta: llamadas.append(
        (activo, desde, hasta, carpeta)) or {"2023-02": 5, "2023-03": 0})
    cli.main(["rellenar", "--activos", "xauusd", "--desde", "2023-02", "--hasta", "2023-03", "--datos", str(tmp_path)])
    assert llamadas == [("xauusd", "2023-02", "2023-03", tmp_path)]
    assert "xauusd: 5 velas añadidas" in capsys.readouterr().out
