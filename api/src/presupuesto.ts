/**
 * Las consultas a D1 de una ejecución, contadas como las cuenta D1: cada consulta suelta y cada sentencia de un lote, una.
 * En el plan gratuito, D1 admite unas 50 por ejecución; la tarea programada reparte con esto su presupuesto entre todos
 * sus pasos (auditoría del 2026-11-04, §3.2.4). Los métodos se envuelven en el propio objeto (sin Proxy), así el lote
 * recibe las sentencias de D1 tal cual.
 */
export function contarConsultasD1(db: D1Database): { db: D1Database; consultas: () => number } {
  let n = 0;
  const contar = (s: D1PreparedStatement): D1PreparedStatement => {
    for (const m of ["first", "all", "run", "raw"] as const) {
      const original = (s[m] as (...a: unknown[]) => unknown).bind(s);
      (s as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => {
        n++;
        return original(...a);
      };
    }
    const bind = s.bind.bind(s);
    s.bind = (...valores: unknown[]) => contar(bind(...valores));
    return s;
  };
  const envuelto = {
    prepare: (sql: string) => contar(db.prepare(sql)),
    batch: <T = unknown>(sentencias: D1PreparedStatement[]) => {
      n += sentencias.length;
      return db.batch<T>(sentencias);
    },
    exec: (sql: string) => {
      n++;
      return db.exec(sql);
    },
    dump: () => db.dump(),
    withSession: (...a: Parameters<D1Database["withSession"]>) => db.withSession(...a),
  } as unknown as D1Database;
  return { db: envuelto, consultas: () => n };
}
