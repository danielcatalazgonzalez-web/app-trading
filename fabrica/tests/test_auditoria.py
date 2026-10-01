import csv
import gzip
import json
from pathlib import Path

import pytest

from fabrica.auditoria import ficha
from fabrica.cli import main

ID = "abcdefghjkmn"


def _preparar(tmp_path: Path, activo: str = "eurusd") -> Path:
    salida = tmp_path / "salida"
    carpeta = salida / activo   # cada activo, en su carpeta (spec del hito 10, §6)
    (carpeta / "publico" / "antes").mkdir(parents=True)
    (salida / "otro").mkdir()
    (salida / "otro" / "auditoria.csv").write_text("id,activo\n", encoding="utf-8")
    with open(carpeta / "auditoria.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "activo", "estilo", "estrategia", "direccion", "momento_utc", "precio_entrada", "reserva"])
        w.writerow([ID, activo, "intradia", "bollinger", "-1", "2023-03-01T05:05:00+00:00", "1.06543", "False"])
    (carpeta / "publico" / "antes" / f"{ID}.json.gz").write_bytes(
        gzip.compress(json.dumps({"stop": 3.3, "objetivo": 4.0}).encode("utf-8")))
    return salida


def test_ficha_da_la_fecha_y_los_precios_reales(tmp_path):
    f = ficha(ID, _preparar(tmp_path))
    assert f["activo"] == "EUR/USD"
    assert f["simbolo_tradingview"] == "OANDA:EURUSD"
    assert f["direccion"] == "venta"
    assert f["momento_utc"] == "2023-03-01T05:05:00+00:00"
    assert f["precio_entrada"] == pytest.approx(1.06543)
    assert f["stop"] == pytest.approx(1.06543 + 3.3 * 0.0001)       # en una venta el stop queda por encima
    assert f["objetivo"] == pytest.approx(1.06543 - 4.0 * 0.0001)


def test_un_id_desconocido_es_un_error(tmp_path):
    with pytest.raises(KeyError, match="noexiste1234"):
        ficha("noexiste1234", _preparar(tmp_path))


def test_la_orden_auditar_imprime_la_ficha(tmp_path, capsys):
    main(["auditar", "--id", ID, "--salida", str(_preparar(tmp_path))])
    texto = capsys.readouterr().out
    assert "OANDA:EURUSD" in texto
    assert "2023-03-01 05:05 UTC" in texto
    assert "venta" in texto
    assert "1.06576" in texto


def test_el_simbolo_de_tradingview_sale_de_la_configuracion(tmp_path):
    assert ficha(ID, _preparar(tmp_path, "spx500"))["simbolo_tradingview"] == "OANDA:SPX500USD"
