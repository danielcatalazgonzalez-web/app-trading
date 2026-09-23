/** Prueba completa con setups reales: lee 5 setups de cada catálogo de fabrica/salida. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { EntradaCatalogo } from "@app/nucleo";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { filaDeCatalogo } from "./src/catalogo";

const SALIDA = path.resolve(import.meta.dirname, "../fabrica/salida");
const leerGz = (ruta: string) => JSON.parse(gunzipSync(readFileSync(ruta)).toString("utf8"));

function muestraReal(porCatalogo: number) {
  const carpeta = path.join(SALIDA, "publico", "catalogo");
  if (!existsSync(carpeta)) throw new Error("No hay salida de la fábrica: ejecuta antes «fabrica generar»");
  const filas = readdirSync(carpeta).flatMap((nombre) => {
    const catalogo = leerGz(path.join(carpeta, nombre));
    return catalogo.setups.slice(0, porCatalogo)
      .map((e: EntradaCatalogo) => filaDeCatalogo(catalogo.activo, catalogo.estilo, e, false));
  });
  const antes = Object.fromEntries(filas.map((f) => [f.id, leerGz(path.join(SALIDA, "publico", "antes", `${f.id}.json.gz`))]));
  const despues = Object.fromEntries(filas.map((f) => [f.id, leerGz(path.join(SALIDA, "privado", "despues", `${f.id}.json.gz`))]));
  return { filas, antes, despues };
}

export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migraciones"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migraciones, MUESTRA_REAL: muestraReal(5) } },
      }),
    ],
    test: {
      include: ["test-real/**/*.test.ts"],
      setupFiles: ["./test/aplicar-migraciones.ts"],
    },
  };
});
