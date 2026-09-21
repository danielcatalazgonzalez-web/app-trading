import subprocess
from pathlib import Path

import pandas as pd
import pytest

from fabrica.descarga import dukascopy

CSV = (
    "timestamp,open,high,low,close,volume\n"
    "1706745540000,2039.1,2039.5,2038.9,2039.2,0.0123\n"   # 2024-01-31 23:59 UTC
    "1706745600000,2039.2,2039.6,2039.0,2039.4,0.0100\n"   # 2024-02-01 00:00 UTC
)


def test_comando(monkeypatch, tmp_path):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "C:/node/node.exe")
    cmd = dukascopy.comando("xauusd", "2024-01-01", "2024-02-01", tmp_path, "velas")
    assert cmd[0] == "C:/node/node.exe"
    assert cmd[1].endswith("index.js")
    for opcion, valor in (("-i", "xauusd"), ("-from", "2024-01-01"), ("-to", "2024-02-01"),
                          ("-t", "m1"), ("-p", "bid"), ("-f", "csv"), ("-fn", "velas")):
        assert cmd[cmd.index(opcion) + 1] == valor
    assert "-v" in cmd


def test_leer_csv(tmp_path):
    ruta = tmp_path / "velas.csv"
    ruta.write_text(CSV)
    df = dukascopy.leer_csv_dukascopy(ruta)
    assert df.index[0] == pd.Timestamp("2024-01-31 23:59", tz="UTC")
    assert df.index.name == "tiempo"
    assert df.iloc[0].tolist() == [2039.1, 2039.5, 2038.9, 2039.2, 0.0123]


def test_leer_csv_con_columnas_inesperadas_da_error_claro(tmp_path):
    ruta = tmp_path / "velas.csv"
    ruta.write_text("a,b\n1,2\n")
    with pytest.raises(ValueError, match="Columnas inesperadas"):
        dukascopy.leer_csv_dukascopy(ruta)


def _falso_run(cmd, **kwargs):
    carpeta = Path(cmd[cmd.index("-dir") + 1])
    nombre = cmd[cmd.index("-fn") + 1]
    (carpeta / f"{nombre}.csv").write_text(CSV)
    return subprocess.CompletedProcess(cmd, 0, "", "")


def test_descargar_mes_se_queda_solo_con_ese_mes(monkeypatch):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", _falso_run)
    df = dukascopy.descargar_mes("xauusd", "2024-01")
    assert len(df) == 1
    assert df.index[0] == pd.Timestamp("2024-01-31 23:59", tz="UTC")


def test_mes_sin_fichero_devuelve_vacio(monkeypatch):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run",
                        lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0, "", ""))
    df = dukascopy.descargar_mes("xauusd", "2024-01")
    assert df.empty and list(df.columns) == ["open", "high", "low", "close", "volume"]


def test_comando_descarga_despacio_y_con_cache(monkeypatch, tmp_path):
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    cmd = dukascopy.comando("xauusd", "2024-01-01", "2024-02-01", tmp_path, "velas")
    assert cmd[cmd.index("-bs") + 1] == "1"      # una petición cada vez...
    assert cmd[cmd.index("-bp") + 1] == "3000"   # ...cada 3 segundos: más rápido provoca bloqueos 429
    assert "-ch" in cmd
    assert cmd[cmd.index("-chpath") + 1].endswith("cache-dukascopy")
    assert "-s" not in cmd   # en silencio no se ve el motivo de los errores


LIMITADO = "Something went wrong:\n > Request failed with status 429\n"


def test_reintenta_tras_un_429(monkeypatch):
    llamadas, esperas = [], []

    def run(cmd, **kwargs):
        llamadas.append(cmd)
        if len(llamadas) == 1:
            raise subprocess.CalledProcessError(1, cmd, LIMITADO, "")
        return _falso_run(cmd)

    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", run)
    monkeypatch.setattr(dukascopy.time, "sleep", esperas.append)
    assert len(dukascopy.descargar_mes("xauusd", "2024-01")) == 1
    assert esperas == [60]


def test_se_rinde_tras_varios_429(monkeypatch):
    esperas = []

    def run(cmd, **kwargs):
        raise subprocess.CalledProcessError(1, cmd, LIMITADO, "")

    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", run)
    monkeypatch.setattr(dukascopy.time, "sleep", esperas.append)
    with pytest.raises(RuntimeError, match="429"):
        dukascopy.descargar_mes("xauusd", "2024-01")
    assert esperas == [60, 120, 240, 480, 960]


def test_error_en_la_salida_normal_se_explica(monkeypatch):
    def falla(cmd, **kwargs):
        raise subprocess.CalledProcessError(1, cmd, "Something went wrong:\n > instrument not found", "")
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", falla)
    monkeypatch.setattr(dukascopy.time, "sleep", lambda s: pytest.fail("no debe esperar"))
    with pytest.raises(RuntimeError, match="instrument not found"):
        dukascopy.descargar_mes("xauusd", "2024-01")


def test_error_de_la_herramienta_se_explica(monkeypatch):
    def falla(cmd, **kwargs):
        raise subprocess.CalledProcessError(1, cmd, "", "instrument not found")
    monkeypatch.setattr(dukascopy.shutil, "which", lambda _: "node")
    monkeypatch.setattr(dukascopy.subprocess, "run", falla)
    with pytest.raises(RuntimeError, match="instrument not found"):
        dukascopy.descargar_mes("xauusd", "2024-01")
