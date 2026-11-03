"""Valores de referencia de los indicadores del hito 4 (spec 2026-11-03-hito-4-indicadores-design.md, §7).

Escritos desde el código de referencia de Pine (ta.wma, ta.sar, ta.supertrend, ta.dmi, ta.stoch, ta.cci) en bucles
sencillos, sin compartir nada con el núcleo (TypeScript) ni con la fábrica. Toma las velas de los 9 casos de
nucleo/test/referencias/indicadores.json y guarda las últimas 200 cifras de cada serie.
"""
import json
import math
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
ORIGEN = RAIZ / "nucleo" / "test" / "referencias" / "indicadores.json"
DESTINO = RAIZ / "nucleo" / "test" / "referencias" / "indicadores-nuevos.json"
ULTIMAS = 200


def sma(valores: list, n: int) -> list:
    salida = []
    for i in range(len(valores)):
        ventana = valores[i - n + 1:i + 1] if i >= n - 1 else None
        salida.append(None if ventana is None or any(v is None for v in ventana) else sum(ventana) / n)
    return salida


def suavizar(valores: list, n: int, alfa: float) -> list:
    """Media exponencial que arranca con la media simple de los n primeros valores (ta.ema y ta.rma)."""
    salida = [None] * len(valores)
    p = next((i for i, v in enumerate(valores) if v is not None), None)
    if p is None or len(valores) - p < n:
        return salida
    anterior = sum(valores[p:p + n]) / n
    salida[p + n - 1] = anterior
    for i in range(p + n, len(valores)):
        anterior = alfa * valores[i] + (1 - alfa) * anterior
        salida[i] = anterior
    return salida


def ema(valores: list, n: int) -> list:
    return suavizar(valores, n, 2 / (n + 1))


def rma(valores: list, n: int) -> list:
    return suavizar(valores, n, 1 / n)


def rango_verdadero(h: list, l: list, c: list, primera: bool) -> list:
    """TR; la vela 0 vale máximo − mínimo (ta.tr(true), el de ta.atr) o no tiene valor (ta.tr, el de ta.dmi)."""
    tr = [h[0] - l[0] if primera else None]
    for i in range(1, len(c)):
        tr.append(max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1])))
    return tr


def atr(h: list, l: list, c: list, n: int) -> list:
    return rma(rango_verdadero(h, l, c, True), n)


def wma(valores: list, n: int) -> list:
    pesos = sum(range(1, n + 1))
    return [None if i < n - 1 else sum(valores[i - n + 1 + j] * (j + 1) for j in range(n)) / pesos
            for i in range(len(valores))]


def keltner(h, l, c, n=20, multiplicador=2.0, n_atr=10):
    media = ema(c, n)
    rango = atr(h, l, c, n_atr)
    sup = [None if m is None or r is None else m + multiplicador * r for m, r in zip(media, rango)]
    inf = [None if m is None or r is None else m - multiplicador * r for m, r in zip(media, rango)]
    return media, sup, inf


def donchian(h, l, n=20):
    sup = [None if i < n - 1 else max(h[i - n + 1:i + 1]) for i in range(len(h))]
    inf = [None if i < n - 1 else min(l[i - n + 1:i + 1]) for i in range(len(l))]
    media = [None if s is None else (s + b) / 2 for s, b in zip(sup, inf)]
    return sup, inf, media


def sar(h, l, c, inicio=0.02, paso=0.02, maximo=0.2):
    salida = [None]
    resultado = extremo = acel = None
    abajo = False
    for i in range(1, len(c)):
        primera = False
        if i == 1:
            abajo = c[1] > c[0]
            extremo = h[1] if abajo else l[1]
            resultado = l[0] if abajo else h[0]
            primera = True
            acel = inicio
        resultado = resultado + acel * (extremo - resultado)
        if abajo:
            if resultado > l[i]:
                primera, abajo = True, False
                resultado = max(h[i], extremo)
                extremo, acel = l[i], inicio
        elif resultado < h[i]:
            primera, abajo = True, True
            resultado = min(l[i], extremo)
            extremo, acel = h[i], inicio
        if not primera:
            if abajo and h[i] > extremo:
                extremo, acel = h[i], min(acel + paso, maximo)
            elif not abajo and l[i] < extremo:
                extremo, acel = l[i], min(acel + paso, maximo)
        if abajo:
            resultado = min(resultado, l[i - 1], *([l[i - 2]] if i > 1 else []))
        else:
            resultado = max(resultado, h[i - 1], *([h[i - 2]] if i > 1 else []))
        salida.append(resultado)
    return salida


def supertrend(h, l, c, n_atr=10, factor=3.0):
    rango = atr(h, l, c, n_atr)
    linea, alcista = [], []
    sup_ant = inf_ant = st_ant = None
    for i in range(len(c)):
        if rango[i] is None:
            linea.append(None)
            alcista.append(None)
            continue
        medio = (h[i] + l[i]) / 2
        sup, inf = medio + factor * rango[i], medio - factor * rango[i]
        if sup_ant is not None:   # en la primera vela con ATR, sus bandas (con precios positivos, el nz() de Pine)
            inf = inf if inf > inf_ant or c[i - 1] < inf_ant else inf_ant
            sup = sup if sup < sup_ant or c[i - 1] > sup_ant else sup_ant
        if i == 0 or rango[i - 1] is None:
            direccion = 1
        elif st_ant == sup_ant:
            direccion = -1 if c[i] > sup else 1
        else:
            direccion = 1 if c[i] < inf else -1
        st = inf if direccion == -1 else sup
        linea.append(st)
        alcista.append(1 if direccion == -1 else 0)
        sup_ant, inf_ant, st_ant = sup, inf, st
    return linea, alcista


def dmi(h, l, c, n_di=14, n_adx=14):
    mas_dm, menos_dm = [None], [None]
    for i in range(1, len(c)):
        sube, baja = h[i] - h[i - 1], l[i - 1] - l[i]
        mas_dm.append(sube if sube > baja and sube > 0 else 0.0)
        menos_dm.append(baja if baja > sube and baja > 0 else 0.0)
    tr = rma(rango_verdadero(h, l, c, False), n_di)
    rm_mas, rm_menos = rma(mas_dm, n_di), rma(menos_dm, n_di)

    def di(rm):
        salida, anterior = [], None
        for r, t in zip(rm, tr):
            if r is not None and t is not None and t != 0:
                anterior = 100 * r / t
            salida.append(anterior if r is not None and t is not None else None)
        return salida

    mas, menos = di(rm_mas), di(rm_menos)
    dx = [None if a is None or b is None else abs(a - b) / ((a + b) or 1) for a, b in zip(mas, menos)]
    adx = [None if v is None else 100 * v for v in rma(dx, n_adx)]
    return mas, menos, adx


def estocastico_crudo(valor, altos, bajos, n):
    salida = []
    for i in range(len(valor)):
        if i < n - 1 or any(x is None for x in altos[i - n + 1:i + 1]) or valor[i] is None:
            salida.append(None)
            continue
        alto, bajo = max(altos[i - n + 1:i + 1]), min(bajos[i - n + 1:i + 1])
        salida.append(None if alto == bajo else 100 * (valor[i] - bajo) / (alto - bajo))
    return salida


def estocastico(h, l, c, n=14, suavizado_k=1, n_d=3):
    k = sma(estocastico_crudo(c, h, l, n), suavizado_k)
    return k, sma(k, n_d)


def rsi(c, n=14):
    subidas = [None] + [max(c[i] - c[i - 1], 0) for i in range(1, len(c))]
    bajadas = [None] + [max(c[i - 1] - c[i], 0) for i in range(1, len(c))]
    s, b = rma(subidas, n), rma(bajadas, n)
    return [None if x is None else 100.0 if y == 0 else 100 - 100 / (1 + x / y) for x, y in zip(s, b)]


def stoch_rsi(c, k=3, d=3, n_rsi=14, n=14):
    r = rsi(c, n_rsi)
    linea_k = sma(estocastico_crudo(r, r, r, n), k)
    return linea_k, sma(linea_k, d)


def cci(h, l, c, n=20):
    tipico = [(a + b + x) / 3 for a, b, x in zip(h, l, c)]
    media = sma(tipico, n)
    salida = []
    for i, m in enumerate(media):
        if m is None:
            salida.append(None)
            continue
        desviacion = sum(abs(t - m) for t in tipico[i - n + 1:i + 1]) / n
        salida.append(None if desviacion == 0 else (tipico[i] - m) / (0.015 * desviacion))
    return salida


def ultimas(serie: list) -> list:
    return [None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v) for v in serie[-ULTIMAS:]]


def series(velas: list) -> dict:
    h, l, c = [v[1] for v in velas], [v[2] for v in velas], [v[3] for v in velas]
    kc = keltner(h, l, c)
    dc = donchian(h, l)
    st = supertrend(h, l, c)
    dm = dmi(h, l, c)
    rapido, lento = estocastico(h, l, c), estocastico(h, l, c, 14, 3, 3)
    sr = stoch_rsi(c)
    return {
        "wma20": wma(c, 20), "kc_media": kc[0], "kc_sup": kc[1], "kc_inf": kc[2],
        "dc_sup": dc[0], "dc_inf": dc[1], "dc_media": dc[2], "sar": sar(h, l, c),
        "st_linea": st[0], "st_alcista": st[1], "dmi_mas": dm[0], "dmi_menos": dm[1], "adx": dm[2],
        "est_k": rapido[0], "est_d": rapido[1], "est_lento_k": lento[0], "est_lento_d": lento[1],
        "srsi_k": sr[0], "srsi_d": sr[1], "cci20": cci(h, l, c),
    }


def main() -> None:
    origen = json.loads(ORIGEN.read_text(encoding="utf-8"))
    casos = [{"setup": caso["setup"], "activo": caso["activo"], "tf": caso["tf"],
              "series": {nombre: ultimas(s) for nombre, s in series(caso["velas"]).items()}}
             for caso in origen["casos"]]
    DESTINO.write_text(json.dumps({"v": 1, "casos": casos}, separators=(",", ":")), encoding="utf-8")
    print(f"Escrito {DESTINO} ({DESTINO.stat().st_size // 1024} KB, {len(casos)} casos)")


if __name__ == "__main__":
    main()
