/**
 * Qué tiene que hacer el cargador local (spec del hito 10, §7) y las sentencias con las que mete las filas en D1.
 * Sin imports de Node: también lo prueban las pruebas de la API, en el simulador de Cloudflare.
 */
import { type FilaSetup, valoresFila } from "../src/catalogo.ts";

export type PlanCarga =
  | { tipo: "nada" }
  | { tipo: "anadir"; activos: string[] }
  | { tipo: "completa"; activos: string[] };

/**
 * `cargado`: lo apuntado en la última carga ({ activo: lote }), o null si no hay apunte.
 * Completa si no hay apunte, si se fuerza o si algún activo cargado ha cambiado o ya no está; añadir si solo hay
 * activos nuevos; nada si todo está al día.
 */
export function planCarga(cargado: Record<string, string> | null, salida: { id: string; lote: string }[],
                          forzar: boolean): PlanCarga {
  const todos = salida.map((a) => a.id);
  if (forzar || cargado === null) return { tipo: "completa", activos: todos };
  const lotes = new Map(salida.map((a) => [a.id, a.lote]));
  const cambiado = Object.entries(cargado).some(([id, lote]) => lotes.get(id) !== lote);
  if (cambiado) return { tipo: "completa", activos: todos };
  const nuevos = todos.filter((id) => !(id in cargado));
  return nuevos.length ? { tipo: "anadir", activos: nuevos } : { tipo: "nada" };
}

const COLUMNAS = "id, activo, estilo, estrategia, direccion, tendencia, volatilidad, sesion, dificultad, indicadores, reserva, azar, momento, cierre";

/** Un valor escrito en SQL: los textos entre comillas simples (las de dentro, duplicadas), los números tal cual y NULL. */
function literal(v: string | number | null): string {
  if (v === null) return "NULL";
  return typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`;
}

/**
 * INSERT de hasta `porSentencia` filas cada uno, con los valores escritos (D1 admite solo 100 parámetros por consulta),
 * y de hasta `maxBytes` (D1 remota admite sentencias de 100 KB; la local, más). Repetirlas no duplica nada: las filas que
 * ya están se ignoran.
 */
export function sentenciasInsercion(filas: FilaSetup[], porSentencia = 400, maxBytes = Infinity): string[] {
  const inicio = `INSERT INTO setups (${COLUMNAS}) VALUES `;
  const fin = " ON CONFLICT (id) DO NOTHING";
  const bytes = (texto: string) => new TextEncoder().encode(texto).length;
  const base = bytes(inicio) + bytes(fin);
  const sentencias: string[] = [];
  let valores: string[] = [];
  let tamano = base;
  const cerrar = () => {
    if (valores.length) sentencias.push(`${inicio}${valores.join(", ")}${fin}`);
    valores = [];
    tamano = base;
  };
  for (const f of filas) {
    const v = `(${valoresFila(f).map(literal).join(", ")})`;
    const mas = bytes(v) + (valores.length ? 2 : 0);
    if (valores.length && (valores.length >= porSentencia || tamano + mas > maxBytes)) cerrar();
    if (base + bytes(v) > maxBytes) throw new Error(`La fila ${f.id} no cabe en una sentencia de ${maxBytes} bytes`);
    tamano += bytes(v) + (valores.length ? 2 : 0);
    valores.push(v);
  }
  cerrar();
  return sentencias;
}

const FALLOS_PASAJEROS = new Set(["EADDRINUSE", "ECONNRESET", "ECONNREFUSED", "EPIPE", "UND_ERR_SOCKET"]);

/** Un fallo de conexión que se arregla esperando (en Windows, al subir muy deprisa se agotan los puertos locales). */
function esPasajero(error: unknown): boolean {
  const causa = (error as { cause?: { code?: string } })?.cause;
  return error instanceof TypeError && error.message === "fetch failed" && FALLOS_PASAJEROS.has(causa?.code ?? "");
}

/** Repite `fn` si falla por un fallo pasajero de conexión, esperando cada vez más (hasta 15 s, unos 4 min en total: un
 * puerto de Windows tarda 2 min en quedar libre); con otros errores, no. */
export async function conReintentos<T>(fn: () => Promise<T>, esperar: (ms: number) => Promise<void> = (ms) =>
  new Promise((r) => setTimeout(r, ms)), intentos = 20): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (!esPasajero(error) || i >= intentos) throw error;
      await esperar(Math.min(500 * 2 ** (i - 1), 15_000));
    }
  }
}
