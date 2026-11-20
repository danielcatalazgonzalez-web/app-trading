import csv
import dataclasses
import gzip
import json
import re
import shutil
from pathlib import Path
from collections import defaultdict

import numpy as np
import pandas as pd
import pytest
from sinteticos import m1_sintetico

from fabrica import config
from fabrica import generar as generar_mod
from fabrica.calidad import cruza_cierre, hay_hueco, horarios_por_anio
from fabrica.cli import main
from fabrica.config import Activo
from fabrica.generar import escribir_generales, fin_despues, generar_activo
from fabrica.ventanas import antes, preparar_series

PRUEBA = Activo("prueba", "Prueba", "divisas", "dukascopy", "prueba", "pips", 0.0001, 1, 1.0)
PRUEBA2 = dataclasses.replace(PRUEBA, id="prueba2", nombre="Prueba 2", alias=("p2",))
DESDE = pd.Timestamp("2020-01-01", tz="UTC")
HASTA = pd.Timestamp("2020-02-20", tz="UTC")
SECRETO = b"secreto-de-prueba"
CLAVES_ETIQUETAS = {"tendencia", "volatilidad", "sesion", "dificultad", "puntos_dificultad", "indicadores"}
VELAS_CORTAS = 10


@pytest.fixture(scope="module", autouse=True)
def velas_antes_cortas():
    """Gráficos de 10 velas: con 400 D1, el colchón (lo que enseñan los gráficos de la reserva) se comería los 13 meses
    de datos sintéticos y no quedaría ningún público."""
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(generar_mod, "VELAS_ANTES", VELAS_CORTAS)
        yield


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
    habituales = horarios_por_anio(m1_con_huecos.index, PRUEBA.zona_horario)
    for s in setups:
        habitual = habituales[s.momento.tz_convert(PRUEBA.zona_horario).year]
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


def test_ningun_publico_se_resuelve_dentro_de_un_grafico_de_la_reserva(resultado, m1):
    setups, info = resultado
    series = preparar_series(m1)
    reserva = [s for s in setups if s.reserva]
    publicos = [s for s in setups if not s.reserva]
    assert publicos and reserva
    # la vela más antigua que enseña el «antes» de algún setup de la reserva (examen y Competitivo)
    inicio = min(v.index[0] for r in reserva for v in antes(m1, series, r.momento, VELAS_CORTAS).values() if len(v))
    alcance = pd.Timestamp(info["inicio_alcance"])
    assert alcance <= inicio
    assert all(fin_despues(s) <= alcance for s in publicos)
    assert sum(g["colchon"] for grupos in info["estilos"].values() for g in grupos.values()) > 0


def test_la_reserva_no_cambia_con_el_colchon(m1, monkeypatch):
    def reserva(velas):
        monkeypatch.setattr(generar_mod, "VELAS_ANTES", velas)
        setups, _ = generar_activo(PRUEBA, m1, DESDE, HASTA, 15, SECRETO, {"estilos": {}})
        return {s.id for s in setups if s.reserva}

    assert reserva(2) == reserva(VELAS_CORTAS)


def test_sin_historico_suficiente_el_alcance_es_la_primera_vela(m1, monkeypatch):
    monkeypatch.setattr(generar_mod, "VELAS_ANTES", 5000)
    info = {"estilos": {}}
    setups, _ = generar_activo(PRUEBA, m1, DESDE, HASTA, 15, SECRETO, info)
    assert info["inicio_alcance"] == m1.index[0].isoformat()
    assert setups and all(s.reserva for s in setups)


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


@pytest.fixture(scope="module")
def carpeta_datos2(carpeta_datos):
    """La misma carpeta con los datos copiados también para «prueba2»."""
    if not (carpeta_datos / "prueba2").exists():
        shutil.copytree(carpeta_datos / "prueba", carpeta_datos / "prueba2")
    return carpeta_datos


def _generar(salida, carpeta_datos, activos="prueba", max_por_grupo=10, secreto=None):
    main(["generar", "--activos", activos, "--desde", "2020-01-01", "--hasta", "2020-02-20",
          "--max-por-grupo", str(max_por_grupo), "--datos", str(carpeta_datos), "--salida", str(salida),
          "--secreto", str(secreto or carpeta_datos / "secreto-ids.txt")])


def _informe(carpeta):
    return json.loads((carpeta / "informe.json").read_text(encoding="utf-8"))


def test_orden_generar_escribe_todos_los_ficheros(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    raiz = tmp_path / "salida"
    _generar(raiz, carpeta_datos)
    salida = raiz / "prueba"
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
        assert all(len(v) <= VELAS_CORTAS for v in doc["velas"].values())
    for id_ in reserva:
        assert (salida / "privado" / "reserva" / "antes" / f"{id_}.json.gz").exists()
        assert not (salida / "publico" / "antes" / f"{id_}.json.gz").exists()
    informe = _informe(raiz)
    assert informe["total_setups"] == len(publicos) + len(reserva)
    assert (salida / "auditoria.csv").exists()
    propio = _informe(salida)
    assert re.fullmatch(r"[0-9a-f]{16}", propio["lote"])
    assert pd.Timestamp(propio["generado"]).tzinfo is not None
    assert (propio["desde"], propio["hasta"]) == ("2020-01-01", "2020-02-20")
    assert (propio["max_por_grupo"], propio["velas_antes"]) == (10, VELAS_CORTAS)
    assert propio["setups"] == len(publicos) + len(reserva)


def test_tiempos_de_todos_los_setups_solo_en_privado(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    raiz = tmp_path / "salida"
    _generar(raiz, carpeta_datos)
    carpeta = raiz / "prueba"
    tiempos = json.loads((carpeta / "privado" / "tiempos.json").read_text(encoding="utf-8"))
    assert tiempos["v"] == 1
    with open(carpeta / "auditoria.csv", encoding="utf-8") as f:
        filas = list(csv.DictReader(f))
    assert set(tiempos["setups"]) == {f["id"] for f in filas}   # públicos y reserva
    for f in filas:
        momento, cierre = tiempos["setups"][f["id"]]
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", momento)
        assert pd.Timestamp(momento) == pd.Timestamp(f["momento_utc"])
        despues = _leer(carpeta / "privado" / "despues" / f"{f['id']}.json.gz")
        assert cierre == despues["compra" if f["direccion"] == "1" else "venta"]["minutos"]
    assert not list((carpeta / "publico").rglob("tiempos*"))


def test_el_catalogo_no_va_en_orden_cronologico(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    _generar(tmp_path / "salida", carpeta_datos)
    ids = [e["id"] for e in _leer(tmp_path / "salida" / "prueba" / "publico" / "catalogo" / "prueba-intradia.json.gz")["setups"]]
    assert ids == sorted(ids)   # ordenado por id (aleatorio), no por fecha


def test_un_activo_sin_datos_no_para_a_los_demas(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos, activos="prueba,btcusd")   # btcusd no tiene datos en esta carpeta
    informe = json.loads((salida / "informe.json").read_text(encoding="utf-8"))
    assert "No hay datos" in informe["activos"]["btcusd"]["error"]
    assert (salida / "prueba" / "publico" / "catalogo" / "prueba-intradia.json.gz").exists()


def test_si_no_sale_ningun_activo_no_se_toca_la_salida_anterior(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    with pytest.raises(SystemExit):
        _generar(salida, carpeta_datos, activos="btcusd")
    assert (salida / "prueba" / "publico" / "catalogo" / "prueba-intradia.json.gz").exists()


def test_misma_semilla_mismo_resultado(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    _generar(tmp_path / "a", carpeta_datos)
    _generar(tmp_path / "b", carpeta_datos)
    ruta = "prueba/publico/catalogo/prueba-intradia.json.gz"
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


def test_generar_un_activo_no_toca_la_carpeta_de_otro(monkeypatch, tmp_path, carpeta_datos2):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    monkeypatch.setitem(config.ACTIVOS, "prueba2", PRUEBA2)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos2)
    informe = (salida / "prueba" / "informe.json").read_bytes()
    catalogo = (salida / "prueba" / "publico" / "catalogo" / "prueba-intradia.json.gz").read_bytes()
    _generar(salida, carpeta_datos2, activos="prueba2")
    assert (salida / "prueba" / "informe.json").read_bytes() == informe
    assert (salida / "prueba" / "publico" / "catalogo" / "prueba-intradia.json.gz").read_bytes() == catalogo
    assert (salida / "prueba2" / "publico" / "catalogo" / "prueba2-intradia.json.gz").exists()


def test_activos_json_sigue_el_orden_de_la_configuracion_y_solo_lo_generado(monkeypatch, tmp_path, carpeta_datos2):
    monkeypatch.setitem(config.ACTIVOS, "prueba2", PRUEBA2)   # prueba2 va antes que prueba en la configuración
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos2)
    lista = json.loads((salida / "activos.json").read_text(encoding="utf-8"))
    assert lista == {"v": 1, "activos": [{"id": "prueba", "nombre": "Prueba", "familia": "divisas",
                                          "unidad": "pips", "alias": []}]}
    _generar(salida, carpeta_datos2, activos="prueba2")
    lista = json.loads((salida / "activos.json").read_text(encoding="utf-8"))
    assert [a["id"] for a in lista["activos"]] == ["prueba2", "prueba"]
    assert lista["activos"][0]["alias"] == ["p2"]


def test_un_activo_que_falla_conserva_su_carpeta_anterior(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    lote = _informe(salida / "prueba")["lote"]
    vacia = tmp_path / "vacia"
    vacia.mkdir()
    with pytest.raises(SystemExit):
        _generar(salida, vacia, secreto=carpeta_datos / "secreto-ids.txt")
    assert _informe(salida / "prueba")["lote"] == lote
    assert not (salida / "prueba.nueva").exists()
    assert "No hay datos" in _informe(salida)["activos"]["prueba"]["error"]


def test_el_lote_cambia_en_cada_generacion(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    primero = _informe(salida / "prueba")["lote"]
    _generar(salida, carpeta_datos)
    assert _informe(salida / "prueba")["lote"] != primero


def test_el_informe_general_junta_los_activos_y_avisa_de_parametros_distintos(monkeypatch, tmp_path, carpeta_datos2):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    monkeypatch.setitem(config.ACTIVOS, "prueba2", PRUEBA2)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos2, max_por_grupo=10)
    _generar(salida, carpeta_datos2, activos="prueba2", max_por_grupo=12)
    informe = _informe(salida)
    assert set(informe["activos"]) == {"prueba", "prueba2"}
    assert informe["total_setups"] == _informe(salida / "prueba")["setups"] + _informe(salida / "prueba2")["setups"]
    assert "estimado_catalogo_gb" in informe["tamano"]
    assert any("parámetros distintos" in a for a in informe["avisos"])


def test_avisa_de_carpetas_que_no_estan_en_la_configuracion(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    (salida / "fantasma").mkdir()
    (salida / "fantasma" / "informe.json").write_text(json.dumps({"setups": 5}), encoding="utf-8")
    _generar(salida, carpeta_datos)
    assert any("fantasma" in a for a in _informe(salida)["avisos"])
    assert [a["id"] for a in json.loads((salida / "activos.json").read_text(encoding="utf-8"))["activos"]] == ["prueba"]


def test_rechaza_la_salida_con_formato_antiguo(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    (salida / "publico" / "catalogo").mkdir(parents=True)
    (salida / ".salida-fabrica").write_text("marca")
    with pytest.raises(SystemExit, match="formato antiguo"):
        _generar(salida, carpeta_datos)
    assert not (salida / "prueba").exists()


def test_para_si_no_queda_disco(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    poco = shutil._ntuple_diskusage(10 * 2**30, 10 * 2**30 - 500 * 2**20, 500 * 2**20)
    monkeypatch.setattr(shutil, "disk_usage", lambda _ruta: poco)
    with pytest.raises(SystemExit, match="espacio"):
        _generar(tmp_path / "salida", carpeta_datos)
    assert not (tmp_path / "salida" / "prueba").exists()


def test_todos_son_todos_los_de_la_configuracion(monkeypatch):
    llamados = []
    monkeypatch.setattr("fabrica.cli.descargar", lambda a, *_: llamados.append(a) or [])
    main(["descargar", "--activos", "todos", "--hasta", "2020-01"])
    assert llamados == list(config.ACTIVOS)


def test_descargar_sigue_si_un_activo_falla(monkeypatch, capsys):
    def falso(activo, *_):
        if activo == "eurusd":
            raise RuntimeError("sin red")
        return []
    monkeypatch.setattr("fabrica.cli.descargar", falso)
    with pytest.raises(SystemExit) as fin:
        main(["descargar", "--activos", "eurusd,btcusd", "--hasta", "2020-01"])
    assert fin.value.code == 1
    salida = capsys.readouterr().out
    assert "eurusd: FALLO" in salida and "btcusd: 0 meses nuevos" in salida


def test_el_horario_habitual_se_calcula_por_anio(m1):
    # en 2020 el mercado deja de abrir de noche (22:00-08:00 de Nueva York); en 2019 abría: con el horario de toda la
    # historia, las noches de 2020 contarían como huecos y no quedaría ningún swing (dura varios días)
    ny = m1.index.tz_convert("America/New_York")
    noche_2020 = (ny.year == 2020) & ((ny.hour >= 22) | (ny.hour < 8))
    setups, _ = generar_activo(PRUEBA, m1[~noche_2020], DESDE, HASTA, 10_000, SECRETO, {"estilos": {}})
    def cruza_una_noche_entre_semana(s):
        horas = pd.date_range(s.momento, max(s.compra.fin, s.venta.fin), freq="h").tz_convert("America/New_York")
        return bool(((horas.hour == 23) & (horas.dayofweek <= 3)).any())
    assert [s for s in setups if s.estilo == "swing" and cruza_una_noche_entre_semana(s)]


def test_un_activo_sin_setups_es_un_error_y_conserva_su_carpeta(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    lote = _informe(salida / "prueba")["lote"]
    corta = tmp_path / "corta"   # datos que acaban en 2019: en el periodo de los setups no hay nada
    (corta / "prueba").mkdir(parents=True)
    for mes in (carpeta_datos / "prueba").glob("2019-*.parquet"):
        shutil.copy(mes, corta / "prueba" / mes.name)
    with pytest.raises(SystemExit):
        _generar(salida, corta, secreto=carpeta_datos / "secreto-ids.txt")
    assert _informe(salida / "prueba")["lote"] == lote
    assert "ningún setup" in _informe(salida)["activos"]["prueba"]["error"]


def test_avisa_si_los_datos_de_un_activo_acaban_mucho_antes_del_final(monkeypatch, tmp_path):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    (salida / "prueba").mkdir(parents=True)
    (salida / "prueba" / "informe.json").write_text(json.dumps(
        {"setups": 5, "desde": "2020-01-01", "hasta": "2026-09-01", "fin_datos": "2023-12-29T21:59:00+00:00",
         "dificultad": {"facil": 2, "media": 2, "dificil": 1}}), encoding="utf-8")
    informe = escribir_generales(salida)
    assert any("prueba" in a and "2023-12-29" in a for a in informe["avisos"])


def test_si_no_se_puede_sustituir_la_carpeta_se_conserva_la_anterior(monkeypatch, tmp_path, carpeta_datos2):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    monkeypatch.setitem(config.ACTIVOS, "prueba2", PRUEBA2)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos2)
    lote = _informe(salida / "prueba")["lote"]
    renombrar = Path.rename

    def bloqueado(self, destino):   # en Windows, un antivirus puede bloquear la carpeta recién escrita
        if self.name == "prueba.nueva":
            raise PermissionError("bloqueada")
        return renombrar(self, destino)
    monkeypatch.setattr(Path, "rename", bloqueado)
    monkeypatch.setattr("fabrica.generar.time.sleep", lambda _s: None)
    _generar(salida, carpeta_datos2, activos="prueba,prueba2")   # prueba2 sale bien: no para
    assert _informe(salida / "prueba")["lote"] == lote
    assert not (salida / "prueba.nueva").exists() and not (salida / "prueba.vieja").exists()
    assert "PermissionError" in _informe(salida)["activos"]["prueba"]["error"]
    assert (salida / "prueba2" / "informe.json").exists()


def test_un_bloqueo_pasajero_al_sustituir_se_reintenta(monkeypatch, tmp_path, carpeta_datos):
    monkeypatch.setitem(config.ACTIVOS, "prueba", PRUEBA)
    salida = tmp_path / "salida"
    _generar(salida, carpeta_datos)
    lote = _informe(salida / "prueba")["lote"]
    renombrar = Path.rename
    fallos = [1]

    def una_vez(self, destino):
        if self.name == "prueba.nueva" and fallos:
            fallos.pop()
            raise PermissionError("bloqueada un momento")
        return renombrar(self, destino)
    monkeypatch.setattr(Path, "rename", una_vez)
    monkeypatch.setattr("fabrica.generar.time.sleep", lambda _s: None)
    _generar(salida, carpeta_datos)
    assert _informe(salida / "prueba")["lote"] != lote
    assert not (salida / "prueba.vieja").exists()
