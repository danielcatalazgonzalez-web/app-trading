"""Órdenes de la fábrica: «descargar», «rellenar», «generar» y «auditar»."""
import argparse
import secrets
from pathlib import Path

import pandas as pd

from fabrica.auditoria import ficha
from fabrica.config import ACTIVOS, INICIO_DATOS, INICIO_SETUPS
from fabrica.datos import CARPETA_DATOS, descargar, rellenar
from fabrica.generar import CARPETA_SALIDA, generar


def _activos(texto: str, parser: argparse.ArgumentParser) -> list[str]:
    if texto.strip() == "todos":
        return list(ACTIVOS)
    activos = [a.strip() for a in texto.split(",") if a.strip()]
    desconocidos = [a for a in activos if a not in ACTIVOS]
    if desconocidos:
        parser.error(f"Activos desconocidos: {', '.join(desconocidos)}")
    return activos


def _secreto(ruta: Path) -> bytes:
    """Clave local con la que se calculan los ids. Se crea la primera vez y nunca se sube a GitHub."""
    if not ruta.exists():
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text(secrets.token_hex(32))
        print(f"Creado el secreto de los ids en {ruta}. Guárdalo: si se pierde, cambian todos los ids.")
    return ruta.read_text().strip().encode("utf-8")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="fabrica", description="Fábrica de setups")
    ordenes = parser.add_subparsers(dest="orden", required=True)

    d = ordenes.add_parser("descargar", help="Descarga velas de 1 minuto por meses")
    d.add_argument("--activos", required=True, help="p. ej. xauusd,eurusd,btcusd, o «todos»")
    d.add_argument("--desde", default=INICIO_DATOS, help="mes inicial, AAAA-MM")
    d.add_argument("--hasta", required=True, help="último mes ya terminado, AAAA-MM")
    d.add_argument("--datos", default=str(CARPETA_DATOS))

    r = ordenes.add_parser("rellenar", help="Completa con Dukascopy los minutos que faltan en meses ya descargados")
    r.add_argument("--activos", required=True, help="p. ej. xauusd,eurusd")
    r.add_argument("--desde", required=True, help="mes inicial, AAAA-MM")
    r.add_argument("--hasta", required=True, help="mes final, AAAA-MM")
    r.add_argument("--datos", default=str(CARPETA_DATOS))

    g = ordenes.add_parser("generar", help="Genera los setups y el informe")
    g.add_argument("--activos", required=True, help="p. ej. xauusd,eurusd, o «todos»")
    g.add_argument("--desde", default=str(INICIO_SETUPS.date()), help="AAAA-MM-DD")
    g.add_argument("--hasta", required=True, help="AAAA-MM-DD (no incluido)")
    g.add_argument("--max-por-grupo", type=int, default=500)
    g.add_argument("--datos", default=str(CARPETA_DATOS))
    g.add_argument("--salida", default=str(CARPETA_SALIDA))
    g.add_argument("--secreto", default=str(CARPETA_DATOS.parent / "secreto-ids.txt"),
                   help="fichero con la clave de los ids (se crea si no existe)")

    a = ordenes.add_parser("auditar", help="Muestra la fecha y los precios reales de un setup (para TradingView)")
    a.add_argument("--id", required=True)
    a.add_argument("--salida", default=str(CARPETA_SALIDA))

    args = parser.parse_args(argv)
    if args.orden == "auditar":
        _auditar(args.id, Path(args.salida))
        return
    activos = _activos(args.activos, parser)
    if args.orden == "descargar":
        mes_actual = pd.Period(pd.Timestamp.now(tz="UTC").strftime("%Y-%m"), "M")
        if pd.Period(args.hasta, "M") >= mes_actual:
            parser.error("--hasta tiene que ser un mes ya terminado")
        fallidos = []
        for activo in activos:   # un activo que falla no para a los demás
            try:
                nuevos = descargar(activo, args.desde, args.hasta, Path(args.datos))
            except Exception as error:
                fallidos.append(activo)
                print(f"{activo}: FALLO {type(error).__name__}: {error}", flush=True)
                continue
            print(f"{activo}: {len(nuevos)} meses nuevos", flush=True)
        if fallidos:
            print(f"No se han podido descargar: {', '.join(fallidos)}")
            raise SystemExit(1)
    elif args.orden == "rellenar":
        for activo in activos:
            anadidas = rellenar(activo, args.desde, args.hasta, Path(args.datos))
            print(f"{activo}: {sum(anadidas.values())} velas añadidas ({anadidas})")
    else:
        informe = generar(activos, pd.Timestamp(args.desde, tz="UTC"), pd.Timestamp(args.hasta, tz="UTC"),
                          args.max_por_grupo, _secreto(Path(args.secreto)), Path(args.datos), Path(args.salida))
        print(f"Setups generados: {informe['total_setups']}")
        print(f"Dificultad: {informe['dificultad']}")
        for aviso in informe["avisos"]:
            print(f"AVISO: {aviso}")


def _auditar(id_setup: str, salida: Path) -> None:
    f = ficha(id_setup, salida)
    momento = pd.Timestamp(f["momento_utc"])
    print(f"Setup {f['id']} ({f['activo']}, {f['estilo']}, {f['estrategia']}, {f['direccion']})")
    print(f"Momento del setup: {momento:%Y-%m-%d %H:%M} UTC (cierre de la vela de señal)")
    print(f"En TradingView: {f['simbolo_tradingview']}")
    print(f"Precio de entrada: {f['precio_entrada']}")
    print(f"Stop: {f['stop']}")
    print(f"Objetivo: {f['objetivo']}")
    if f["reserva"]:
        print("Atención: es un setup de la reserva (de ella salen el examen y el Competitivo).")


if __name__ == "__main__":
    main()
