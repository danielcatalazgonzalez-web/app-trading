"""Configuración de activos, estilos y temporalidades."""
from dataclasses import dataclass

import pandas as pd

COLUMNAS_VELA = ["open", "high", "low", "close", "volume"]


@dataclass(frozen=True)
class Activo:
    id: str
    nombre: str
    familia: str            # "divisas" | "metales" | "indices" | "cripto"
    fuente: str             # "histdata" | "binance" | "dukascopy"
    simbolo_fuente: str     # nombre del activo en la fuente de datos
    unidad: str             # lo que ve el usuario: "pips", "$", "puntos"
    tamano_unidad: float    # cuánto precio es 1 unidad (1 pip de EUR/USD = 0.0001)
    decimales: int          # decimales al expresar distancias en unidades
    spread: float           # spread típico, en unidades (o en % del precio)
    spread_en_porcentaje: bool = False
    zona_horario: str = "America/New_York"   # zona que marca sus cierres de mercado

    def spread_en_precio(self, precio: float) -> float:
        """Spread típico expresado en precio."""
        if self.spread_en_porcentaje:
            return precio * self.spread / 100
        return self.spread * self.tamano_unidad


ACTIVOS: dict[str, Activo] = {
    a.id: a
    for a in [
        Activo("xauusd", "Oro", "metales", "histdata", "XAUUSD", "$", 1.0, 2, 0.30),
        Activo("eurusd", "EUR/USD", "divisas", "histdata", "EURUSD", "pips", 0.0001, 1, 1.0),
        Activo("btcusd", "Bitcoin", "cripto", "binance", "BTCUSDT", "$", 1.0, 2, 0.05,
               spread_en_porcentaje=True),
    ]
}


@dataclass(frozen=True)
class Estilo:
    id: str
    tf_entrada: str
    tf_contexto: str
    duracion_max: pd.Timedelta | None   # intradía: 8 horas
    dias_trading_max: int | None        # swing: 10 días de trading
    graficos_defecto: tuple[str, str, str]


ESTILOS: dict[str, Estilo] = {
    "intradia": Estilo("intradia", "M5", "H1", pd.Timedelta(hours=8), None, ("M1", "M15", "H1")),
    "swing": Estilo("swing", "H1", "D1", None, 10, ("H1", "H4", "D1")),
}

TEMPORALIDADES = ("M1", "M5", "M15", "M30", "H1", "H4", "D1")
MINUTOS_TF = {"M1": 1, "M5": 5, "M15": 15, "M30": 30, "H1": 60, "H4": 240, "D1": 1440}
TF_ALINEADAS_NY = ("H4", "D1")   # siguen el día de trading, que empieza a las 17:00 de Nueva York

VELAS_ANTES = 500
MAX_VELAS_DESPUES = 1000
MARGEN_VELAS_DESPUES = 20
FRACCION_RESERVA = 0.10
INICIO_DATOS = "2018-01"
INICIO_SETUPS = pd.Timestamp("2020-01-01", tz="UTC")
