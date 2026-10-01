"""Configuración de activos, estilos y temporalidades."""
from dataclasses import dataclass

import pandas as pd

COLUMNAS_VELA = ["open", "high", "low", "close", "volume"]


FAMILIAS = ("divisas", "cruces", "metales", "materias_primas", "indices", "cripto")   # en este orden en la app


@dataclass(frozen=True)
class Activo:
    id: str
    nombre: str
    familia: str            # una de FAMILIAS
    fuente: str             # "histdata" | "binance" | "dukascopy"
    simbolo_fuente: str     # nombre del activo en la fuente de datos
    unidad: str             # lo que ve el usuario: "pips", "$", "puntos"
    tamano_unidad: float    # cuánto precio es 1 unidad (1 pip de EUR/USD = 0.0001)
    decimales: int          # decimales al expresar distancias en unidades
    spread: float           # spread típico, en unidades (o en % del precio)
    spread_en_porcentaje: bool = False
    zona_horario: str = "America/New_York"   # zona del mercado: su horario habitual y sus huecos
    alias: tuple[str, ...] = ()              # otras formas de buscarlo en la app, en minúsculas y sin tildes
    tradingview: str = ""                    # símbolo para comparar en TradingView (fabrica auditar)

    def spread_en_precio(self, precio: float) -> float:
        """Spread típico expresado en precio."""
        if self.spread_en_porcentaje:
            return precio * self.spread / 100
        return self.spread * self.tamano_unidad


NY, BERLIN, LONDRES, TOKIO = "America/New_York", "Europe/Berlin", "Europe/London", "Asia/Tokyo"


def _divisa(id_: str, familia: str, spread: float, alias: tuple[str, ...] = ()) -> Activo:
    """Par de divisas de HistData: pips de 0,0001 (0,01 en los pares con yen)."""
    simbolo = id_.upper()
    pip = 0.01 if simbolo.endswith("JPY") else 0.0001
    return Activo(id_, f"{simbolo[:3]}/{simbolo[3:]}", familia, "histdata", simbolo, "pips", pip, 1, spread,
                  alias=alias, tradingview=f"OANDA:{simbolo}")


# Spec del hito 10, §4. El orden es el de la app (por familias).
ACTIVOS: dict[str, Activo] = {
    a.id: a
    for a in [
        _divisa("eurusd", "divisas", 1.0, ("euro", "fiber")),
        _divisa("gbpusd", "divisas", 1.4, ("libra", "cable")),
        _divisa("usdjpy", "divisas", 1.2, ("yen",)),
        _divisa("usdchf", "divisas", 1.5, ("franco", "swissy")),
        _divisa("audusd", "divisas", 1.2, ("aussie",)),
        _divisa("usdcad", "divisas", 1.6, ("loonie",)),
        _divisa("nzdusd", "divisas", 1.8, ("kiwi",)),
        _divisa("eurgbp", "cruces", 1.5),
        _divisa("eurjpy", "cruces", 1.8),
        _divisa("gbpjpy", "cruces", 2.5),
        _divisa("eurchf", "cruces", 2.0),
        _divisa("audjpy", "cruces", 2.0),
        Activo("xauusd", "Oro", "metales", "histdata", "XAUUSD", "$", 1.0, 2, 0.30,
               alias=("gold", "xau"), tradingview="OANDA:XAUUSD"),
        Activo("xagusd", "Plata", "metales", "histdata", "XAGUSD", "$", 1.0, 3, 0.03,
               alias=("silver", "xag"), tradingview="OANDA:XAGUSD"),
        Activo("wtiusd", "Petróleo WTI", "materias_primas", "histdata", "WTIUSD", "$", 1.0, 2, 0.04,
               alias=("crudo", "oil", "usoil"), tradingview="OANDA:WTICOUSD"),
        Activo("brentusd", "Petróleo Brent", "materias_primas", "histdata", "BCOUSD", "$", 1.0, 2, 0.04,
               alias=("crudo", "oil", "ukoil"), tradingview="OANDA:BCOUSD"),
        Activo("spx500", "S&P 500", "indices", "histdata", "SPXUSD", "puntos", 1.0, 1, 0.5,
               alias=("spx", "us500", "sp500"), tradingview="OANDA:SPX500USD"),
        Activo("nas100", "Nasdaq 100", "indices", "histdata", "NSXUSD", "puntos", 1.0, 1, 1.5,
               alias=("ndx", "us100", "ustec"), tradingview="OANDA:NAS100USD"),
        Activo("ger40", "DAX 40", "indices", "histdata", "GRXEUR", "puntos", 1.0, 1, 1.5, zona_horario=BERLIN,
               alias=("dax", "de40", "alemania"), tradingview="OANDA:DE30EUR"),
        Activo("eu50", "Euro Stoxx 50", "indices", "histdata", "ETXEUR", "puntos", 1.0, 1, 2.0, zona_horario=BERLIN,
               alias=("stoxx", "sx5e"), tradingview="OANDA:EU50EUR"),
        Activo("uk100", "FTSE 100", "indices", "histdata", "UKXGBP", "puntos", 1.0, 1, 1.5, zona_horario=LONDRES,
               alias=("ftse",), tradingview="OANDA:UK100GBP"),
        Activo("jp225", "Nikkei 225", "indices", "histdata", "JPXJPY", "puntos", 1.0, 0, 10.0, zona_horario=TOKIO,
               alias=("nikkei", "n225"), tradingview="OANDA:JP225YJPY"),
        Activo("btcusd", "Bitcoin", "cripto", "binance", "BTCUSDT", "$", 1.0, 2, 0.05, spread_en_porcentaje=True,
               alias=("btc",), tradingview="BINANCE:BTCUSDT"),
        Activo("ethusd", "Ethereum", "cripto", "binance", "ETHUSDT", "$", 1.0, 2, 0.06, spread_en_porcentaje=True,
               alias=("eth", "ether"), tradingview="BINANCE:ETHUSDT"),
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

VELAS_ANTES = 400
MAX_VELAS_DESPUES = 1000
MARGEN_VELAS_DESPUES = 20
FRACCION_RESERVA = 0.10
INICIO_DATOS = "2018-01"
INICIO_SETUPS = pd.Timestamp("2020-01-01", tz="UTC")
