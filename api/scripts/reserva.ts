import type { D1Database } from "@cloudflare/workers-types";
import { marcarReservaDiario } from "../src/reserva-diario.ts";

/** Marca la reserva del reto diario y la del torneo semanal e imprime cómo queda la cola de cada activo. */
export async function imprimirReserva(db: D1Database): Promise<void> {
  const filas = await marcarReservaDiario(db);
  if (filas.length === 0) {
    console.log("Reserva del reto diario: ningún activo con tiempos (momento) para reservar.");
    return;
  }
  for (const f of filas) console.log(`  ${f.activo}: ${f.libre} libres, ${f.quemado} quemados, ${f.usado} usados; torneo: ${f.semanal} libres`);
  const suma = (k: "libre" | "quemado" | "usado" | "semanal") => filas.reduce((n, f) => n + f[k], 0);
  console.log(`Reserva del reto diario: ${filas.length} activos, ${suma("libre")} libres (unos ${Math.floor(suma("libre") / 5)} días), `
    + `${suma("quemado")} quemados, ${suma("usado")} usados.`);
  console.log(`Reserva del torneo semanal: ${suma("semanal")} libres (${Math.min(...filas.map((f) => f.semanal))} semanas en el activo que menos tiene).`);
}
