/** Prueba completa con setups reales: un setup de cada activo de fabrica/salida, alternando los estilos. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { EntradaCatalogo } from "@app/nucleo";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { filaDeCatalogo } from "./src/catalogo";

const SALIDA = path.resolve(import.meta.dirname, "../fabrica/salida");
const leerGz = (ruta: string) => JSON.parse(gunzipSync(readFileSync(ruta)).toString("utf8"));

/**
 * Un setup de cada activo (spec del hito 10, §6: cada activo, en su carpeta), alternando intradía y swing entre activos.
 * Como mucho 30: la prueba los responde seguidos y la API admite 30 respuestas por minuto.
 */
function muestraReal() {
  const lista = path.join(SALIDA, "activos.json");
  if (!existsSync(lista)) throw new Error("No hay salida de la fábrica: ejecuta antes «fabrica generar»");
  const activos: { id: string }[] = JSON.parse(readFileSync(lista, "utf8")).activos;
  const antes: Record<string, unknown> = {};
  const despues: Record<string, unknown> = {};
  const filas = activos.slice(0, 30).map(({ id }, i) => {
    const carpeta = path.join(SALIDA, id, "publico", "catalogo");
    const nombres = readdirSync(carpeta).sort();
    const catalogo = leerGz(path.join(carpeta, nombres[i % nombres.length]));
    const e: EntradaCatalogo = catalogo.setups[0];
    antes[e.id] = leerGz(path.join(SALIDA, id, "publico", "antes", `${e.id}.json.gz`));
    despues[e.id] = leerGz(path.join(SALIDA, id, "privado", "despues", `${e.id}.json.gz`));
    return filaDeCatalogo(catalogo.activo, catalogo.estilo, e, false);
  });
  return { filas, antes, despues };
}

export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migraciones"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migraciones, MUESTRA_REAL: muestraReal() } },
      }),
    ],
    test: {
      include: ["test-real/**/*.test.ts"],
      setupFiles: ["./test/aplicar-migraciones.ts"],
    },
  };
});
