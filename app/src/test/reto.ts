import type { EstadoReto, InfoTorneo } from "../api/tipos";

/** Un reto abierto de prueba: 10.420 $, «Día 7 de 22 · 3 de 5 hoy», con el setup «s7» por jugar. */
export const retoDePrueba = (o: Partial<EstadoReto> = {}): EstadoReto => ({
  id: "11111111-1111-4111-8111-111111111111", capital: 1_000_000, estilo: "intradia", activos: ["xauusd"], saldo: 1_042_000,
  saldoInicioDia: 1_000_000, dia: 7, dias: 22, hoy: 3, hoyTotal: 5, respondidos: 30, total: 110, setupActual: "s7", ...o,
});

/** La cuenta del competitivo de prueba: 3.º de 41, +3,40 puntos (+4,20 % con una caída del 1,60 %), 4 días y 12 setups. */
export const torneoDePrueba = (o: Partial<InfoTorneo> = {}): InfoTorneo => ({
  temporada: "2026-T5", cierra: "2026-11-01T00:00:00.000Z", dias: 4, diasMinimos: 10, setups: 12, setupsMinimos: 50, pct: 4.2, caida: 1.6,
  puntos: 3.4, puesto: 3, total: 41, motivo: null, ...o,
});
