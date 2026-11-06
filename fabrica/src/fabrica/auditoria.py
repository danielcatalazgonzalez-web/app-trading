"""Ficha real de un setup (activo, fecha y precios) sacada del registro privado, para compararlo con TradingView."""
import csv
import gzip
import json
from pathlib import Path

from fabrica.config import ACTIVOS


def _buscar(id_setup: str, salida: Path) -> tuple[dict, Path]:
    """La fila del setup en el registro de su activo (cada activo tiene su carpeta) y esa carpeta."""
    for registro in sorted(salida.glob("*/auditoria.csv")):
        with open(registro, newline="", encoding="utf-8") as f:
            fila = next((r for r in csv.DictReader(f) if r.get("id") == id_setup), None)
        if fila is not None:
            return fila, registro.parent
    raise KeyError(f"No existe el setup {id_setup} en el registro de auditoría")


def ficha(id_setup: str, salida: Path) -> dict:
    fila, carpeta_activo = _buscar(id_setup, salida)
    reserva = fila["reserva"] == "True"
    carpeta = carpeta_activo / "privado" / "reserva" / "antes" if reserva else carpeta_activo / "publico" / "antes"
    antes = json.loads(gzip.decompress((carpeta / f"{id_setup}.json.gz").read_bytes()))
    activo = ACTIVOS[fila["activo"]]
    signo = 1 if fila["direccion"] == "1" else -1
    entrada = float(fila["precio_entrada"])
    # el «antes» lleva las distancias escaladas (auditoría del 2026-11-04, §3.2.3); un registro anterior no tiene escala
    escala = float(fila.get("escala") or 1.0)
    return {
        "id": id_setup,
        "activo": activo.nombre,
        "simbolo_tradingview": activo.tradingview or activo.simbolo_fuente,
        "estilo": fila["estilo"],
        "estrategia": fila["estrategia"],
        "direccion": "compra" if signo == 1 else "venta",
        "momento_utc": fila["momento_utc"],
        "precio_entrada": entrada,
        "stop": round(entrada - signo * antes["stop"] / escala * activo.tamano_unidad, 6),
        "objetivo": round(entrada + signo * antes["objetivo"] / escala * activo.tamano_unidad, 6),
        "reserva": reserva,
    }
