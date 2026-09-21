import gzip
import json
import re
from collections import defaultdict

import numpy as np
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica import config
from fabrica.calidad import cruza_cierre, hay_hueco, horario_habitual
from fabrica.cli import main
from fabrica.config import Activo
from fabrica.generar import generar_activo

PRUEBA = Activo("prueba", "Prueba", "divisas", "dukascopy", "prueba", "pips", 0.0001, 1, 1.0)
DESDE = pd.Timestamp("2020-01-01", tz="UTC")
HASTA = pd.Timestamp("2020-02-20", tz="UTC")
SECRETO = b"secreto-de-prueba"
CLAVES_ETIQUETAS = {"tendencia", "volatilidad", "sesion", "dificultad", "puntos_dificultad", "indicadores"}


@pytest.fixture(scope="module")
def m1():
    return m1_sintetico(desde="2019-02-01", hasta="2020-03-01")


@pytest.fixture(scope="module")
def resultado(m1):
    info = {"estilos": {}}
    setups, _ = generar_activo(PRUEBA, m1, DESDE, HASTA, 15, SECRETO, info)
    return setups, info


@pytest.fixture(scope="module")
def m1_con_huecos(m1):
    """Los mismos datos con 150 huecos de 6 minutos repartidos al azar por el periodo de los setups."""
    rng = np.random.default_rng(5)
    recientes = m1.index[m1.index >= "2020-01-01"]
    inicios = rng.choice(len(recientes) - 10, 150, replace=False)
    return m1.drop(recientes[np.unique(np.concatenate([np.arange(i, i + 6) for i in inicios]))])


def test_ningun_resultado_se_basa_en_datos_con_huecos(m1_con_huecos):
    setups, _ = generar_activo(PRUEBA, m1_con_huecos, DESDE, HASTA, 10_000, SECRETO, {"estilos": {}})
    habitual = horario_habitual(m1_con_huecos.index, PRUEBA.zona_horario)
    for s in setups:
        # también el resultado de la dirección contraria (el que ve el nivel 2)
        fin = max(s.compra.fin, s.venta.fin)
        i = m1_con_huecos.index.searchsorted(s.momento - pd.Timedelta(minutes=60))
        j = m1_con_huecos.index.searchsorted(fin)
        assert not hay_hueco(m1_con_huecos.index[i:j], habitual, PRUEBA.zona_horario), s.id


def test_la_reserva_es_el_tramo_mas_reciente(resultado):
    setups, _ = resultado
    publicos = [s for s in setups if not s.reserva]
    reserva = [s for s in setups if s.reserva]
    assert publicos and reserva
    # ningún fichero público (que acaba en su momento) puede contener el futuro de un setup de la reserva
    assert max(s.momento for s in publicos) < min(s.momento for s in reserva)


def test_los_ids_no_cambian_al_ampliar_el_periodo(m1):
    a, _ = generar_activo(PRUEBA, m1, DESDE, HASTA, 10_000, SECRETO, {"estilos": {}})
    b, _ = generar_activo(PRUEBA, m1, DESDE - pd.Timedelta(days=20), HASTA, 10_000, SECRETO, {"estilos": {}})
    ids_a = {(s.estilo, s.estrategia, s.momento): s.id for s in a}
    ids_b = {(s.estilo, s.estrategia, s.momento): s.id for s in b}
    comunes = ids_a.keys() & ids_b.keys()
    assert comunes and all(ids_a[k] == ids_b[k] for k in comunes)


def test_genera_setups_validos(resultado):
    setups, info = resultado
    assert setups
    assert len({s.id for s in setups}) == len(setups)
    for s in setups:
        assert DESDE <= s.momento < HASTA
        assert set(s.etiquetas) == CLAVES_ETIQUETAS
        assert s.dist_objetivo / s.dist_stop == pytest.approx(s.ratio)
    assert set(info["estilos"]) == {"intradia", "swing"}


def test_no_se_solapan_y_respetan_el_maximo_por_grupo(resultado):
    setups, _ = resultado
    grupos = defaultdict(list)
    for s in setups:
        grupos[(s.estilo, s.estrategia)].append(s)
    for lista in grupos.values():
        lista.sort(key=lambda s: s.momento)
        for a, b in zip(lista, lista[1:]):
            assert b.momento >= a.propio.fin
        assert len(lista) <= 15
        assert sum(s.reserva for s in lista) <= round(15 * 0.10)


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


def _generar(salida, carpeta_datos, activos="prueba"):
    main(["generar", "--activos", activos, "--desde", "2020-01-01", "--hasta", "2020-02-20",
          "--max-por-grupo", "10", "--datos", str(carpeta_datos), "--salida", str(salida),
          "--secreto", str(carpeta_datos / "secreto-ids.txt")])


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


def test_el_catalogo_no_va_en_orden_cronologico(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    _generar(tmp_path / "salida", carpeta_datos)
    ids = [e["id"] for e in _leer(tmp_path / "salida" / "publico" / "catalogo" / "prueba-intradia.json.gz")["setups"]]
    assert ids == sorted(ids)   # ordenado por id (aleatorio), no por fecha


def test_un_activo_sin_datos_no_para_a_los_demas(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos, activos="prueba,btcusd")   # btcusd no tiene datos en esta carpeta
    informe = json.loads((salida / "informe.json").read_text(encoding="utf-8"))
    assert "No hay datos" in informe["activos"]["btcusd"]["error"]
    assert (salida / "publico" / "catalogo" / "prueba-intradia.json.gz").exists()


def test_si_no_sale_ningun_activo_no_se_toca_la_salida_anterior(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    with pytest.raises(SystemExit):
        _generar(salida, carpeta_datos, activos="btcusd")
    assert (salida / "publico" / "catalogo" / "prueba-intradia.json.gz").exists()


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
