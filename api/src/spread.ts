/**
 * El spread en las competiciones (informe del 2026-12-07, punto 1b): la fábrica pone el stop a 1,5 ATR de 5 minutos y,
 * con el mercado parado, eso son 1 o 2 pips, menos que el spread. El reto diario, el torneo semanal, los duelos y el
 * examen no eligen los setups en que el spread se come más de medio stop. Se mira al montar cada competición y solo en
 * los elegidos (y sus sustitutos): una lectura de R2 por setup. El Competitivo, Entrenar y el reto de fondeo libre no lo
 * miran (el Competitivo leería unos 750 «después» de golpe al inscribirse). Los cierres del torneo y de los duelos leen
 * las R igual, por la cola (`exigirResultados`).
 */
import type { ResultadoLado, SetupDespues } from "@app/nucleo";
import { ErrorHttp } from "./http";

/** Lo que se descarta: más de medio stop (0,5 justo vale), el mismo «más de medio stop» del aviso de la tarjeta (1a). */
export const MAX_SPREAD_COMPETICION = 0.5;

type Lados = Pick<SetupDespues, "compra" | "venta">;

/**
 * El coste del spread en R, solo con el «después»: la fábrica ya lo descuenta de la R de cada lado (r − spread / stop,
 * redondeada a 4 decimales). El lado que tocó el stop tenía −1 antes de descontarlo: el coste es −1 − r. Si ninguno lo
 * tocó, los dos acabaron por tiempo, en la misma vela (un lado en el objetivo implica el otro en el stop: todos los
 * ratios pasan de 1), con R opuestas antes de descontarlo: −(r_compra + r_venta) / 2. Redondeado a 4 decimales, como la
 * R: la resta no deja restos (−1 − (−1,03) da 0,030000000000000027) y medio stop justo sigue siendo 0,5. Comprobado con
 * 237 setups contra el «antes», la escala y la tabla de spreads de la fábrica, Bitcoin y Ethereum incluidos.
 */
export function costeDelSpread(lados: Lados): number {
  const enStop = [lados.compra, lados.venta].find((l) => l.toca === "stop");
  const coste = enStop ? -1 - enStop.r : -(lados.compra.r + lados.venta.r) / 2;
  return Math.round(coste * 10_000) / 10_000;
}

/**
 * Un «después» que llegó pero no se puede leer: el gzip roto, un JSON que no se entiende o sin los dos lados. Es cosa del
 * fichero, no de la red: repetir la lectura da lo mismo.
 */
export class ResultadoIlegible extends Error {
  constructor(clave: string, motivo: string) {
    super(`${clave} no se puede leer: ${motivo}`);
    this.name = "ResultadoIlegible";
  }
}

const claveDespues = (id: string) => `despues/${id}.json.gz`;
const COLA = '"compra":';
/** Un lado como los escribe la fábrica: su R y cómo acabó. */
const ladoValido = (l: unknown): l is ResultadoLado => {
  const { r, toca } = (l ?? {}) as Partial<ResultadoLado>;
  return Number.isFinite(r) && (toca === "objetivo" || toca === "stop" || toca === "tiempo");
};
const completos = (x: unknown): x is Lados => {
  const { compra, venta } = (x ?? {}) as Partial<Lados>;
  return ladoValido(compra) && ladoValido(venta);
};

/** Lo que hay desde el último `"compra":`, como objeto; null si no es JSON (otro orden u otro formato). */
function colaDe(texto: string): unknown {
  const i = texto.lastIndexOf(COLA);
  if (i < 0) return null;
  try {
    return JSON.parse(`{${texto.slice(i)}`);
  } catch {
    return null;
  }
}

/**
 * Los dos lados del «después» de un setup, o null si no está (en producción no pasa; en las pruebas que solo siembran D1,
 * sí: sin él no se descarta, como hasta ahora). La fábrica lo escribe compacto y con los lados al final
 * (`…]]},"compra":{…},"venta":{…}}`): se descomprime entero, pero se lee solo la cola desde el último `"compra":`, sin
 * las velas (unos 0,085 ms de CPU en vez de 0,23; el examen mira unos 32 y el plan gratuito da 10 ms por petición). Si la
 * cola no trae los dos lados, el JSON entero. Si falla R2, se propaga: la petición o la pasada fallan y se repiten
 * después. Si llegó y no se puede leer (ni la cola ni el entero), ResultadoIlegible: también si se corta al bajarlo.
 */
export async function resultadosDe(bucket: R2Bucket, id: string): Promise<Lados | null> {
  const clave = claveDespues(id);
  const objeto = await bucket.get(clave);
  if (!objeto) return null;
  try {
    const texto = await new Response(objeto.body.pipeThrough(new DecompressionStream("gzip"))).text();
    const cola = colaDe(texto);
    const lados: unknown = completos(cola) ? cola : JSON.parse(texto);
    if (!completos(lados)) throw new Error("no trae la compra y la venta");
    return { compra: lados.compra, venta: lados.venta };
  } catch (error) {
    throw new ResultadoIlegible(clave, error instanceof Error ? error.message : String(error));
  }
}

/**
 * Los dos lados de un setup que tiene que tener «después»: el cierre del torneo y el de un duelo necesitan su resultado de
 * verdad, así que aquí no se descarta nada. Por la cola, como `resultadosDe` (revisión final: la primera pasada del lunes
 * puede preparar el torneo, cerrar el anterior y caducar duelos, con 10 ms de CPU). Sin fichero, lo de `leerJsonGz`: el
 * aviso y el 404; ilegible, el error.
 */
export async function exigirResultados(bucket: R2Bucket, id: string): Promise<Lados> {
  const lados = await resultadosDe(bucket, id);
  if (lados) return lados;
  console.error(`Falta ${claveDespues(id)} en el almacén`);
  throw new ErrorHttp(404, "no_encontrado", "No encontrado");
}

/**
 * De `ids`, los que no valen para una competición, leídos en paralelo: los que tienen el spread por encima de medio stop
 * y los de un «después» ilegible, que se apuntan. Sin él no se sabe su spread; y si lanzara, el reto y el torneo, que
 * eligen siempre lo mismo para una fecha, se atascarían en él. Allí se queman como los altos: no se vuelven a leer.
 */
export async function conSpreadAlto(bucket: R2Bucket, ids: readonly string[]): Promise<Set<string>> {
  const fuera = await Promise.all(ids.map(async (id) => {
    try {
      const lados = await resultadosDe(bucket, id);
      return lados !== null && costeDelSpread(lados) > MAX_SPREAD_COMPETICION;
    } catch (error) {
      if (!(error instanceof ResultadoIlegible)) throw error;
      console.error(error.message);
      return true;
    }
  }));
  return new Set(ids.filter((_, k) => fuera[k]));
}
