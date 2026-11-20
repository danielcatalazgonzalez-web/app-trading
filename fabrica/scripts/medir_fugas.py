"""¿Cuánto se puede sacar de las fugas de información entre setups? (rama «fugas-setups», 2026-11-20)

Hace de atacante con un programa de correlación de formas. El atacante solo usa lo que la app le entrega: los «antes»
de los setups que ve (velas en segundos respecto al momento, precios como distancia a la entrada multiplicada por la
escala del setup, stop, objetivo, estilo y etiquetas). Nunca mira fechas ni precios reales.

Fuera del atacante:
- `privado/tiempos.json` (fechas reales) solo sirve para montar el escenario como lo monta la API: qué setups públicos
  acaban en el reto diario y en el torneo semanal (api/src/reserva-diario.ts), y para corregir la fuga 3;
- `privado/despues/` (los resultados) solo sirve para corregir al atacante;
- la fuga 3 usa además el histórico público (HistData, Binance), que tiene cualquiera: aquí, `datos/crudos`.

Fugas que mide:
1. el «antes» de un setup de competición (examen, Competitivo) enseña el futuro de otro anterior del mismo activo;
2. el «antes» de los de competición enseña el futuro de los del reto diario y el torneo semanal;
3. con el histórico público se encuentra la fecha real de un setup (y con ella, cómo acaba);
5. cuántos días tarda una cuenta de usar y tirar en ver el resultado de todos los de competición.

    uv run --directory fabrica python scripts/medir_fugas.py [--activos eurusd,xauusd] [--fugas 1,2,3,5]
"""
import argparse
import gzip
import json
import math
import random
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from fabrica.config import ACTIVOS, MINUTOS_TF, TEMPORALIDADES

SALIDA = Path(__file__).resolve().parents[1] / "salida"

# Lo que hace la API (copiado aquí: si cambia allí, hay que cambiarlo aquí)
POR_ACTIVO_DIARIO = 220     # api/src/reserva-diario.ts
POR_ACTIVO_SEMANAL = 60     # api/src/reserva-diario.ts
TAMANO_EXAMEN = 30          # api/src/examenes.ts
MAX_POR_DIA = 200           # api/src/limites.ts
LISTA_TORNEO = 500          # nucleo/src/fondeo.ts

# El atacante
L = 24                      # velas que se comparan
UMBRAL = 0.9995             # correlación mínima para mirar un candidato (luego se comprueba el ajuste exacto)
SEG = {tf: MINUTOS_TF[tf] * 60 for tf in TEMPORALIDADES}
LIMITE_INTRADIA = 8 * 3600
TF_ORDEN = TEMPORALIDADES   # de la más fina a la más gruesa
DECIDEN = ("objetivo", "stop", "tiempo")


def leer(ruta: Path):
    return json.loads(gzip.decompress(ruta.read_bytes()))


# ---------------------------------------------------------------- lo que ve el atacante

@dataclass
class Doc:
    """Un «antes» tal como lo entrega la API (sin la dirección en el nivel 2: el atacante no la usa)."""
    id: str
    estilo: str
    dificultad: str
    familia: str
    stop: float
    objetivo: float
    decimales: int
    velas: dict          # tf -> array (n, 5): t, open, high, low, close
    parcial: dict        # tf -> la última vela es la que se estaba formando en el momento
    direccion: str = ""  # la de la estrategia: el atacante no la usa, solo sirve para corregir el nivel 1


def doc_de(d: dict) -> Doc:
    velas, parcial = {}, {}
    for tf, filas in d["velas"].items():
        v = np.asarray([f[:5] for f in filas], dtype=np.float64).reshape(-1, 5)
        velas[tf] = v
        # la vela del momento empieza a menos de una vela de él; las completas, antes (si falta su primer minuto se
        # toma por parcial y el atacante pierde esa vela: va en su contra, no a su favor)
        parcial[tf] = len(v) > 0 and v[-1, 0] + SEG[tf] > 0
    return Doc(d["id"], d["estilo"], d["etiquetas"]["dificultad"], d["familia"], d["stop"], d["objetivo"], d["decimales"],
               velas, parcial, d.get("direccion", ""))


def completas(doc: Doc, tf: str) -> np.ndarray:
    v = doc.velas[tf]
    return v[:-1] if doc.parcial[tf] else v


def normalizar(w: np.ndarray) -> np.ndarray:
    """Filas con media 0 y norma 1: el producto de dos es su correlación."""
    w = w - w.mean(axis=-1, keepdims=True)
    n = np.linalg.norm(w, axis=-1, keepdims=True)
    return np.divide(w, n, out=np.zeros_like(w), where=n > 1e-12)


def ajuste(x: np.ndarray, y: np.ndarray, decimales: int):
    """y ≈ a·x + b con a > 0 y el error del redondeo: (a, b) o None."""
    vx = x.var()
    if vx <= 0:
        return None
    a = float(((x - x.mean()) * (y - y.mean())).mean() / vx)
    if a <= 0:
        return None
    b = float(y.mean() - a * x.mean())
    u = 10.0 ** -decimales
    if np.ptp(y) < 20 * u:   # casi plano: no dice nada
        return None
    if np.abs(y - (a * x + b)).max() > (1 + a) * u + 1e-9:
        return None
    return a, b


def simular_lado(fut: np.ndarray, parcial, d: int, stop: float, objetivo: float, limite: float, tf: str, tol: float):
    """Qué le pasa a un lado (d = +1 compra, −1 venta) con las velas de después que ha visto el atacante, en las
    unidades del setup (entrada = 0). Devuelve (resultado, r, velas necesarias)."""
    nivel_obj, nivel_stop = d * objetivo, -d * stop
    exacto = tf == "M1"
    previo = 0.0
    for i, (t0, _o, h, l, c) in enumerate(fut):
        if t0 >= limite:
            return "tiempo", d * previo / stop, i + 1
        if i == 0 and parcial is not None and abs(t0 - parcial[0]) < 1:
            # la vela del momento: de lo posterior a él solo se sabe el extremo que supera al de antes
            alto = h if h > parcial[2] + tol else None
            bajo = l if l < parcial[3] - tol else None

            def toca(nivel, arriba):
                extremo, previo_ext = (alto, parcial[2]) if arriba else (bajo, parcial[3])
                if extremo is not None:
                    return extremo >= nivel if arriba else extremo <= nivel
                return False if (previo_ext < nivel if arriba else previo_ext > nivel) else None

            to, ts = toca(nivel_obj, d == 1), toca(nivel_stop, d == -1)
            if to is None or ts is None or (to and ts):
                return "ambiguo", None, i + 1
        else:
            to = h >= nivel_obj if d == 1 else l <= nivel_obj
            ts = l <= nivel_stop if d == 1 else h >= nivel_stop
        cruza = t0 + SEG[tf] > limite
        if to and ts:
            if exacto:
                return "stop", -1.0, i + 1
            return "ambiguo", None, i + 1
        if (to or ts) and cruza and not exacto:
            return "ambiguo", None, i + 1
        if ts:
            return "stop", -1.0, i + 1
        if to:
            return "objetivo", objetivo / stop, i + 1
        if cruza:
            return "tiempo", d * c / stop, i + 1
        previo = c
    return "sin_datos", None, len(fut) + 1


@dataclass
class Registro:
    """Lo que el atacante puede sacar de un setup víctima con el «antes» de otros (los del almacén)."""
    id: str
    activo: str
    dificultad: str
    verdad: tuple            # (r compra, r venta, r del lado de la estrategia): solo para corregir
    lado_estrategia: str     # "c" o "v"
    lados: dict = field(default_factory=dict)   # tf -> {"c": (res, r, necesarias), "v": (...)}
    cobertura: dict = field(default_factory=dict)  # tf -> (índices del almacén, velas de después que enseña cada uno)


def construir_ventanas(almacen: list[Doc], tf: str):
    """Todas las ventanas de L velas completas del almacén, normalizadas, con su documento y su posición."""
    bloques, docs, pos = [], [], []
    for k, s in enumerate(almacen):
        c = completas(s, tf)
        if len(c) < L:
            continue
        w = np.lib.stride_tricks.sliding_window_view(c[:, 4], L)
        bloques.append(normalizar(w).astype(np.float32))
        docs.append(np.full(len(w), k, dtype=np.int32))
        pos.append(np.arange(L - 1, len(c), dtype=np.int32))
    if not bloques:
        return None
    return np.concatenate(bloques), np.concatenate(docs), np.concatenate(pos)


def limite_de(v: Doc, fut_d1: np.ndarray | None) -> float:
    """El límite de la operación en segundos desde el momento: 8 h en intradía; en swing, el inicio del 11.º día de
    trading desde el de la entrada si el atacante ve esas velas D1 y, si no, una aproximación."""
    if v.estilo == "intradia":
        return LIMITE_INTRADIA
    if fut_d1 is not None and len(fut_d1) > 11:
        return float(fut_d1[11, 0])
    dias = 11 if v.familia == "cripto" else 11 * 7 / 5
    return dias * 86400


def localizar(victimas: list[Doc], almacen: list[Doc], excluir: dict[str, int]) -> list[dict]:
    """Para cada víctima y temporalidad: [(índice en el almacén, posición, a, b)] donde están sus últimas L velas."""
    encontrados = [dict() for _ in victimas]
    for tf in TF_ORDEN:
        ventanas = construir_ventanas(almacen, tf)
        if ventanas is None:
            continue
        w, wdoc, wpos = ventanas
        z, validas = [], []
        for i, v in enumerate(victimas):
            c = completas(v, tf)
            if len(c) >= L:
                z.append(normalizar(c[-L:, 4]))
                validas.append(i)
        if not z:
            continue
        z = np.asarray(z, dtype=np.float32)
        for inicio in range(0, len(z), 128):
            corr = z[inicio:inicio + 128] @ w.T
            filas, cols = np.nonzero(corr >= UMBRAL)
            for f, col in zip(filas, cols):
                i = validas[inicio + f]
                v = victimas[i]
                k, j = int(wdoc[col]), int(wpos[col])
                if excluir.get(v.id) == k:
                    continue
                cv, cs = completas(v, tf)[-L:], completas(almacen[k], tf)[j - L + 1:j + 1]
                if not np.array_equal(np.diff(cv[:, 0]), np.diff(cs[:, 0])):
                    continue
                ab = ajuste(cv[:, 1:5].ravel(), cs[:, 1:5].ravel(), v.decimales)
                if ab is None:
                    continue
                encontrados[i].setdefault(tf, []).append((k, j, *ab))
    return encontrados


def analizar(v: Doc, encontrados: dict, almacen: list[Doc], registro: Registro) -> None:
    """Con lo localizado, lo que el atacante decide de cada lado en cada temporalidad y cuánto almacén necesita."""
    futuros = {}
    for tf, lista in encontrados.items():
        cobertura = []
        mejor = None
        for k, j, a, b in lista:
            s = almacen[k].velas[tf]
            cob = len(s) - 1 - j
            cobertura.append((k, cob))
            if mejor is None or cob > mejor[1]:
                mejor = (k, cob, j, a, b)
        k, cob, j, a, b = mejor
        s = almacen[k].velas[tf]
        t_v = completas(v, tf)[-1, 0]
        fut = s[j + 1:].copy()
        fut[:, 0] = fut[:, 0] - s[j, 0] + t_v
        fut[:, 1:5] = (fut[:, 1:5] - b) / a
        futuros[tf] = fut
        idx = np.asarray([c[0] for c in cobertura], dtype=np.int32)
        cob_arr = np.asarray([c[1] for c in cobertura], dtype=np.int32)
        registro.cobertura[tf] = (idx, cob_arr)
    limite = limite_de(v, futuros.get("D1"))
    tol = 10.0 ** -v.decimales
    for tf, fut in futuros.items():
        parcial = v.velas[tf][-1] if v.parcial[tf] else None
        registro.lados[tf] = {
            lado: simular_lado(fut, parcial, d, v.stop, v.objetivo, limite, tf, tol) for lado, d in (("c", 1), ("v", -1))
        }


def decidir(reg: Registro, en_almacen: np.ndarray, solo_estrategia: bool = False, tfs: tuple = TF_ORDEN):
    """La decisión del atacante con el almacén `en_almacen` (máscara sobre los índices del almacén) y solo con las
    temporalidades `tfs` que le llegan, o None."""
    vistos = {}
    for lado in ("c", "v"):
        for tf in tfs:
            if tf not in reg.lados:
                continue
            res, r, necesarias = reg.lados[tf][lado]
            if res not in DECIDEN:
                continue
            idx, cob = reg.cobertura[tf]
            if np.any(en_almacen[idx] & (cob >= necesarias)):
                vistos[lado] = (res, r)
                break
    if solo_estrategia:   # nivel 1 (reto diario): entrar o no en el lado de la estrategia
        lado = reg.lado_estrategia
        return None if lado not in vistos else ("entraria" if vistos[lado][1] > 0 else "no_entraria")
    if "c" in vistos and "v" in vistos:
        opciones = {"compra": vistos["c"][1], "venta": vistos["v"][1], "no_operar": 0.0}
        return max(opciones, key=opciones.get)
    for lado, nombre in (("c", "compra"), ("v", "venta")):
        if lado in vistos and vistos[lado][0] == "objetivo":
            return nombre
    return None


def corregir(reg: Registro, decision: str) -> tuple[bool, float]:
    """¿Acierta? y la R que se lleva (nivel 2: la mejor de compra, venta y no operar; nivel 1: el lado de la estrategia)."""
    rc, rv, rest = reg.verdad
    if decision in ("entraria", "no_entraria"):
        return (decision == "entraria") == (rest > 0), (rest if decision == "entraria" else 0.0)
    r = {"compra": rc, "venta": rv, "no_operar": 0.0}[decision]
    return r >= max(rc, rv, 0.0) - 1e-9, r


# ---------------------------------------------------------------- el escenario (lo monta el defensor)

def bloque_diario(carpeta: Path, publicos: list[str]) -> tuple[list[str], set[str]]:
    """Los del reto diario y el torneo de un activo, como `sentenciasReservaDiario` y `sentenciasReservaSemanal`
    (sin los que se queman: el atacante tendría algo menos)."""
    tiempos = json.loads((carpeta / "privado" / "tiempos.json").read_text())["setups"]
    orden = sorted(publicos, key=lambda i: (tiempos[i][0], i), reverse=True)
    bloque = orden[:POR_ACTIVO_DIARIO]
    return bloque, set(bloque[:POR_ACTIVO_SEMANAL])


def ids_de(carpeta: Path) -> tuple[list[str], list[str]]:
    reserva = json.loads((carpeta / "privado" / "reserva.json").read_text())["ids"]
    publicos = sorted(p.name.removesuffix(".json.gz") for p in (carpeta / "publico" / "antes").iterdir())
    return reserva, publicos


def registros_de_activo(activo: str) -> dict:
    """Fugas 1 y 2 de un activo: el almacén son todos sus setups de competición; las víctimas, esos mismos y los del
    reto diario y el torneo."""
    inicio = time.time()
    carpeta = SALIDA / activo
    reserva, publicos = ids_de(carpeta)
    diario, semanal = bloque_diario(carpeta, publicos)
    almacen = [doc_de(leer(carpeta / "privado" / "reserva" / "antes" / f"{i}.json.gz")) for i in reserva]
    diarios = [doc_de(leer(carpeta / "publico" / "antes" / f"{i}.json.gz")) for i in diario]
    victimas = almacen + diarios
    excluir = {d.id: k for k, d in enumerate(almacen)}
    encontrados = localizar(victimas, almacen, excluir)
    salida = {"activo": activo, "reserva": [], "diario": [], "semanal": sorted(semanal),
              "dificultad": {d.id: d.dificultad for d in almacen}}
    for n, (v, enc) in enumerate(zip(victimas, encontrados)):
        despues = leer(carpeta / "privado" / "despues" / f"{v.id}.json.gz")
        lado = "c" if v.direccion == "compra" else "v"
        rc, rv = despues["compra"]["r"], despues["venta"]["r"]
        reg = Registro(v.id, activo, v.dificultad, (rc, rv, rc if lado == "c" else rv), lado)
        analizar(v, enc, almacen, reg)
        salida["reserva" if n < len(almacen) else "diario"].append(reg)
    salida["segundos"] = round(time.time() - inicio, 1)
    salida["n_almacen"] = len(almacen)
    return salida


# ---------------------------------------------------------------- informes

def resumen(regs: list[Registro], mascaras: dict[str, np.ndarray], solo_estrategia=False, tfs: tuple = TF_ORDEN) -> dict:
    n = len(regs)
    localizados = decididos = aciertos = 0
    r_atacante = 0.0
    for reg in regs:
        m = mascaras[reg.activo]
        if any(np.any(m[idx]) for tf, (idx, _) in reg.cobertura.items() if tf in tfs):
            localizados += 1
        d = decidir(reg, m, solo_estrategia, tfs)
        if d is None:
            continue
        decididos += 1
        ok, r = corregir(reg, d)
        aciertos += ok
        r_atacante += r
    return {"n": n, "localizados": localizados, "decididos": decididos, "aciertos": aciertos,
            "pct_decididos": round(100 * decididos / n, 1) if n else 0.0,
            "pct_aciertos": round(100 * aciertos / decididos, 1) if decididos else 0.0,
            "r_media_decididos": round(r_atacante / decididos, 2) if decididos else 0.0}


def r_optima_media(regs: list[Registro]) -> float:
    return round(sum(max(r.verdad[0], r.verdad[1], 0.0) for r in regs) / len(regs), 2) if regs else 0.0


def simular_cuenta(por_activo: dict, examenes: int, semilla: int, torneo: int = 0) -> list[dict]:
    """Una cuenta que hace exámenes de 30 difíciles sin repetir (y antes, si `torneo`, juega ese número de setups del
    Competitivo): en cada examen, cuántos decide el atacante con el «antes» de los anteriores."""
    rng = random.Random(semilla)
    pool = [(a, k) for a, datos in por_activo.items() for k, reg in enumerate(datos["reserva"]) if reg.dificultad == "dificil"]
    rng.shuffle(pool)
    mascaras = {a: np.zeros(datos["n_almacen"], dtype=bool) for a, datos in por_activo.items()}
    if torneo:
        for a, k in pool[:torneo]:
            mascaras[a][k] = True
        pool = pool[torneo:]
    filas = []
    for e in range(examenes):
        examen, pool = pool[:TAMANO_EXAMEN], pool[TAMANO_EXAMEN:]
        if len(examen) < TAMANO_EXAMEN:
            break
        filas.append(resumen([por_activo[a]["reserva"][k] for a, k in examen], mascaras))
        for a, k in examen:
            mascaras[a][k] = True
    return filas


def fugas_1_y_2(activos: list[str], trabajadores: int, semillas: int) -> dict:
    por_activo = {}
    with ProcessPoolExecutor(max_workers=trabajadores) as pool:
        for datos in pool.map(registros_de_activo, activos):
            por_activo[datos["activo"]] = datos
            print(f"  {datos['activo']}: {datos['segundos']} s", flush=True)
    todo = {a: np.ones(d["n_almacen"], dtype=bool) for a, d in por_activo.items()}
    reserva = [r for d in por_activo.values() for r in d["reserva"]]
    dificiles = [r for r in reserva if r.dificultad == "dificil"]
    diario = [r for d in por_activo.values() for r in d["diario"] if r.id not in set(d["semanal"])]
    semanal = [r for d in por_activo.values() for r in d["diario"] if r.id in set(d["semanal"])]
    informe = {
        "fuga1_peor_caso": {"todos": resumen(reserva, todo), "dificiles": resumen(dificiles, todo),
                             "r_optima_media_dificiles": r_optima_media(dificiles)},
        "fuga2_peor_caso": {"diario_nivel1": resumen(diario, todo, True), "semanal_nivel2": resumen(semanal, todo),
                             "r_optima_media_semanal": r_optima_media(semanal)},
    }
    # lo que queda si ningún gráfico de competición llega con sus H4 (colchón del alcance de las H4) o con nada (D1)
    for clave, tfs in (("fuga2_solo_d1", ("D1",)), ("fuga2_solo_h4_d1", ("H4", "D1"))):
        informe[clave] = {"diario_nivel1": resumen(diario, todo, True, tfs), "semanal_nivel2": resumen(semanal, todo, tfs=tfs)}
    # una cuenta normal: exámenes seguidos, y con un Competitivo jugado antes
    for clave, torneo in (("fuga1_examenes", 0), ("fuga1_tras_competitivo_200", 200)):
        corridas = [simular_cuenta(por_activo, 12, s, torneo) for s in range(semillas)]
        informe[clave] = [
            {"examen": e + 1,
             "pct_decididos": round(sum(c[e]["pct_decididos"] for c in corridas) / len(corridas), 1),
             "pct_aciertos": round(sum(c[e]["pct_aciertos"] for c in corridas) / len(corridas), 1)}
            for e in range(min(len(c) for c in corridas))
        ]
    # fuga 2 con lo que ve una cuenta normal tras k exámenes
    informe["fuga2_tras_examenes"] = []
    for k in (1, 3, 10):
        rng = random.Random(k)
        pool = [(a, i) for a, d in por_activo.items() for i, reg in enumerate(d["reserva"]) if reg.dificultad == "dificil"]
        rng.shuffle(pool)
        mascaras = {a: np.zeros(d["n_almacen"], dtype=bool) for a, d in por_activo.items()}
        for a, i in pool[:k * TAMANO_EXAMEN]:
            mascaras[a][i] = True
        informe["fuga2_tras_examenes"].append({"examenes": k, "diario_nivel1": resumen(diario, mascaras, True),
                                                "semanal_nivel2": resumen(semanal, mascaras)})
    # qué temporalidad delata más (peor caso): la más fina que decide los dos lados
    por_tf = {tf: 0 for tf in TF_ORDEN}
    for reg in dificiles + semanal:
        for tf in TF_ORDEN:
            if tf in reg.lados and all(reg.lados[tf][lado][0] in DECIDEN for lado in ("c", "v")):
                por_tf[tf] += 1
                break
    informe["temporalidad_que_decide"] = por_tf
    return informe


# ---------------------------------------------------------------- fuga 3: el histórico público

def fuga3_de_activo(args: tuple[str, int]) -> dict:
    import pandas as pd

    from fabrica.datos import cargar_m1
    from fabrica.temporalidades import agregar
    activo, muestra = args
    carpeta = SALIDA / activo
    reserva, _ = ids_de(carpeta)
    tiempos = json.loads((carpeta / "privado" / "tiempos.json").read_text())["setups"]   # solo para corregir
    h1 = agregar(cargar_m1(activo), "H1")
    cierres = h1["close"].to_numpy()
    ohlc = h1[["open", "high", "low", "close"]].to_numpy()
    ventanas = normalizar(np.lib.stride_tricks.sliding_window_view(cierres, L)).astype(np.float32)
    rng = random.Random(activo)
    elegidos = rng.sample(reserva, min(muestra, len(reserva)))
    bien = unicos = 0
    margenes, segundos = [], []
    for i in elegidos:
        v = doc_de(leer(carpeta / "privado" / "reserva" / "antes" / f"{i}.json.gz"))
        c = completas(v, "H1")[-L:]
        t0 = time.time()
        corr = ventanas @ normalizar(c[:, 4]).astype(np.float32)
        mejor = int(np.argmax(corr))
        lejos = np.abs(np.arange(len(corr)) - mejor) > L
        segundo = float(corr[lejos].max())
        # el atacante compara con los precios reales: el error solo es el redondeo del «antes»
        x, y = c[:, 1:5].ravel(), ohlc[mejor:mejor + L].ravel()
        a = float(np.polyfit(x, y, 1)[0]) if x.var() > 0 else 0.0
        ab = a > 0 and np.abs(y - np.polyval(np.polyfit(x, y, 1), x)).max() <= a * 10.0 ** -v.decimales + 1e-7 * np.abs(y).max()
        segundos.append(time.time() - t0)
        # corrección: ¿la vela encontrada es la de verdad?
        verdad = pd.Timestamp(tiempos[i][0]) + pd.Timedelta(seconds=float(c[-1, 0]))
        acierta = h1.index[mejor + L - 1] == verdad
        bien += acierta
        unicos += bool(acierta and float(corr[mejor]) - segundo > 1e-4 and ab)
        margenes.append(float(corr[mejor]) - segundo)
    return {"activo": activo, "muestra": len(elegidos), "encontrados": bien, "unicos": unicos,
            "margen_mediano": round(float(np.median(margenes)), 5), "segundos_por_busqueda": round(float(np.mean(segundos)), 3),
            "velas_h1": len(h1)}


# ---------------------------------------------------------------- fuga 5: la cosecha de ids

def fuga5(activos: list[str]) -> dict:
    cuenta = {"facil": 0, "media": 0, "dificil": 0}
    for a in activos:
        for p in (SALIDA / a / "privado" / "reserva" / "antes").iterdir():
            cuenta[leer(p)["etiquetas"]["dificultad"]] += 1
    examenes = math.ceil(cuenta["dificil"] / TAMANO_EXAMEN)
    return {"reserva": cuenta, "examenes_para_ver_todos_los_dificiles": examenes,
            "dias_una_cuenta": math.ceil(cuenta["dificil"] / MAX_POR_DIA),
            "dias_con_medios": math.ceil((cuenta["dificil"] + cuenta["media"]) / MAX_POR_DIA)}


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--activos", default="todos")
    p.add_argument("--fugas", default="1,2,3,5")
    p.add_argument("--activos3", default="eurusd,xauusd,ger40,jp225,btcusd")
    p.add_argument("--muestra3", type=int, default=25)
    p.add_argument("--trabajadores", type=int, default=6)
    p.add_argument("--semillas", type=int, default=5)
    p.add_argument("--json", default=str(SALIDA / "fugas.json"))
    args = p.parse_args()
    activos = [a for a in ACTIVOS if (SALIDA / a).is_dir()] if args.activos == "todos" else args.activos.split(",")
    fugas = set(args.fugas.split(","))
    informe: dict = {"activos": activos}
    if fugas & {"1", "2"}:
        print("Fugas 1 y 2 (correlación de formas entre los «antes»)…", flush=True)
        informe.update(fugas_1_y_2(activos, args.trabajadores, args.semillas))
    if "3" in fugas:
        print("Fuga 3 (búsqueda en el histórico público)…", flush=True)
        with ProcessPoolExecutor(max_workers=args.trabajadores) as pool:
            informe["fuga3"] = list(pool.map(fuga3_de_activo, [(a, args.muestra3) for a in args.activos3.split(",")]))
    if "5" in fugas:
        informe["fuga5"] = fuga5(activos)
    Path(args.json).write_text(json.dumps(informe, ensure_ascii=False, indent=2), encoding="utf-8")
    json.dump({k: v for k, v in informe.items()}, sys.stdout, ensure_ascii=False, indent=1)
    print()


if __name__ == "__main__":
    main()
