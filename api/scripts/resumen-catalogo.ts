/**
 * Escribe app/public/catalogo-resumen.json: activos, estrategias y recuentos del catálogo, sin ids ni resultados y sin
 * los setups de la reserva, que lee de la base de datos local (la que llena «cargar:local»).
 */
import path from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";
import { DESTINO_RESUMEN, escribirResumen, idsReservados } from "./salida.ts";

const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({ configPath: path.resolve(import.meta.dirname, "../wrangler.jsonc") });
let reservados: Set<string>;
try {
  reservados = await idsReservados(env.DB);
} finally {
  await dispose();
}
const resumen = await escribirResumen(reservados);
console.log(`Resumen: ${resumen.total} setups en ${resumen.combinaciones.length} combinaciones, sin los ${reservados.size} de la reserva → ${DESTINO_RESUMEN}`);
