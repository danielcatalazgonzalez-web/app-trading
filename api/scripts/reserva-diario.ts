/**
 * Marca la reserva del reto diario en el D1 local (spec del hito 6, §5): el bloque final de cada activo pasa a
 * reserva = 2 y a la cola, con los quemados del margen. Idempotente; la carga local lo llama al acabar.
 *
 *     npm run reserva-diario:local -w @app/api
 */
import path from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";
import { imprimirReserva } from "./reserva.ts";

const RAIZ = path.resolve(import.meta.dirname, "..");
const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({ configPath: path.join(RAIZ, "wrangler.jsonc") });
try {
  await imprimirReserva(env.DB);
} finally {
  await dispose();
}
