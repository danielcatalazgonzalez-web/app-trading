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

# Lo que la app recibe no debe servir para encontrar el setup en los datos públicos (HistData, Binance) y saber cómo
# acabó (auditoría del 2026-11-04, §3.2.3; decisión del autor: «todo»):
# - el día de la semana es siempre el mismo (la app ya no lo enseña). La hora sigue siendo la real: redondearla
#   descuadraba las velas de 1 h, que van a su distancia real del momento. Ojo: esas distancias (y los huecos del fin
#   de semana) aún dejan deducir el minuto y el día, así que el día fijo solo quita el dato directo;
# - los precios (y el stop y el objetivo) van multiplicados por un factor fijo de cada setup, entre 0,8 y 1,25, que sale
#   del secreto de los ids: el precio exacto ya no es una clave de búsqueda (la forma de las velas sí se puede buscar
#   por correlación, así que esto lo encarece, no lo impide). La R no cambia (va en unidades de stop), y el registro
#   privado guarda el factor para la ficha de auditoría;
# - el volumen, relativo a su media en las velas del «antes»: el real, con 4 decimales, era una clave directa.
DIA_FIJO = 2            # miércoles (0 = lunes)
ESCALA_MIN, ESCALA_MAX = 0.8, 1.25
DECIMALES_VOLUMEN = 2


def id_estable(secreto: bytes, *partes: str) -> str:
    """Id de 12 caracteres: siempre el mismo para el mismo setup, imposible de adivinar sin el secreto."""
    resumen = hmac.new(secreto, "|".join(partes).encode("utf-8"), hashlib.sha256).digest()
    return "".join(ALFABETO[b % len(ALFABETO)] for b in resumen[:12])


def escala_de(secreto: bytes, id_setup: str) -> float:
    """El factor de los precios de un setup: siempre el mismo, repartido en escala logarítmica entre 0,8 y 1,25."""
    resumen = hmac.new(secreto, f"escala|{id_setup}".encode("utf-8"), hashlib.sha256).digest()
    u = int.from_bytes(resumen[:8], "big") / 2 ** 64
    return round(ESCALA_MIN * (ESCALA_MAX / ESCALA_MIN) ** u, 4)


def bases_volumen(velas: dict[str, pd.DataFrame]) -> dict[str, float]:
    """El volumen medio de cada temporalidad del «antes» (0 si no hay): la base del volumen relativo."""
    return {tf: (float(v["volume"].mean()) if len(v) else 0.0) for tf, v in velas.items()}


def a_filas(velas: pd.DataFrame, momento: pd.Timestamp, entrada: float, activo: Activo, escala: float,
            base_volumen: float) -> list[list]:
    """[segundos respecto al momento, open, high, low, close, volumen]: los precios como distancia a la entrada,
    escalados, y el volumen relativo a `base_volumen` (0 sin volumen)."""
    segundos = (velas.index.asi8 - momento.value) // 1_000_000_000
    precios = ((velas[["open", "high", "low", "close"]].to_numpy() - entrada) / activo.tamano_unidad * escala).round(activo.decimales)
    bruto = velas["volume"].to_numpy()
    volumen = (bruto / base_volumen).round(DECIMALES_VOLUMEN) if base_volumen > 0 else bruto * 0.0
    return [[int(t), *(float(x) for x in p), float(v)] for t, p, v in zip(segundos, precios, volumen)]


def _direccion(s: SetupFinal) -> str:
    return "compra" if s.direccion == 1 else "venta"


def documento_antes(s: SetupFinal, velas_antes: dict[str, pd.DataFrame], activo: Activo, escala: float = 1.0) -> dict:
    bases = bases_volumen(velas_antes)
    return {
        "v": 1, "id": s.id, "activo": activo.id, "nombre": activo.nombre, "familia": activo.familia,
        "estilo": s.estilo, "estrategia": s.estrategia, "direccion": _direccion(s),
        "unidad": activo.unidad, "decimales": activo.decimales,
        "stop": round(s.dist_stop / activo.tamano_unidad * escala, activo.decimales),
        "objetivo": round(s.dist_objetivo / activo.tamano_unidad * escala, activo.decimales),
        "ratio": s.ratio,
        "dia_semana": DIA_FIJO, "hora_utc": s.momento.strftime("%H:%M"),
        "etiquetas": s.etiquetas,
        "velas": {tf: a_filas(v, s.momento, s.entrada, activo, escala, bases[tf]) for tf, v in velas_antes.items()},
    }


def _resultado(r: Resultado) -> dict:
    return {"r": r.r, "toca": r.toca, "minutos": r.minutos}


def documento_despues(s: SetupFinal, velas_despues: dict[str, pd.DataFrame], activo: Activo, escala: float = 1.0,
                      bases: dict[str, float] | None = None) -> dict:
    """Con la misma escala y las bases de volumen del «antes» (`bases`), así las velas siguen a las de antes."""
    propias = bases_volumen(velas_despues)
    return {
        "v": 1, "id": s.id,
        "velas": {tf: a_filas(v, s.momento, s.entrada, activo, escala, (bases or {}).get(tf, propias[tf]))
                  for tf, v in velas_despues.items()},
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
