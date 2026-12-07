/**
 * SOLO LOCAL (simulación de carga del 2026-12-07; la importa únicamente src/indice-local.ts): cuenta lo que gasta cada
 * petición de las cuotas del plan gratuito de Cloudflare. De D1, las consultas y las filas leídas y escritas tal como
 * las cobra D1 (`meta.rows_read` y `meta.rows_written`, índices incluidos); de R2, las operaciones de clase A (escribir,
 * listar) y de clase B (leer). Borrar en R2 es gratis y no se cuenta.
 */
export interface Medidas {
  peticiones: number;
  consultas: number;
  leidas: number;
  escritas: number;
  r2A: number;
  r2B: number;
}

export const medidasVacias = (): Medidas => ({ peticiones: 0, consultas: 0, leidas: 0, escritas: 0, r2A: 0, r2B: 0 });

const sumar = (destinos: Medidas[], campo: keyof Medidas, n: number) => {
  for (const d of destinos) d[campo] += n;
};

/**
 * Un D1 que apunta en cada `destino` cada consulta (una por sentencia, también dentro de un lote) y sus filas. `first`
 * pasa por `all`, como en `medirFilas` de las pruebas: D1 no devuelve `meta` con `first`, y lee las mismas filas
 * (no añade LIMIT 1). `raw` no lo usa la API.
 */
export function medirD1(db: D1Database, destinos: Medidas[]): D1Database {
  const apuntar = <T>(r: T): T => {
    const meta = (r as { meta?: { rows_read?: number; rows_written?: number } } | null)?.meta;
    sumar(destinos, "consultas", 1);
    sumar(destinos, "leidas", meta?.rows_read ?? 0);
    sumar(destinos, "escritas", meta?.rows_written ?? 0);
    return r;
  };
  const envolver = (s: D1PreparedStatement): D1PreparedStatement => {
    const all = s.all.bind(s);
    const run = s.run.bind(s);
    const o = s as unknown as Record<string, unknown>;
    o.all = async () => apuntar(await all());
    o.run = async () => apuntar(await run());
    o.first = async (columna?: string) => {
      const r = apuntar(await all()) as { results: Record<string, unknown>[] };
      const fila = r.results[0] ?? null;
      return columna ? (fila ? fila[columna] ?? null : null) : fila;
    };
    const bind = s.bind.bind(s);
    s.bind = (...valores: unknown[]) => envolver(bind(...valores));
    return s;
  };
  return new Proxy(db, {
    get(objetivo, clave) {
      if (clave === "prepare") return (sql: string) => envolver(objetivo.prepare(sql));
      if (clave === "batch") return async (sentencias: D1PreparedStatement[]) => (await objetivo.batch(sentencias)).map((r) => apuntar(r));
      if (clave === "exec") return async (sql: string) => apuntar(await objetivo.exec(sql));
      const valor = Reflect.get(objetivo, clave, objetivo);
      return typeof valor === "function" ? valor.bind(objetivo) : valor;
    },
  });
}

const CLASE_A = new Set(["put", "list", "createMultipartUpload", "resumeMultipartUpload"]);
const CLASE_B = new Set(["get", "head"]);

/** Un R2 que apunta en cada `destino` sus operaciones de clase A y B. */
export function medirR2(r2: R2Bucket, destinos: Medidas[]): R2Bucket {
  return new Proxy(r2, {
    get(objetivo, clave) {
      const valor = Reflect.get(objetivo, clave, objetivo);
      if (typeof valor !== "function") return valor;
      return (...argumentos: unknown[]) => {
        if (typeof clave === "string" && CLASE_A.has(clave)) sumar(destinos, "r2A", 1);
        if (typeof clave === "string" && CLASE_B.has(clave)) sumar(destinos, "r2B", 1);
        return (valor as (...a: unknown[]) => unknown).apply(objetivo, argumentos);
      };
    },
  });
}

/** La respuesta con lo que gastó la petición en cabeceras `x-medida-*` (la de la app puede ser inmutable: se copia). */
export function conMedidas(respuesta: Response, m: Medidas): Response {
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.set("x-medida-consultas", String(m.consultas));
  cabeceras.set("x-medida-leidas", String(m.leidas));
  cabeceras.set("x-medida-escritas", String(m.escritas));
  cabeceras.set("x-medida-r2a", String(m.r2A));
  cabeceras.set("x-medida-r2b", String(m.r2B));
  return new Response(respuesta.body, { status: respuesta.status, statusText: respuesta.statusText, headers: cabeceras });
}
