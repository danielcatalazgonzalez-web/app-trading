"""El setup tal como sale de la fábrica."""
from dataclasses import dataclass

import pandas as pd

from fabrica.resultado import Resultado


@dataclass
class SetupFinal:
    id: str
    activo: str
    estilo: str
    estrategia: str
    direccion: int          # +1 compra, −1 venta
    momento: pd.Timestamp   # cierre de la vela de señal (UTC)
    entrada: float          # precio real de entrada (solo para auditoría)
    dist_stop: float        # en precio
    dist_objetivo: float    # en precio
    ratio: float
    compra: Resultado
    venta: Resultado
    etiquetas: dict
    reserva: bool = False

    @property
    def propio(self) -> Resultado:
        """Resultado en la dirección que marcó la estrategia."""
        return self.compra if self.direccion == 1 else self.venta
