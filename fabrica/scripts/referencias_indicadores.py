"""Valores de referencia de los indicadores: el núcleo (TypeScript) tiene que calcular lo mismo que la fábrica.

Toma el primer setup de 3 catálogos (uno por activo) y aplica fabrica.indicadores a sus velas de «antes»
en 3 temporalidades. Guarda las velas de entrada y las últimas 200 cifras de cada serie.
"""
import gzip
import json
import math
from pathlib import Path

import pandas as pd

from fabrica import indicadores as ind
from fabrica.estrategias import ESTRATEGIAS

RAIZ = Path(__file__).resolve().parents[2]
SALIDA = RAIZ / "fabrica" / "salida"
DESTINO = RAIZ / "nucleo" / "test" / "referencias" / "indicadores.json"
CATALOGOS = ["xauusd-intradia", "eurusd-swing", "btcusd-intradia"]
TEMPORALIDADES = ["M5", "H1", "D1"]
ULTIMAS = 200


def leer_gz(ruta: Path):
    return json.loads(gzip.decompress(ruta.read_bytes()))


def lista(serie: pd.Series) -> list:
    return [None if math.isnan(v) else float(v) for v in serie.iloc[-ULTIMAS:]]


def series(velas: list[list[float]]) -> dict[str, list]:
    df = pd.DataFrame(velas, columns=["t", "open", "high", "low", "close", "volume"])
    c = df["close"]
    m = ind.macd(c)
    b = ind.bollinger(c)
    return {
        "sma20": lista(ind.sma(c, 20)),
        "ema9": lista(ind.ema(c, 9)),
        "ema21": lista(ind.ema(c, 21)),
        "ema50": lista(ind.ema(c, 50)),
        "ema200": lista(ind.ema(c, 200)),
        "rsi14": lista(ind.rsi(c, 14)),
        "macd": lista(m["macd"]),
        "macd_senal": lista(m["senal"]),
        "macd_hist": lista(m["hist"]),
        "bb_media": lista(b["media"]),
        "bb_sup": lista(b["sup"]),
        "bb_inf": lista(b["inf"]),
        "atr14": lista(ind.atr(df["high"], df["low"], c, 14)),
    }


def main() -> None:
    casos = []
    for nombre in CATALOGOS:
        carpeta = SALIDA / nombre.split("-")[0]   # cada activo, en su carpeta (spec del hito 10, §6)
        catalogo = leer_gz(carpeta / "publico" / "catalogo" / f"{nombre}.json.gz")
        setup = catalogo["setups"][0]["id"]
        antes = leer_gz(carpeta / "publico" / "antes" / f"{setup}.json.gz")
        for tf in TEMPORALIDADES:
            velas = antes["velas"][tf]
            casos.append({"setup": setup, "activo": antes["activo"], "tf": tf,
                          "velas": [v[1:5] for v in velas], "series": series(velas)})
    estrategias = [{"id": e.id, "nombre": e.nombre, "ratio": e.ratio, "indicadores": list(e.indicadores),
                    "rebote": e.rebote} for e in ESTRATEGIAS.values()]
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    DESTINO.write_text(json.dumps({"v": 1, "estrategias": estrategias, "casos": casos}, separators=(",", ":")),
                       encoding="utf-8")
    print(f"Escrito {DESTINO} ({DESTINO.stat().st_size // 1024} KB, {len(casos)} casos)")


if __name__ == "__main__":
    main()
