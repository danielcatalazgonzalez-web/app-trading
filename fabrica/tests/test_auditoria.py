import csv
import gzip
import json
from pathlib import Path

import pytest

from fabrica.auditoria import ficha
from fabrica.cli import main

ID = "abcdefghjkmn"


def _preparar(tmp_path: Path, activo: str = "eurusd", escala: float | None = None) -> Path:
    salida = tmp_path / "salida"
    carpeta = salida / activo   # cada activo, en su carpeta (spec del hito 10, §6)
    (carpeta / "publico" / "antes").mkdir(parents=True)
    (salida / "otro").mkdir()
    (salida / "otro" / "auditoria.csv").write_text("id,activo\n", encoding="utf-8")
    with open(carpeta / "auditoria.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        # un registro de antes de la escala, sin su columna; uno nuevo, con ella
        w.writerow(["id", "activo", "estilo", "estrategia", "direccion", "momento_utc", "precio_entrada", "reserva",
                    *(["escala"] if escala else [])])
        w.writerow([ID, activo, "intradia", "bollinger", "-1", "2023-03-01T05:05:00+00:00", "1.06543", "False",
                    *([escala] if escala else [])])
    distancias = {"stop": 3.3, "objetivo": 4.0} if not escala else {"stop": round(3.3 * escala, 1), "objetivo": round(4.0 * escala, 1)}
    (carpeta / "publico" / "antes" / f"{ID}.json.gz").write_bytes(gzip.compress(json.dumps(distancias).encode("utf-8")))
    return salida


def test_la_ficha_deshace_la_escala_del_setup(tmp_path):
    # el «antes» lleva las distancias escaladas (auditoría del 2026-11-04, §3.2.3); la ficha da las reales
    f = ficha(ID, _preparar(tmp_path, escala=1.2))
    # con el redondeo del «antes» (una décima de pip), la ficha queda a menos de una décima de pip de la real
    assert f["stop"] == pytest.approx(1.06543 + 3.3 * 0.0001, abs=1e-5)
    assert f["objetivo"] == pytest.approx(1.06543 - 4.0 * 0.0001, abs=1e-5)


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
