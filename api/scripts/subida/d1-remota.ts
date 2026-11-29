/**
 * Lo mínimo de `D1Database` sobre la API REST de D1 (`POST …/d1/database/<id>/query`), para que la subida use la base de
 * producción con el mismo código que la local (`marcarReservaDiario`, `idsReservados`). Sin imports de Node.
 *
 * Una sentencia por petición, en orden: `batch` no es atómico aquí, así que solo se usa con sentencias que se pueden
 * repetir (todas las de la carga lo son). Suma las filas escritas que dice Cloudflare (`rows_written`).
 */

interface Meta { rows_written: number; rows_read?: number; changes?: number }
interface ResultadoD1<T = Record<string, unknown>> { success: boolean; results: T[]; meta: Meta }

export interface OpcionesD1Remota {
  fetch: typeof fetch;
  cuenta: string;
  bd: string;
  token: string;
  esperar?: (ms: number) => Promise<void>;
  intentos?: number;
}

export interface SentenciaRemota {
  readonly sql: string;
  readonly params: unknown[];
  bind(...params: unknown[]): SentenciaRemota;
  all<T = Record<string, unknown>>(): Promise<ResultadoD1<T>>;
  run<T = Record<string, unknown>>(): Promise<ResultadoD1<T>>;
  first<T = Record<string, unknown>>(columna?: string): Promise<T | null>;
}

export interface D1Remota {
  prepare(sql: string): SentenciaRemota;
  batch<T = Record<string, unknown>>(sentencias: SentenciaRemota[]): Promise<ResultadoD1<T>[]>;
  /** Filas escritas desde que se creó, según Cloudflare. */
  escritas(): number;
}

const REINTENTABLE = (estado: number) => estado === 429 || estado >= 500;

export function d1Remota(o: OpcionesD1Remota): D1Remota {
  const esperar = o.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const intentos = o.intentos ?? 6;
  const url = `https://api.cloudflare.com/client/v4/accounts/${o.cuenta}/d1/database/${o.bd}/query`;
  let escritas = 0;

  async function consultar<T>(sql: string, params: unknown[]): Promise<ResultadoD1<T>> {
    for (let i = 1; ; i++) {
      let respuesta: Response;
      try {
        respuesta = await o.fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${o.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ sql, params }),
        });
      } catch (error) {
        if (i >= intentos) throw error;
        await esperar(Math.min(1000 * 2 ** (i - 1), 30_000));
        continue;
      }
      if (REINTENTABLE(respuesta.status) && i < intentos) {
        await esperar(Math.min(1000 * 2 ** (i - 1), 30_000));
        continue;
      }
      const datos = (await respuesta.json().catch(() => null)) as
        { success?: boolean; errors?: { message: string }[]; result?: ResultadoD1<T>[] } | null;
      if (!respuesta.ok || !datos?.success || !datos.result?.[0]) {
        const motivo = datos?.errors?.map((e) => e.message).join("; ") || `HTTP ${respuesta.status}`;
        throw new Error(`D1 remota: ${motivo} (${sql.slice(0, 80)}…)`);
      }
      const r = datos.result[0];
      escritas += r.meta?.rows_written ?? 0;
      return { success: true, results: r.results ?? [], meta: { rows_written: 0, ...r.meta } };
    }
  }

  function sentencia(sql: string, params: unknown[]): SentenciaRemota {
    return {
      sql, params,
      bind: (...p) => sentencia(sql, p),
      all: () => consultar(sql, params),
      run: () => consultar(sql, params),
      async first<T>(columna?: string) {
        const fila = (await consultar<Record<string, unknown>>(sql, params)).results[0] ?? null;
        if (fila === null) return null;
        return (columna ? (fila[columna] ?? null) : fila) as T | null;
      },
    };
  }

  return {
    prepare: (sql) => sentencia(sql, []),
    async batch<T>(sentencias: SentenciaRemota[]) {
      const resultados: ResultadoD1<T>[] = [];
      for (const s of sentencias) resultados.push(await consultar<T>(s.sql, s.params));
      return resultados;
    },
    escritas: () => escritas,
  };
}
