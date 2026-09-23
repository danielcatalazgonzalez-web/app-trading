/** Mete la salida de la fábrica en el D1 y el R2 locales (los mismos que usa `wrangler dev`). */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";
import { type FilaSetup, SQL_INSERTAR_SETUP, filaDeCatalogo, valoresFila } from "../src/catalogo.ts";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SALIDA = path.resolve(RAIZ, "../fabrica/salida");
const leerGz = async (ruta: string) => JSON.parse(gunzipSync(await readFile(ruta)).toString("utf8"));

const filas: FilaSetup[] = [];
for (const nombre of await readdir(path.join(SALIDA, "publico", "catalogo"))) {
  const catalogo = await leerGz(path.join(SALIDA, "publico", "catalogo", nombre));
  for (const entrada of catalogo.setups) filas.push(filaDeCatalogo(catalogo.activo, catalogo.estilo, entrada, false));
}
const reserva: { ids: string[] } = JSON.parse(await readFile(path.join(SALIDA, "privado", "reserva.json"), "utf8"));
for (const id of reserva.ids) {
  const doc = await leerGz(path.join(SALIDA, "privado", "reserva", "antes", `${id}.json.gz`));
  filas.push(filaDeCatalogo(doc.activo, doc.estilo, { id, estrategia: doc.estrategia, direccion: doc.direccion,
                                                      etiquetas: doc.etiquetas }, true));
}

const { env, dispose } = await getPlatformProxy<{ DB: D1Database; SETUPS: R2Bucket }>({
  configPath: path.join(RAIZ, "wrangler.jsonc"),
});
try {
  for (let i = 0; i < filas.length; i += 100) {
    await env.DB.batch(filas.slice(i, i + 100).map((f) => env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(f))));
  }
  const ficheros: [string, string][] = filas.flatMap((f) => [
    [`antes/${f.id}.json.gz`, path.join(SALIDA, f.reserva ? "privado/reserva/antes" : "publico/antes", `${f.id}.json.gz`)],
    [`despues/${f.id}.json.gz`, path.join(SALIDA, "privado", "despues", `${f.id}.json.gz`)],
  ] as [string, string][]);
  let hechos = 0;
  for (const [clave, ruta] of ficheros) {
    await env.SETUPS.put(clave, new Uint8Array(await readFile(ruta)));
    if (++hechos % 2000 === 0) console.log(`${hechos}/${ficheros.length} ficheros`);
  }
  console.log(`Cargados ${filas.length} setups (${reserva.ids.length} de reserva) y ${ficheros.length} ficheros.`);
} finally {
  await dispose();
}
