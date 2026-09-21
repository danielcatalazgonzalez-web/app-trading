import gzip
import json
import random
import re
from collections import defaultdict

import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica import config
from fabrica.calidad import cruza_cierre
from fabrica.cli import main
from fabrica.config import Activo
from fabrica.generar import generar_activo

PRUEBA = Activo("prueba", "Prueba", "divisas", "dukascopy", "prueba", "pips", 0.0001, 1, 1.0)
DESDE = pd.Timestamp("2020-01-01", tz="UTC")
HASTA = pd.Timestamp("2020-02-20", tz="UTC")
CLAVES_ETIQUETAS = {"tendencia", "volatilidad", "sesion", "dificultad", "puntos_dificultad", "indicadores"}


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-02-01", hasta="2020-03-01")


@pytest.fixture(scope="module")
def resultado(m1):
    info = {"estilos": {}}
    setups, _ = generar_activo(PRUEBA, m1, DESDE, HASTA, 15, random.Random(1), info)
    return setups, info


def test_genera_setups_validos(resultado):
    setups, info = resultado
    assert setups
    assert len({s.id for s in setups}) == len(setups)
    for s in setups:
        assert DESDE <= s.momento < HASTA
        assert set(s.etiquetas) == CLAVES_ETIQUETAS
        assert s.dist_objetivo / s.dist_stop == pytest.approx(s.ratio)
    assert set(info["estilos"]) == {"intradia", "swing"}


def test_no_se_solapan_y_reservan_el_10_por_ciento(resultado):
    setups, _ = resultado
    grupos = defaultdict(list)
    for s in setups:
        grupos[(s.estilo, s.estrategia)].append(s)
    for lista in grupos.values():
        lista.sort(key=lambda s: s.momento)
        for a, b in zip(lista, lista[1:]):
            assert b.momento >= a.propio.fin
        assert len(lista) <= 15
        assert sum(s.reserva for s in lista) == round(len(lista) * 0.10)


def test_intradia_nunca_cruza_un_cierre_de_mercado(resultado, m1):
    setups, _ = resultado
    for s in setups:
        if s.estilo == "intradia":
            i = m1.index.searchsorted(s.momento)
            j = m1.index.searchsorted(s.momento + pd.Timedelta(hours=8))
            assert not cruza_cierre(m1.index[i:j + 1])


def test_todos_tienen_datos_despues(resultado, m1):
    setups, _ = resultado
    assert all(s.propio.fin <= m1.index[-1] + pd.Timedelta(minutes=1) for s in setups)


def _leer(ruta):
    return json.loads(gzip.decompress(ruta.read_bytes()))


@pytest.fixture(scope="module")
def carpeta_datos(m1, tmp_path_factory):
    carpeta = tmp_path_factory.mktemp("datos")
    (carpeta / "prueba").mkdir()
    for mes, trozo in m1.groupby(m1.index.strftime("%Y-%m")):
        trozo.to_parquet(carpeta / "prueba" / f"{mes}.parquet")
    return carpeta


def _generar(salida, carpeta_datos):
    main(["generar", "--activos", "prueba", "--desde", "2020-01-01", "--hasta", "2020-02-20",
          "--max-por-grupo", "10", "--datos", str(carpeta_datos), "--salida", str(salida)])


def test_orden_generar_escribe_todos_los_ficheros(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    reserva = set(json.loads((salida / "privado" / "reserva.json").read_text())["ids"])
    publicos = set()
    for estilo in ("intradia", "swing"):
        catalogo = _leer(salida / "publico" / "catalogo" / f"prueba-{estilo}.json.gz")
        publicos |= {e["id"] for e in catalogo["setups"]}
    assert publicos and not (publicos & reserva)
    for id_ in publicos:
        doc = _leer(salida / "publico" / "antes" / f"{id_}.json.gz")
        assert not {"compra", "venta", "r", "toca"} & set(doc)
        assert not re.search(r"\d{4}-\d{2}-\d{2}", json.dumps(doc))
        assert (salida / "privado" / "despues" / f"{id_}.json.gz").exists()
        assert len(doc["velas"]["M1"]) <= 500
    for id_ in reserva:
        assert (salida / "privado" / "reserva" / "antes" / f"{id_}.json.gz").exists()
        assert not (salida / "publico" / "antes" / f"{id_}.json.gz").exists()
    informe = json.loads((salida / "informe.json").read_text(encoding="utf-8"))
    assert informe["total_setups"] == len(publicos) + len(reserva)
    assert (salida / "auditoria" / "setups.csv").exists()


def test_misma_semilla_mismo_resultado(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    _generar(tmp_path / "a", carpeta_datos)
    _generar(tmp_path / "b", carpeta_datos)
    ruta = "publico/catalogo/prueba-intradia.json.gz"
    assert (tmp_path / "a" / ruta).read_bytes() == (tmp_path / "b" / ruta).read_bytes()


def test_no_borra_una_carpeta_que_no_es_de_la_fabrica(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    ajena = tmp_path / "mis_documentos"
    ajena.mkdir()
    (ajena / "importante.txt").write_text("no borrar")
    with pytest.raises(SystemExit):
        _generar(ajena, carpeta_datos)
    assert (ajena / "importante.txt").exists()


def test_descargar_rechaza_un_mes_sin_terminar():
    with pytest.raises(SystemExit):
        main(["descargar", "--activos", "btcusd", "--hasta", "2999-01"])
