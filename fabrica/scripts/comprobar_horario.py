"""¿Están bien las horas de cada activo? (spec del hito 10, §9)

Para cada activo con datos, muestra en la hora local de su mercado las pausas diarias (huecos de 30 minutos o
más) de dos semanas de enero y dos de julio de 2019, 2022 y 2025. Si la conversión a UTC es correcta, la pausa
cae a la misma hora local en invierno y en verano; si se mueve una hora entre enero y julio, hay que revisarla.

    uv run python scripts/comprobar_horario.py [ids separados por comas]
"""
import sys
from collections import Counter
from pathlib import Path

import pandas as pd

from fabrica.config import ACTIVOS
from fabrica.datos import CARPETA_DATOS
from fabrica.horario import huecos_locales

ANIOS = (2019, 2022, 2025)
MIN_DIAS = 4
FECHAS = {"enero": "01-13", "julio": "07-14"}


def lunes(fecha: str) -> pd.Timestamp:
    """El primer lunes desde esa fecha."""
    dia = pd.Timestamp(fecha)
    return dia + pd.Timedelta(days=(7 - dia.dayofweek) % 7)


def pausas_semana(id_: str, inicio: pd.Timestamp) -> Counter:
    """Pausas de lunes a viernes de esa semana, a la media hora más cercana: {"17:00-18:00": días en que aparece}."""
    zona = ACTIVOS[id_].zona_horario
    meses = {(inicio - pd.Timedelta(days=1)).strftime("%Y-%m"), (inicio + pd.Timedelta(days=6)).strftime("%Y-%m")}
    rutas = [CARPETA_DATOS / id_ / f"{mes}.parquet" for mes in sorted(meses)]
    if not all(r.exists() for r in rutas):
        return Counter()
    tiempos = pd.concat(pd.read_parquet(r) for r in rutas).sort_index().index
    cuenta: Counter = Counter()
    # la semana de una vez (de lunes a sábado), para no partir las pausas que cruzan la medianoche
    for a, b in huecos_locales(tiempos, zona, str(inicio.date()), str((inicio + pd.Timedelta(days=5)).date())):
        cuenta[f"{a.round('30min'):%H:%M}-{b.round('30min'):%H:%M}"] += 1   # 16:59 y 17:00 son la misma pausa
    return cuenta


def pausas(id_: str, inicio: pd.Timestamp) -> Counter:
    """Las pausas de dos semanas seguidas (10 días de mercado): una semana rara, como la de un festivo, no engaña."""
    return pausas_semana(id_, inicio) + pausas_semana(id_, inicio + pd.Timedelta(days=7))


def principal(c: Counter) -> str | None:
    """La pausa diaria: la que más se repite, si sale al menos 4 de los 10 días (si no, son huecos sueltos)."""
    return c.most_common(1)[0][0] if c and c.most_common(1)[0][1] >= MIN_DIAS else None


def main(ids: list[str]) -> None:
    resumen = {}
    for id_ in ids:
        if not (CARPETA_DATOS / id_).exists():
            continue
        print(f"\n{id_} ({ACTIVOS[id_].nombre}, hora de {ACTIVOS[id_].zona_horario})")
        bien = True
        for anio in ANIOS:
            vistas = {nombre: pausas(id_, lunes(f"{anio}-{fecha}")) for nombre, fecha in FECHAS.items()}
            texto = " | ".join(f"{n}: " + (", ".join(f"{p} ×{k}" for p, k in c.most_common(3)) or "sin pausas")
                               for n, c in vistas.items())
            print(f"  {anio}  {texto}")
            if principal(vistas["enero"]) != principal(vistas["julio"]):
                bien = False
        resumen[id_] = "OK" if bien else "REVISAR"
    print("\nResultado:")
    for id_, estado in resumen.items():
        print(f"  {id_:9} {estado}")


if __name__ == "__main__":
    main(sys.argv[1].split(",") if len(sys.argv) > 1 else list(ACTIVOS))
