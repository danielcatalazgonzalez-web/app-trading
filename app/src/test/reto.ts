import type { EstadoReto } from "../api/tipos";

/** Un reto abierto de prueba: 10.420 $, «Día 7 de 22 · 3 de 5 hoy», con el setup «s7» por jugar. */
export const retoDePrueba = (o: Partial<EstadoReto> = {}): EstadoReto => ({
  id: "11111111-1111-4111-8111-111111111111", capital: 1_000_000, estilo: "intradia", activos: ["xauusd"], saldo: 1_042_000,
  saldoInicioDia: 1_000_000, dia: 7, dias: 22, hoy: 3, hoyTotal: 5, respondidos: 30, total: 110, setupActual: "s7", ...o,
});
