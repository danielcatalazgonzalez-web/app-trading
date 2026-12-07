/**
 * El spread en las competiciones (informe del 2026-12-07, punto 1b): la fábrica pone el stop a 1,5 ATR de 5 minutos y,
 * con el mercado parado, eso son 1 o 2 pips, menos que el spread. El reto diario, el torneo semanal, los duelos y el
 * examen no eligen los setups en que el spread se come más de medio stop. Se mira al montar cada competición y solo en
 * los elegidos (y sus sustitutos): una lectura de R2 por setup. El Competitivo, Entrenar y el reto de fondeo libre no lo
 * miran (el Competitivo leería unos 750 «después» de golpe al inscribirse).
 */
import type { ResultadoLado, SetupDespues } from "@app/nucleo";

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

const COLA = '"compra":';
const ladoCompleto = (l: unknown): l is ResultadoLado =>
  typeof (l as ResultadoLado | undefined)?.r === "number" && typeof (l as ResultadoLado | undefined)?.toca === "string";
const completos = (x: Partial<Lados> | null): x is Lados => !!x && ladoCompleto(x.compra) && ladoCompleto(x.venta);

/**
 * Los dos lados del «después» de un setup, o null si no está (en producción no pasa; en las pruebas que solo siembran D1,
 * sí: sin él no se descarta, como hasta ahora). La fábrica lo escribe compacto y con los lados al final
 * (`…]]},"compra":{…},"venta":{…}}`): se descomprime entero, pero se lee solo la cola desde el último `"compra":`, sin
 * las velas (unos 0,085 ms de CPU en vez de 0,23; el examen mira unos 32 y el plan gratuito da 10 ms por petición). Si la
 * cola no trae los dos lados, el JSON entero. Cualquier otro error de R2 se propaga: la petición o la pasada fallan y se
 * repiten después.
 */
export async function resultadosDe(bucket: R2Bucket, id: string): Promise<Lados | null> {
  const objeto = await bucket.get(`despues/${id}.json.gz`);
  if (!objeto) return null;
  const texto = await new Response(objeto.body.pipeThrough(new DecompressionStream("gzip"))).text();
  const i = texto.lastIndexOf(COLA);
  let cola: Partial<Lados> | null = null;
  try {
    cola = i >= 0 ? JSON.parse(`{${texto.slice(i)}`) : null;
  } catch {
    // otro orden u otro formato: la cola no es un objeto
  }
  const lados = completos(cola) ? cola : (JSON.parse(texto) as SetupDespues);
  return { compra: lados.compra, venta: lados.venta };
}

/** De `ids`, los que tienen el spread por encima de medio stop, leídos en paralelo. */
export async function conSpreadAlto(bucket: R2Bucket, ids: readonly string[]): Promise<Set<string>> {
  const lados = await Promise.all(ids.map((id) => resultadosDe(bucket, id)));
  return new Set(ids.filter((_, k) => {
    const l = lados[k];
    return l !== null && costeDelSpread(l) > MAX_SPREAD_COMPETICION;
  }));
}
