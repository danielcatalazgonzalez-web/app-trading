/** Prueba completa con setups reales: el primer setup de cada catálogo (activo y estilo) de fabrica/salida. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { EntradaCatalogo } from "@app/nucleo";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { filaDeCatalogo } from "./src/catalogo";

const SALIDA = path.resolve(import.meta.dirname, "../fabrica/salida");
const leerGz = (ruta: string) => JSON.parse(gunzipSync(readFileSync(ruta)).toString("utf8"));

/** Los primeros setups de cada catálogo de cada activo (spec del hito 10, §6: cada activo, en su carpeta). */
function muestraReal(porCatalogo: number) {
  const lista = path.join(SALIDA, "activos.json");
  if (!existsSync(lista)) throw new Error("No hay salida de la fábrica: ejecuta antes «fabrica generar»");
  const activos: { id: string }[] = JSON.parse(readFileSync(lista, "utf8")).activos;
  const antes: Record<string, unknown> = {};
  const despues: Record<string, unknown> = {};
  const filas = activos.flatMap(({ id }) => {
    const carpeta = path.join(SALIDA, id, "publico", "catalogo");
    return readdirSync(carpeta).flatMap((nombre) => {
      const catalogo = leerGz(path.join(carpeta, nombre));
      return catalogo.setups.slice(0, porCatalogo).map((e: EntradaCatalogo) => {
        antes[e.id] = leerGz(path.join(SALIDA, id, "publico", "antes", `${e.id}.json.gz`));
        despues[e.id] = leerGz(path.join(SALIDA, id, "privado", "despues", `${e.id}.json.gz`));
        return filaDeCatalogo(catalogo.activo, catalogo.estilo, e, false);
      });
    });
  });
  return { filas, antes, despues };
}

export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migraciones"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migraciones, MUESTRA_REAL: muestraReal(1) } },
      }),
    ],
    test: {
      include: ["test-real/**/*.test.ts"],
      setupFiles: ["./test/aplicar-migraciones.ts"],
    },
  };
});
