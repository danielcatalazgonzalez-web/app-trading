"""Proceso completo: de las velas M1 a los ficheros de setups y el informe."""
import csv
import json
import secrets
import shutil
import time
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

from fabrica.calidad import horarios_por_anio, motivo_descarte
from fabrica.config import (ACTIVOS, ESTILOS, FRACCION_RESERVA, MARGEN_VELAS_DESPUES, MINUTOS_TF, VELAS_ANTES,
                            Activo)
from fabrica.contexto import etiquetar, preparar_contexto
from fabrica.datos import cargar_m1
from fabrica.estrategias import ESTRATEGIAS, MULTIPLO_ATR_STOP, con_indicadores, senales
from fabrica.exportar import (bases_volumen, documento_antes, documento_despues, entrada_catalogo, escala_de, escribir_json_gz,
                              id_estable)
from fabrica.modelo import SetupFinal
from fabrica.resultado import limite_swing, simular
from fabrica.ventanas import Serie, antes, despues, preparar_series

CARPETA_SALIDA = Path(__file__).resolve().parents[2] / "salida"
MARCA = ".salida-fabrica"
MIN_DISCO = 2**30                # 1 GB libre antes de cada activo
ACTIVOS_PREVISTOS = 28           # el catálogo completo de la fase 1 (spec del hito 10, §5)
SETUPS_POR_ACTIVO = 6000
LIMITE_GB = 8
PARAMETROS = ("desde", "hasta", "max_por_grupo", "velas_antes")
DIFICULTADES = ("facil", "media", "dificil")
MAX_FALTA_DATOS = pd.Timedelta(days=31)   # aviso si los datos de un activo acaban antes que esto del final


def fin_despues(s: SetupFinal) -> pd.Timestamp:
    """Hasta dónde llega el «después» de un setup: el fin del más lento de sus dos lados más el margen de velas."""
    margen = pd.Timedelta(minutes=MARGEN_VELAS_DESPUES * MINUTOS_TF[ESTILOS[s.estilo].tf_entrada])
    return max(s.compra.fin, s.venta.fin) + margen


def inicio_alcance(m1: pd.DataFrame, series: dict[str, Serie], corte: pd.Timestamp) -> pd.Timestamp:
    """La vela más antigua que enseña el «antes» de un setup en el corte (la D1 número VELAS_ANTES hacia atrás, o la
    primera de los datos si no hay tantas). Los «antes» de la reserva, del corte en adelante, empiezan después."""
    return min(v.index[0] for v in antes(m1, series, corte, VELAS_ANTES).values() if len(v))


def _muestra(setups: list[SetupFinal], n: int) -> list[SetupFinal]:
    """Hasta n setups, elegidos por su id (pseudoaleatorio y estable), en orden cronológico."""
    if len(setups) <= n:
        return setups
    return sorted(sorted(setups, key=lambda s: s.id)[:n], key=lambda s: s.momento)


def generar_activo(activo: Activo, m1: pd.DataFrame, desde: pd.Timestamp, hasta: pd.Timestamp,
                   max_por_grupo: int, secreto: bytes, info: dict) -> tuple[list[SetupFinal], dict[str, Serie]]:
    series = preparar_series(m1)
    habituales = horarios_por_anio(m1.index, activo.zona_horario)   # cada año con su horario (spec del hito 10)
    ultimo_m1 = m1.index[-1]
    d1 = series["D1"]
    grupos: dict[tuple[str, str], tuple[list[SetupFinal], Counter]] = {}
    for estilo in ESTILOS.values():
        minutos_tf = MINUTOS_TF[estilo.tf_entrada]
        v = con_indicadores(series[estilo.tf_entrada].velas)
        ctx = preparar_contexto(series[estilo.tf_contexto].velas)
        claves_ctx = series[estilo.tf_contexto].claves_velas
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
                ultima_fin = (compra if direccion == 1 else venta).fin
                # la calidad se comprueba hasta que se deciden LOS DOS resultados (el nivel 2 usa ambos)
                habitual = habituales[momento.tz_convert(activo.zona_horario).year]
                motivo = motivo_descarte(m1, momento, max(compra.fin, venta.fin), limite, habitual,
                                         activo.zona_horario, float(fila["atr14"]), estilo.id == "intradia")
                if motivo:
                    cuenta[motivo] += 1
                    continue
                etiquetas = etiquetar(momento, direccion, fila, ctx, claves_ctx, estilo.tf_contexto,
                                      est.indicadores, est.rebote)
                if etiquetas is None:
                    cuenta["sin_contexto"] += 1
                    continue
                id_ = id_estable(secreto, activo.id, estilo.id, est.id, momento.isoformat())
                candidatos.append(SetupFinal(id_, activo.id, estilo.id, est.id, direccion, momento, entrada,
                                             dist_stop, dist_obj, est.ratio, compra, venta, etiquetas))
            cuenta["validos"] = len(candidatos)
            grupos[(estilo.id, est.id)] = (candidatos, cuenta)

    # Reserva: el tramo más reciente del activo. Así ningún fichero público (que acaba en su
    # momento) contiene velas posteriores al inicio de la reserva, ni por tanto sus resultados.
    momentos = sorted(s.momento for candidatos, _ in grupos.values() for s in candidatos)
    corte = momentos[int(len(momentos) * (1 - FRACCION_RESERVA))] if momentos else None
    info["inicio_reserva"] = corte.isoformat() if corte is not None else None
    # Colchón (spec del 2026-11-20, fugas entre setups, §4): al revés, los gráficos de la reserva (400 velas, las D1 llegan
    # ~560 días atrás) sí enseñan lo anterior al corte. Ningún público, y el reto diario y el torneo semanal son los
    # públicos más recientes, puede resolverse dentro de eso: su «después» entero acaba antes de la vela más antigua que
    # enseña un «antes» en el corte. El corte no se mueve: la reserva sale igual.
    alcance = inicio_alcance(m1, series, corte) if corte is not None else None
    info["inicio_alcance"] = alcance.isoformat() if alcance is not None else None
    max_reserva = round(max_por_grupo * FRACCION_RESERVA)
    elegidos: list[SetupFinal] = []
    for (estilo_id, est_id), (candidatos, cuenta) in grupos.items():
        previos = [s for s in candidatos if s.momento < corte]
        fuera = [s for s in previos if fin_despues(s) <= alcance]
        cuenta["colchon"] = len(previos) - len(fuera)
        publicos = _muestra(fuera, max_por_grupo - max_reserva)
        reserva = _muestra([s for s in candidatos if s.momento >= corte], max_reserva)
        for s in reserva:
            s.reserva = True
        cuenta["elegidos"] = len(publicos) + len(reserva)
        cuenta["reserva"] = len(reserva)
        info["estilos"].setdefault(estilo_id, {})[est_id] = dict(cuenta)
        elegidos.extend(publicos + reserva)
    return elegidos, series


def _comprobar_carpeta(ruta: Path) -> None:
    if ruta.exists() and any(ruta.iterdir()) and not (ruta / MARCA).exists():
        raise SystemExit(f"La carpeta {ruta} no es de la fábrica; elige otra con --salida")


def comprobar_disco(ruta: Path, minimo: int = MIN_DISCO) -> None:
    """Para con un mensaje claro si en el disco de esa ruta queda menos de `minimo` bytes libres."""
    existente = ruta
    while not existente.exists():
        existente = existente.parent
    libre = shutil.disk_usage(existente).free
    if libre < minimo:
        raise SystemExit(f"Queda poco espacio en disco ({libre / 2**30:.1f} GB libres); "
                         f"hace falta al menos {minimo / 2**30:.0f} GB para seguir generando")


def _generar_en(activo: Activo, desde: pd.Timestamp, hasta: pd.Timestamp, max_por_grupo: int, secreto: bytes,
                carpeta_datos: Path, carpeta: Path) -> None:
    """Genera un activo entero en `carpeta` (spec del hito 10, §6): sus setups, su catálogo, su reserva,
    su registro de auditoría y su informe."""
    m1 = cargar_m1(activo.id, carpeta_datos)
    info: dict = {"velas_m1": len(m1), "estilos": {}}
    setups, series = generar_activo(activo, m1, desde, hasta, max_por_grupo, secreto, info)
    if not setups:
        raise ValueError(f"no ha salido ningún setup entre {desde.date()} y {hasta.date()}; "
                         f"sus datos van del {m1.index[0].date()} al {m1.index[-1].date()}")
    catalogos: dict[str, list] = {}
    reserva: list[str] = []
    tiempos: dict[str, list] = {}   # momento y cierre de cada setup, para el reto de fondeo (spec del hito 7, §8)
    auditoria: list[list] = []
    dificultades: Counter = Counter()
    bytes_totales = 0
    for s in setups:
        hasta_despues = fin_despues(s)
        # precios escalados por setup y volumen relativo (auditoría del 2026-11-04, §3.2.3): las velas de después con
        # la misma escala y las bases del «antes», para que sigan a las de antes
        velas_antes = antes(m1, series, s.momento, VELAS_ANTES)
        escala = escala_de(secreto, s.id)
        doc_antes = documento_antes(s, velas_antes, activo, escala)
        doc_despues = documento_despues(s, despues(m1, series, s.momento, hasta_despues), activo, escala, bases_volumen(velas_antes))
        carpeta_antes = carpeta / "privado" / "reserva" / "antes" if s.reserva else carpeta / "publico" / "antes"
        bytes_totales += escribir_json_gz(carpeta_antes / f"{s.id}.json.gz", doc_antes)
        bytes_totales += escribir_json_gz(carpeta / "privado" / "despues" / f"{s.id}.json.gz", doc_despues)
        if s.reserva:
            reserva.append(s.id)
        else:
            catalogos.setdefault(s.estilo, []).append(entrada_catalogo(s))
        tiempos[s.id] = [s.momento.strftime("%Y-%m-%dT%H:%M:%SZ"), int(s.propio.minutos)]
        auditoria.append([s.id, activo.id, s.estilo, s.estrategia, s.direccion,
                          s.momento.isoformat(), s.entrada, s.reserva, escala])
        dificultades[s.etiquetas["dificultad"]] += 1
    # El catálogo se escribe al final y ordenado por id, no por fecha.
    for estilo, entradas in catalogos.items():
        escribir_json_gz(carpeta / "publico" / "catalogo" / f"{activo.id}-{estilo}.json.gz",
                         {"v": 1, "activo": activo.id, "estilo": estilo,
                          "setups": sorted(entradas, key=lambda e: e["id"])})
    (carpeta / "privado").mkdir(parents=True, exist_ok=True)
    (carpeta / "privado" / "reserva.json").write_text(json.dumps({"v": 1, "ids": sorted(reserva)}))
    (carpeta / "privado" / "tiempos.json").write_text(json.dumps({"v": 1, "setups": tiempos}))
    with open(carpeta / "auditoria.csv", "w", newline="", encoding="utf-8") as f:
        escritor = csv.writer(f)
        escritor.writerow(["id", "activo", "estilo", "estrategia", "direccion", "momento_utc",
                           "precio_entrada", "reserva", "escala"])
        escritor.writerows(auditoria)
    info.update({
        "lote": secrets.token_hex(8), "generado": pd.Timestamp.now(tz="UTC").isoformat(),
        "desde": str(desde.date()), "hasta": str(hasta.date()), "max_por_grupo": max_por_grupo,
        "velas_antes": VELAS_ANTES, "setups": len(setups), "bytes": bytes_totales, "fin_datos": m1.index[-1].isoformat(),
        "dificultad": {k: dificultades.get(k, 0) for k in DIFICULTADES},
    })
    (carpeta / "informe.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")


def _sustituir(nueva: Path, final: Path, intentos: int = 5) -> None:
    """Pone `nueva` en el sitio de `final` sin perder nunca la anterior. En Windows, un antivirus o el indexador pueden
    bloquear un momento una carpeta recién escrita: se reintenta y, si no hay manera, se deja la anterior."""
    vieja = final.with_name(final.name + ".vieja")
    if vieja.exists():
        shutil.rmtree(vieja)
    for intento in range(intentos):
        try:
            if final.exists():
                final.rename(vieja)
            try:
                nueva.rename(final)
            except OSError:
                if vieja.exists() and not final.exists():
                    vieja.rename(final)   # se devuelve la anterior a su sitio
                raise
            break
        except PermissionError:
            if intento == intentos - 1:
                raise
            time.sleep(0.5 * (intento + 1))
    shutil.rmtree(vieja, ignore_errors=True)


def escribir_generales(salida: Path, errores: dict[str, str] | None = None) -> dict:
    """Reescribe `activos.json` e `informe.json` a partir de las carpetas de activos que haya en la salida."""
    errores = errores or {}
    informes = {d.name: json.loads((d / "informe.json").read_text(encoding="utf-8"))
                for d in sorted(salida.iterdir())
                if d.is_dir() and not d.name.endswith((".nueva", ".vieja")) and (d / "informe.json").exists()}
    ids = [id_ for id_ in ACTIVOS if id_ in informes]   # en el orden de la configuración
    lista = [{"id": id_, "nombre": ACTIVOS[id_].nombre, "familia": ACTIVOS[id_].familia,
              "unidad": ACTIVOS[id_].unidad, "alias": list(ACTIVOS[id_].alias)} for id_ in ids]
    (salida / "activos.json").write_text(json.dumps({"v": 1, "activos": lista}, ensure_ascii=False, indent=2),
                                         encoding="utf-8")
    avisos = [f"{id_}: no se ha podido generar ({error})" for id_, error in errores.items()]
    avisos += [f"La carpeta «{id_}» no es de ningún activo de la configuración: no se carga"
               for id_ in informes if id_ not in ACTIVOS]
    for id_ in ids:   # datos que se acaban mucho antes del final del periodo (como el WTI o el Euro Stoxx en HistData)
        fin, hasta = informes[id_].get("fin_datos"), informes[id_].get("hasta")
        if fin and hasta and pd.Timestamp(hasta, tz="UTC") - pd.Timestamp(fin) > MAX_FALTA_DATOS:
            avisos.append(f"{id_}: sus datos acaban el {fin[:10]}, más de un mes antes del final del periodo ({hasta})")
    parametros = {id_: tuple(informes[id_].get(k) for k in PARAMETROS) for id_ in ids}
    if len(set(parametros.values())) > 1:
        detalle = "; ".join(f"{id_}: {dict(zip(PARAMETROS, valores))}" for id_, valores in parametros.items())
        avisos.append(f"Hay activos generados con parámetros distintos ({', '.join(PARAMETROS)}): {detalle}")
    dificultad = {k: sum(informes[id_].get("dificultad", {}).get(k, 0) for id_ in ids) for k in DIFICULTADES}
    total = sum(informes[id_].get("setups", 0) for id_ in ids)
    for nivel, n in dificultad.items():
        if total and n / total < 0.15:
            avisos.append(f"Dificultad «{nivel}» solo tiene el {n / total:.0%} de los setups (mínimo 15 %)")
    informe: dict = {"activos": {id_: informes[id_] for id_ in ids}, "total_setups": total, "dificultad": dificultad,
                     "avisos": avisos}
    informe["activos"].update({id_: {"error": error} for id_, error in errores.items()})
    if total:
        bytes_totales = sum(informes[id_].get("bytes", 0) for id_ in ids)
        kb_medio = bytes_totales / total / 1024
        estimado_gb = kb_medio * ACTIVOS_PREVISTOS * SETUPS_POR_ACTIVO / 2**20
        informe["tamano"] = {"kb_medio_por_setup": round(kb_medio, 1), "total_mb": round(bytes_totales / 2**20, 1),
                             "estimado_catalogo_gb": round(estimado_gb, 2)}
        if estimado_gb > LIMITE_GB:
            avisos.append(f"El catálogo completo ({ACTIVOS_PREVISTOS} activos × {SETUPS_POR_ACTIVO} setups) "
                          f"ocuparía {estimado_gb:.1f} GB, más de {LIMITE_GB}: reduce --max-por-grupo")
    (salida / "informe.json").write_text(json.dumps(informe, ensure_ascii=False, indent=2), encoding="utf-8")
    return informe


def generar(activos: list[str], desde: pd.Timestamp, hasta: pd.Timestamp, max_por_grupo: int,
            secreto: bytes, carpeta_datos: Path, salida: Path) -> dict:
    """Genera cada activo en su carpeta y solo sustituye la de un activo si ese sale bien (spec del hito 10, §6)."""
    _comprobar_carpeta(salida)
    if (salida / "publico").exists() or (salida / "privado").exists():
        raise SystemExit("La salida tiene el formato antiguo: bórrala y genera de nuevo")
    salida.mkdir(parents=True, exist_ok=True)
    (salida / MARCA).write_text("Carpeta generada por la fábrica de setups.\n")
    errores: dict[str, str] = {}
    generados: list[str] = []
    try:
        for activo_id in activos:
            comprobar_disco(salida)
            nueva = salida / f"{activo_id}.nueva"
            if nueva.exists():
                shutil.rmtree(nueva)
            try:
                _generar_en(ACTIVOS[activo_id], desde, hasta, max_por_grupo, secreto, carpeta_datos, nueva)
                _sustituir(nueva, salida / activo_id)
            except Exception as error:   # un activo que falla no para a los demás y conserva su carpeta anterior
                shutil.rmtree(nueva, ignore_errors=True)
                errores[activo_id] = f"{type(error).__name__}: {error}"
                continue
            generados.append(activo_id)
    finally:
        informe = escribir_generales(salida, errores)
    if not generados:
        raise SystemExit("No se ha podido generar ningún activo; las carpetas anteriores no se han tocado. "
                         + " ".join(f"{id_}: {error}" for id_, error in errores.items()))
    return informe
