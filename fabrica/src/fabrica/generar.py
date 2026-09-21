"""Proceso completo: de las velas M1 a los ficheros de setups y el informe."""
import csv
import json
import random
import shutil
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

from fabrica.calidad import horario_habitual, motivo_descarte
from fabrica.config import (ACTIVOS, ESTILOS, FRACCION_RESERVA, MARGEN_VELAS_DESPUES, MINUTOS_TF, Activo)
from fabrica.contexto import etiquetar, preparar_contexto
from fabrica.datos import cargar_m1
from fabrica.estrategias import ESTRATEGIAS, MULTIPLO_ATR_STOP, con_indicadores, senales
from fabrica.exportar import (documento_antes, documento_despues, entrada_catalogo, escribir_json_gz, nuevo_id)
from fabrica.modelo import SetupFinal
from fabrica.resultado import limite_swing, simular
from fabrica.ventanas import Serie, antes, despues, preparar_series

CARPETA_SALIDA = Path(__file__).resolve().parents[2] / "salida"
MARCA = ".salida-fabrica"


def generar_activo(activo: Activo, m1: pd.DataFrame, desde: pd.Timestamp, hasta: pd.Timestamp,
                   max_por_grupo: int, rng: random.Random, info: dict) -> tuple[list[SetupFinal], dict[str, Serie]]:
    series = preparar_series(m1)
    habitual = horario_habitual(m1.index, activo.zona_horario)
    ultimo_m1 = m1.index[-1]
    d1 = series["D1"]
    elegidos: list[SetupFinal] = []
    for estilo in ESTILOS.values():
        minutos_tf = MINUTOS_TF[estilo.tf_entrada]
        v = con_indicadores(series[estilo.tf_entrada].velas)
        ctx = preparar_contexto(series[estilo.tf_contexto].velas)
        claves_ctx = series[estilo.tf_contexto].claves_velas
        info_estilo = info["estilos"].setdefault(estilo.id, {})
        for est in ESTRATEGIAS.values():
            cuenta: Counter = Counter()
            candidatos: list[SetupFinal] = []
            ultima_fin = None
            sen = senales(v, est.id).to_numpy()
            for pos in np.flatnonzero(sen):
                momento = v.index[pos].floor(f"{minutos_tf}min") + pd.Timedelta(minutes=minutos_tf)
                if momento < desde or momento >= hasta:
                    continue
                cuenta["senales"] += 1
                if ultima_fin is not None and momento < ultima_fin:
                    cuenta["solapada"] += 1
                    continue
                if estilo.duracion_max is not None:
                    limite = momento + estilo.duracion_max
                else:
                    limite = limite_swing(d1.velas.index, d1.claves_velas, momento, estilo.dias_trading_max)
                if (limite is None or limite > ultimo_m1
                        or m1.index.searchsorted(momento) >= m1.index.searchsorted(limite)):
                    cuenta["sin_datos_despues"] += 1
                    continue
                fila = v.iloc[pos]
                direccion = int(sen[pos])
                entrada = float(fila["close"])
                dist_stop = MULTIPLO_ATR_STOP * float(fila["atr14"])
                dist_obj = dist_stop * est.ratio
                spread = activo.spread_en_precio(entrada)
                compra = simular(m1, momento, limite, entrada, 1, dist_stop, dist_obj, spread)
                venta = simular(m1, momento, limite, entrada, -1, dist_stop, dist_obj, spread)
                propio = compra if direccion == 1 else venta
                ultima_fin = propio.fin
                motivo = motivo_descarte(m1, momento, propio.fin, limite, habitual, activo.zona_horario,
                                         float(fila["atr14"]), estilo.id == "intradia")
                if motivo:
                    cuenta[motivo] += 1
                    continue
                etiquetas = etiquetar(momento, direccion, fila, ctx, claves_ctx, estilo.tf_contexto, est.indicadores)
                if etiquetas is None:
                    cuenta["sin_contexto"] += 1
                    continue
                candidatos.append(SetupFinal("", activo.id, estilo.id, est.id, direccion, momento, entrada,
                                             dist_stop, dist_obj, est.ratio, compra, venta, etiquetas))
            cuenta["validos"] = len(candidatos)
            if len(candidatos) > max_por_grupo:
                candidatos = [candidatos[i] for i in sorted(rng.sample(range(len(candidatos)), max_por_grupo))]
            n_reserva = round(len(candidatos) * FRACCION_RESERVA)
            for i in rng.sample(range(len(candidatos)), n_reserva):
                candidatos[i].reserva = True
            for s in candidatos:
                s.id = nuevo_id(rng)
            cuenta["elegidos"] = len(candidatos)
            cuenta["reserva"] = n_reserva
            info_estilo[est.id] = dict(cuenta)
            elegidos.extend(candidatos)
    return elegidos, series


def _preparar_salida(salida: Path) -> None:
    """Vacía la carpeta de salida, pero solo si la creó la fábrica."""
    if salida.exists() and any(salida.iterdir()) and not (salida / MARCA).exists():
        raise SystemExit(f"La carpeta {salida} no es de la fábrica; elige otra con --salida")
    if salida.exists():
        shutil.rmtree(salida)
    salida.mkdir(parents=True)
    (salida / MARCA).write_text("Carpeta generada por la fábrica de setups.\n")


def generar(activos: list[str], desde: pd.Timestamp, hasta: pd.Timestamp, max_por_grupo: int,
            semilla: int, carpeta_datos: Path, salida: Path) -> dict:
    _preparar_salida(salida)
    rng = random.Random(semilla)
    informe: dict = {"desde": str(desde.date()), "hasta": str(hasta.date()), "semilla": semilla,
                     "activos": {}, "avisos": []}
    catalogos: dict[tuple[str, str], list] = {}
    reserva: list[str] = []
    auditoria: list[list] = []
    dificultades: Counter = Counter()
    bytes_totales = 0
    for activo_id in activos:
        activo = ACTIVOS[activo_id]
        m1 = cargar_m1(activo_id, carpeta_datos)
        info = {"velas_m1": len(m1), "estilos": {}}
        setups, series = generar_activo(activo, m1, desde, hasta, max_por_grupo, rng, info)
        for s in setups:
            margen = pd.Timedelta(minutes=MARGEN_VELAS_DESPUES * MINUTOS_TF[ESTILOS[s.estilo].tf_entrada])
            hasta_despues = max(s.compra.fin, s.venta.fin) + margen
            doc_antes = documento_antes(s, antes(m1, series, s.momento), activo)
            doc_despues = documento_despues(s, despues(m1, series, s.momento, hasta_despues), activo)
            carpeta_antes = salida / "privado" / "reserva" / "antes" if s.reserva else salida / "publico" / "antes"
            bytes_totales += escribir_json_gz(carpeta_antes / f"{s.id}.json.gz", doc_antes)
            bytes_totales += escribir_json_gz(salida / "privado" / "despues" / f"{s.id}.json.gz", doc_despues)
            if s.reserva:
                reserva.append(s.id)
            else:
                catalogos.setdefault((activo_id, s.estilo), []).append(entrada_catalogo(s))
            auditoria.append([s.id, activo_id, s.estilo, s.estrategia, s.direccion,
                              s.momento.isoformat(), s.entrada, s.reserva])
            dificultades[s.etiquetas["dificultad"]] += 1
        informe["activos"][activo_id] = info
    # El catálogo se escribe al final: nunca queda publicado un catálogo a medias.
    for (activo_id, estilo), entradas in catalogos.items():
        escribir_json_gz(salida / "publico" / "catalogo" / f"{activo_id}-{estilo}.json.gz",
                         {"v": 1, "activo": activo_id, "estilo": estilo, "setups": entradas})
    (salida / "privado" / "reserva.json").write_text(json.dumps({"v": 1, "ids": reserva}))
    (salida / "auditoria").mkdir(parents=True, exist_ok=True)
    with open(salida / "auditoria" / "setups.csv", "w", newline="", encoding="utf-8") as f:
        escritor = csv.writer(f)
        escritor.writerow(["id", "activo", "estilo", "estrategia", "direccion", "momento_utc",
                           "precio_entrada", "reserva"])
        escritor.writerows(auditoria)
    total = sum(dificultades.values())
    informe["total_setups"] = total
    informe["dificultad"] = {k: dificultades.get(k, 0) for k in ("facil", "media", "dificil")}
    for nivel, n in informe["dificultad"].items():
        if total and n / total < 0.15:
            informe["avisos"].append(f"Dificultad «{nivel}» solo tiene el {n / total:.0%} de los setups (mínimo 15 %)")
    if total:
        kb_medio = bytes_totales / total / 1024
        estimado_gb = kb_medio * 100_000 / 1024 / 1024
        informe["tamano"] = {"kb_medio_por_setup": round(kb_medio, 1), "total_mb": round(bytes_totales / 2**20, 1),
                             "estimado_100k_setups_gb": round(estimado_gb, 2)}
        if estimado_gb > 8:
            informe["avisos"].append("100.000 setups superarían 8 GB: reduce --max-por-grupo")
    (salida / "informe.json").write_text(json.dumps(informe, ensure_ascii=False, indent=2), encoding="utf-8")
    return informe
