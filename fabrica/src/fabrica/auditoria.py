"""Ficha real de un setup (activo, fecha y precios) sacada del registro privado, para compararlo con TradingView."""
import csv
import gzip
import json
from pathlib import Path

from fabrica.config import ACTIVOS

SIMBOLOS_TRADINGVIEW = {"xauusd": "OANDA:XAUUSD", "eurusd": "OANDA:EURUSD", "btcusd": "BINANCE:BTCUSDT"}


def ficha(id_setup: str, salida: Path) -> dict:
    with open(salida / "auditoria" / "setups.csv", newline="", encoding="utf-8") as f:
        fila = next((r for r in csv.DictReader(f) if r["id"] == id_setup), None)
    if fila is None:
        raise KeyError(f"No existe el setup {id_setup} en el registro de auditoría")
    reserva = fila["reserva"] == "True"
    carpeta = salida / "privado" / "reserva" / "antes" if reserva else salida / "publico" / "antes"
    antes = json.loads(gzip.decompress((carpeta / f"{id_setup}.json.gz").read_bytes()))
    activo = ACTIVOS[fila["activo"]]
    signo = 1 if fila["direccion"] == "1" else -1
    entrada = float(fila["precio_entrada"])
    return {
        "id": id_setup,
        "activo": activo.nombre,
        "simbolo_tradingview": SIMBOLOS_TRADINGVIEW.get(activo.id, activo.simbolo_fuente),
        "estilo": fila["estilo"],
        "estrategia": fila["estrategia"],
        "direccion": "compra" if signo == 1 else "venta",
        "momento_utc": fila["momento_utc"],
        "precio_entrada": entrada,
        "stop": round(entrada - signo * antes["stop"] * activo.tamano_unidad, 6),
        "objetivo": round(entrada + signo * antes["objetivo"] * activo.tamano_unidad, 6),
        "reserva": reserva,
    }
