/**
 * Subir el catálogo a producción (plan del hito 3b, T3; spec del hito 3, §13.3), reanudable y sin pasarse del
 * presupuesto de escrituras del día de D1. Sin imports de Node: el script `subir.ts` le da los ficheros, R2 y la D1
 * remota, y las pruebas, la D1 del simulador (directa o detrás de una API REST de mentira).
 *
 * Orden: 1) todos los ficheros que falten en R2, siempre, también con la subida completa (así `--verificar` puede
 * devolver al apunte lo que falte), y ningún setup está en D1 sin sus ficheros; 2) las filas de D1, activo a activo,
 * con lo hecho apuntado tras cada sentencia; 3) la reserva del reto diario y del torneo semanal, el mismo código que la
 * carga local; 4) el recuento. Repetirlo no duplica nada. El apunte recuerda a qué base, bucket y lotes de la fábrica
 * corresponde: si cambia algo, se niega en vez de dar por subido lo que no lo está (revisión final).
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { FilaSetup } from "../../src/catalogo";
import { marcarReservaDiario } from "../../src/reserva-diario";
import { sentenciasInsercion } from "../plan-carga";
import { BYTES_POR_SENTENCIA, ESCRITURAS_POR_SETUP, LIBRE_PARA_RESERVA, alDia, cabe } from "./presupuesto";

export interface ApunteSubida {
  v: 1;
  /** Adónde se sube («cuenta/base/bucket») y los lotes de la fábrica de cada activo: si cambian, el apunte no vale. */
  destino?: string;
  lotes?: Record<string, string>;
  /** El día (UTC) de `escritas`. */
  dia: string;
  escritas: number;
  /** Sentencias de D1 hechas de cada activo. */
  hechas: Record<string, number>;
  reserva: boolean;
  completa: boolean;
}

export const apunteNuevo = (): ApunteSubida => ({ v: 1, dia: "", escritas: 0, hechas: {}, reserva: false, completa: false });

/** Lo que usa de una base: la local del simulador o `d1Remota`. */
type Base = Pick<D1Database, "prepare" | "batch">;

export interface DependenciasSubida {
  /** «cuenta/base/bucket»: lo que identifica el destino del apunte. */
  destino: string;
  /** Los activos, en orden, con el lote de la fábrica de cada uno. */
  activos: { id: string; lote: string }[];
  leerActivo(id: string): Promise<{ filas: FilaSetup[]; ficheros: [string, string][] }>;
  leerFichero(ruta: string): Promise<Uint8Array>;
  r2: { put(clave: string, contenido: Uint8Array): Promise<void> };
  /** Las claves ya subidas a R2 (un fichero de apunte en el ordenador). */
  subidos: { tiene(clave: string): boolean; anotar(clave: string): Promise<void> };
  db: Base;
  apunte: { leer(): Promise<ApunteSubida>; guardar(apunte: ApunteSubida): Promise<void> };
  ahora(): Date;
  presupuesto: number;
  avisar(texto: string): void;
  aLaVez?: number;
  porSentencia?: number;
}

export type FinSubida =
  | { estado: "presupuesto"; apunte: ApunteSubida }
  | { estado: "completa"; total: number; reservados: Set<string> };

async function reservados(db: Base): Promise<Set<string>> {
  const { results } = await db.prepare("SELECT id FROM setups WHERE reserva <> 0").all<{ id: string }>();
  return new Set(results.map((f) => f.id));
}

/** La base con las filas escritas de cada consulta sumadas en `contador.escritas`. */
function contando(db: Base, contador: { escritas: number }): Base {
  const sumar = <R extends { meta?: { rows_written?: number } }>(r: R) => { contador.escritas += r.meta?.rows_written ?? 0; return r; };
  return {
    prepare: (sql: string) => {
      const envolver = (s: ReturnType<Base["prepare"]>): ReturnType<Base["prepare"]> => Object.assign(Object.create(s), {
        bind: (...p: unknown[]) => envolver(s.bind(...p)),
        run: async () => sumar(await s.run()),
        all: async () => sumar(await s.all()),
      });
      return envolver(db.prepare(sql));
    },
    batch: async (sentencias) => (await db.batch(sentencias)).map(sumar),
  } as Base;
}

async function subirFicheros(d: DependenciasSubida, ficheros: [string, string][]): Promise<number> {
  const pendientes = ficheros.filter(([clave]) => !d.subidos.tiene(clave));
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < pendientes.length) {
      const [clave, ruta] = pendientes[siguiente++];
      await d.r2.put(clave, await d.leerFichero(ruta));
      await d.subidos.anotar(clave);
    }
  };
  await Promise.all(Array.from({ length: d.aLaVez ?? 32 }, trabajador));
  return pendientes.length;
}

export async function subirCatalogo(d: DependenciasSubida): Promise<FinSubida> {
  let apunte = await d.apunte.leer();
  const lotes = Object.fromEntries(d.activos.map((a) => [a.id, a.lote]));
  if (!apunte.destino) {
    apunte = { ...apunte, destino: d.destino, lotes };
    await d.apunte.guardar(apunte);
  } else if (apunte.destino !== d.destino || JSON.stringify(apunte.lotes) !== JSON.stringify(lotes)) {
    throw new Error("Lo apuntado en api/.subida/ es de otra base, otro bucket u otro catálogo de la fábrica. "
      + "Si es a propósito, borra la carpeta api/.subida/ y vuelve a empezar (repetir lo ya subido no duplica nada).");
  }

  // 1) R2: lo que falte, siempre
  for (const { id } of d.activos) {
    const n = await subirFicheros(d, (await d.leerActivo(id)).ficheros);
    if (n > 0) d.avisar(`R2 · ${id}: ${n} ficheros subidos`);
  }

  let total = 0;
  for (const { id } of d.activos) total += (await d.leerActivo(id)).filas.length;
  if (apunte.completa) return { estado: "completa", total, reservados: await reservados(d.db) };

  // 2) D1, sentencia a sentencia, sin pasarse del presupuesto del día
  for (const { id } of d.activos) {
    const { filas } = await d.leerActivo(id);
    const sentencias = sentenciasInsercion(filas, d.porSentencia ?? 400, BYTES_POR_SENTENCIA);
    const desde = apunte.hechas[id] ?? 0;
    for (let i = desde; i < sentencias.length; i++) {
      const coste = (sentencias[i].match(/\('/g)?.length ?? 0) * ESCRITURAS_POR_SETUP;
      apunte = alDia(apunte, d.ahora());
      if (!cabe(apunte, coste, d.presupuesto)) {
        await d.apunte.guardar(apunte);
        return { estado: "presupuesto", apunte };
      }
      const [r] = await d.db.batch([d.db.prepare(sentencias[i])]);
      // lo que diga Cloudflare, pero nunca menos de lo estimado: una sentencia repetida no escribe y aun así se cuenta
      apunte = { ...apunte, escritas: apunte.escritas + Math.max(r.meta?.rows_written ?? 0, coste), hechas: { ...apunte.hechas, [id]: i + 1 } };
      await d.apunte.guardar(apunte);
    }
    if (sentencias.length > desde) d.avisar(`D1 · ${id}: ${filas.length} setups (${apunte.escritas} escrituras hoy)`);
  }

  // 3) la reserva del reto diario y del torneo semanal
  if (!apunte.reserva) {
    apunte = alDia(apunte, d.ahora());
    if (d.presupuesto - apunte.escritas < LIBRE_PARA_RESERVA) {
      await d.apunte.guardar(apunte);
      return { estado: "presupuesto", apunte };
    }
    const contador = { escritas: 0 };
    const filas = await marcarReservaDiario(contando(d.db, contador) as D1Database);
    apunte = { ...apunte, escritas: apunte.escritas + contador.escritas, reserva: true };
    await d.apunte.guardar(apunte);
    d.avisar(`Reserva del reto diario y del torneo: ${filas.length} activos (${contador.escritas} escrituras)`);
  }

  // 4) el recuento: todos los setups de estos activos están en D1
  const ids = d.activos.map((a) => a.id);
  const enD1 = (await d.db.prepare(`SELECT COUNT(*) AS n FROM setups WHERE activo IN (${ids.map(() => "?").join(", ")})`)
    .bind(...ids).first<{ n: number }>())?.n ?? 0;
  if (enD1 !== total) throw new Error(`En D1 hay ${enD1} setups de estos activos y la salida de la fábrica tiene ${total}`);
  apunte = { ...apunte, completa: true };
  await d.apunte.guardar(apunte);
  return { estado: "completa", total, reservados: await reservados(d.db) };
}
