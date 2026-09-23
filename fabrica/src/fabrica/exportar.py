"""Convierte los setups en los ficheros que usará la app."""
import gzip
import hashlib
import hmac
import json
from pathlib import Path

import pandas as pd

from fabrica.config import Activo
from fabrica.modelo import SetupFinal
from fabrica.resultado import Resultado

ALFABETO = "abcdefghijkmnpqrstuvwxyz23456789"   # sin 0, 1, l ni o para evitar confusiones


def id_estable(secreto: bytes, *partes: str) -> str:
    """Id de 12 caracteres: siempre el mismo para el mismo setup, imposible de adivinar sin el secreto."""
    resumen = hmac.new(secreto, "|".join(partes).encode("utf-8"), hashlib.sha256).digest()
    return "".join(ALFABETO[b % len(ALFABETO)] for b in resumen[:12])


def a_filas(velas: pd.DataFrame, momento: pd.Timestamp, entrada: float, activo: Activo) -> list[list]:
    """[segundos respecto al momento, open, high, low, close, volumen] con precios como distancia a la entrada."""
    segundos = (velas.index.asi8 - momento.value) // 1_000_000_000
    precios = ((velas[["open", "high", "low", "close"]].to_numpy() - entrada) / activo.tamano_unidad).round(activo.decimales)
    volumen = velas["volume"].to_numpy().round(4)
    return [[int(t), *(float(x) for x in p), float(v)] for t, p, v in zip(segundos, precios, volumen)]


def _direccion(s: SetupFinal) -> str:
    return "compra" if s.direccion == 1 else "venta"


def documento_antes(s: SetupFinal, velas_antes: dict[str, pd.DataFrame], activo: Activo) -> dict:
    return {
        "v": 1, "id": s.id, "activo": activo.id, "nombre": activo.nombre, "familia": activo.familia,
        "estilo": s.estilo, "estrategia": s.estrategia, "direccion": _direccion(s),
        "unidad": activo.unidad, "decimales": activo.decimales,
        "stop": round(s.dist_stop / activo.tamano_unidad, activo.decimales),
        "objetivo": round(s.dist_objetivo / activo.tamano_unidad, activo.decimales),
        "ratio": s.ratio,
        "dia_semana": int(s.momento.dayofweek), "hora_utc": s.momento.strftime("%H:%M"),
        "etiquetas": s.etiquetas,
        "velas": {tf: a_filas(v, s.momento, s.entrada, activo) for tf, v in velas_antes.items()},
    }


def _resultado(r: Resultado) -> dict:
    return {"r": r.r, "toca": r.toca, "minutos": r.minutos}


def documento_despues(s: SetupFinal, velas_despues: dict[str, pd.DataFrame], activo: Activo) -> dict:
    return {
        "v": 1, "id": s.id,
        "velas": {tf: a_filas(v, s.momento, s.entrada, activo) for tf, v in velas_despues.items()},
        "compra": _resultado(s.compra), "venta": _resultado(s.venta),
    }


def entrada_catalogo(s: SetupFinal) -> dict:
    return {"id": s.id, "estrategia": s.estrategia, "direccion": _direccion(s), "etiquetas": s.etiquetas}


def escribir_json_gz(ruta: Path, datos) -> int:
    """Escribe JSON comprimido (idéntico byte a byte con los mismos datos). Devuelve el tamaño."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
    contenido = gzip.compress(texto.encode("utf-8"), mtime=0)
    ruta.write_bytes(contenido)
    return len(contenido)
