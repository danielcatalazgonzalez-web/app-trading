/** Escribe app/public/catalogo-resumen.json: activos, estrategias y recuentos del catálogo, sin ids ni resultados. */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { type ActivoResumen, type EntradaCatalogo, type SetupAntes, construirResumen } from "@app/nucleo";

const SALIDA = path.resolve(import.meta.dirname, "../../fabrica/salida");
const DESTINO = path.resolve(import.meta.dirname, "../../app/public/catalogo-resumen.json");
const leerGz = async <T>(ruta: string): Promise<T> => JSON.parse(gunzipSync(await readFile(ruta)).toString("utf8")) as T;

const carpeta = path.join(SALIDA, "publico", "catalogo");
const catalogos: { activo: string; estilo: string; setups: EntradaCatalogo[] }[] = [];
const activos = new Map<string, ActivoResumen>();
for (const nombre of (await readdir(carpeta)).sort()) {
  const c = await leerGz<{ activo: string; estilo: string; setups: EntradaCatalogo[] }>(path.join(carpeta, nombre));
  catalogos.push(c);
  if (!activos.has(c.activo) && c.setups.length > 0) {
    const a = await leerGz<SetupAntes>(path.join(SALIDA, "publico", "antes", `${c.setups[0].id}.json.gz`));
    activos.set(c.activo, { id: a.activo, nombre: a.nombre, familia: a.familia, unidad: a.unidad });
  }
}
const resumen = construirResumen(catalogos, [...activos.values()]);
await mkdir(path.dirname(DESTINO), { recursive: true });
await writeFile(DESTINO, JSON.stringify(resumen));
console.log(`Resumen: ${resumen.total} setups en ${resumen.combinaciones.length} combinaciones → ${DESTINO}`);
