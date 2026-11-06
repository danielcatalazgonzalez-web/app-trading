/** Lee la salida de la fábrica (spec del hito 10, §6): la lista de activos, el lote de cada uno, sus filas y sus ficheros. */
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { D1Database } from "@cloudflare/workers-types";
import { type ActivoResumen, type EntradaCatalogo, type ResumenCatalogo, construirResumen } from "@app/nucleo";
import { type FilaSetup, filaDeCatalogo } from "../src/catalogo.ts";

export const SALIDA = path.resolve(import.meta.dirname, "../../fabrica/salida");
export const DESTINO_RESUMEN = path.resolve(import.meta.dirname, "../../app/public/catalogo-resumen.json");

type Catalogo = { activo: string; estilo: string; setups: EntradaCatalogo[] };
type AntesReserva = Omit<EntradaCatalogo, "id"> & { activo: string; estilo: string };

const leerGz = async <T>(ruta: string): Promise<T> => JSON.parse(new TextDecoder().decode(gunzipSync(await readFile(ruta)))) as T;
const leerJson = async <T>(ruta: string): Promise<T> => JSON.parse(await readFile(ruta, "utf8")) as T;

/** Los activos de `activos.json` (en el orden de la configuración) con el lote y los bytes de su informe. */
export async function leerActivos(salida = SALIDA): Promise<{
  activos: ActivoResumen[]; lotes: { id: string; lote: string; bytes: number }[];
}> {
  const ruta = path.join(salida, "activos.json");
  if (!existsSync(ruta)) throw new Error("No hay salida de la fábrica por activos: ejecuta antes «fabrica generar»");
  const { activos } = await leerJson<{ activos: ActivoResumen[] }>(ruta);
  const lotes = await Promise.all(activos.map(async (a) => {
    const informe = await leerJson<{ lote: string; bytes: number }>(path.join(salida, a.id, "informe.json"));
    return { id: a.id, lote: informe.lote, bytes: informe.bytes };
  }));
  return { activos, lotes };
}

/** Los catálogos públicos de un activo (uno por estilo). */
export async function catalogosDe(salida: string, id: string): Promise<Catalogo[]> {
  const carpeta = path.join(salida, id, "publico", "catalogo");
  if (!existsSync(carpeta)) return [];
  return Promise.all((await readdir(carpeta)).sort().map((nombre) => leerGz<Catalogo>(path.join(carpeta, nombre))));
}

/**
 * Las filas de D1 de un activo (públicas y de la reserva), con su momento y su cierre de `privado/tiempos.json`
 * (spec del hito 7, §8), y sus ficheros de R2: [clave, ruta en disco]. `sinTiempos`: filas que se quedan sin ellos.
 */
export async function leerActivo(salida: string, id: string):
    Promise<{ filas: FilaSetup[]; ficheros: [string, string][]; sinTiempos: number }> {
  const carpeta = path.join(salida, id);
  const rutaTiempos = path.join(carpeta, "privado", "tiempos.json");
  const tiempos = existsSync(rutaTiempos)
    ? (await leerJson<{ setups: Record<string, [string, number]> }>(rutaTiempos)).setups : {};
  const filas: FilaSetup[] = [];
  for (const c of await catalogosDe(salida, id)) {
    for (const entrada of c.setups) filas.push(filaDeCatalogo(c.activo, c.estilo, entrada, false, tiempos[entrada.id]));
  }
  const reserva = await leerJson<{ ids: string[] }>(path.join(carpeta, "privado", "reserva.json"));
  for (const setup of reserva.ids) {   // la reserva no tiene catálogo: las etiquetas salen de su «antes»
    const doc = await leerGz<AntesReserva>(path.join(carpeta, "privado", "reserva", "antes", `${setup}.json.gz`));
    filas.push(filaDeCatalogo(doc.activo, doc.estilo,
                              { id: setup, estrategia: doc.estrategia, direccion: doc.direccion, etiquetas: doc.etiquetas }, true,
                              tiempos[setup]));
  }
  const ficheros = filas.flatMap((f): [string, string][] => [
    [`antes/${f.id}.json.gz`, path.join(carpeta, f.reserva ? "privado/reserva/antes" : "publico/antes", `${f.id}.json.gz`)],
    [`despues/${f.id}.json.gz`, path.join(carpeta, "privado", "despues", `${f.id}.json.gz`)],
  ]);
  return { filas, ficheros, sinTiempos: filas.filter((f) => f.momento === null).length };
}

/** Los ids de la reserva (la del reto diario y el torneo semanal, y la de la fábrica): no salen en Entrenar. */
export async function idsReservados(db: D1Database): Promise<Set<string>> {
  const { results } = await db.prepare("SELECT id FROM setups WHERE reserva <> 0").all<{ id: string }>();
  return new Set(results.map((f) => f.id));
}

/**
 * Escribe el resumen del catálogo para la app (activos con sus alias, estrategias y recuentos; sin ids ni resultados),
 * sin los `reservados`: si no, el contador sumaba los de la reserva (auditoría del 2026-11-04, §3.4.4).
 */
export async function escribirResumen(reservados: ReadonlySet<string>, salida = SALIDA, destino = DESTINO_RESUMEN): Promise<ResumenCatalogo> {
  const { activos } = await leerActivos(salida);
  const catalogos = (await Promise.all(activos.map((a) => catalogosDe(salida, a.id)))).flat();
  const resumen = construirResumen(catalogos, activos, reservados);
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, JSON.stringify(resumen));
  return resumen;
}
