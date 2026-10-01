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

const COLUMNAS = "id, activo, estilo, estrategia, direccion, tendencia, volatilidad, sesion, dificultad, indicadores, reserva, azar";

/** Un valor escrito en SQL: los textos entre comillas simples (las de dentro, duplicadas) y los números tal cual. */
function literal(v: string | number): string {
  return typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`;
}

/**
 * INSERT de `porSentencia` filas cada uno, con los valores escritos (D1 admite solo 100 parámetros por consulta).
 * Repetirlas no duplica nada: las filas que ya están se ignoran.
 */
export function sentenciasInsercion(filas: FilaSetup[], porSentencia = 400): string[] {
  const sentencias: string[] = [];
  for (let i = 0; i < filas.length; i += porSentencia) {
    const valores = filas.slice(i, i + porSentencia).map((f) => `(${valoresFila(f).map(literal).join(", ")})`);
    sentencias.push(`INSERT INTO setups (${COLUMNAS}) VALUES ${valores.join(", ")} ON CONFLICT (id) DO NOTHING`);
  }
  return sentencias;
}
