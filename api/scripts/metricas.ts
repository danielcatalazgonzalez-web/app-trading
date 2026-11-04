/**
 * Las cifras de la medición propia (spec del hito 11, §7.3): los últimos 30 días cerrados de `metricas_dia` y, como
 * provisionales, los días con eventos que todavía no tienen fila (la semana abierta), calculados con la misma consulta
 * que el cierre diario. Debajo, las medias y la señal de la retención a 7 días. Solo lee.
 *
 *     npm run metricas -w @app/api                 (la base local)
 *     npm run metricas -w @app/api -- --remoto     (la de producción, tras el 3b)
 */
import { execSync } from "node:child_process";
import path from "node:path";
import { type CifrasDia, SQL_CIFRAS_DIA, tablaMetricas } from "../src/metricas.ts";

const RAIZ = path.resolve(import.meta.dirname, "..");
const DONDE = process.argv.includes("--remoto") ? "--remote" : "--local";

/** Una consulta de lectura (sin comillas dobles en `sql`: va entre ellas en la línea de órdenes). */
function leer<T>(sql: string): T[] {
  const orden = sql.replace(/\s+/g, " ").trim();
  if (orden.includes('"')) throw new Error("La consulta no puede llevar comillas dobles");
  const salida = execSync(`npx wrangler d1 execute entrenamiento ${DONDE} --json --command "${orden}"`, {
    cwd: RAIZ, encoding: "utf8", maxBuffer: 2 ** 28, stdio: ["ignore", "pipe", "inherit"],
  });
  return (JSON.parse(salida) as { results: T[] }[])[0].results;
}

const cerrados = leer<CifrasDia>("SELECT * FROM metricas_dia ORDER BY fecha DESC LIMIT 30");
// Todos los días abiertos en una consulta: la del cierre, con el día de cada fila en lugar del parámetro (?1).
const provisionales = leer<CifrasDia>(
  `${SQL_CIFRAS_DIA.replaceAll("?1", "abiertos.d")}
   FROM (SELECT DISTINCT dia AS d FROM eventos WHERE dia NOT IN (SELECT fecha FROM metricas_dia)) AS abiertos`,
);

console.log(`Métricas (${DONDE === "--remote" ? "producción" : "base local"})\n`);
console.log(tablaMetricas([
  ...cerrados.map((d) => ({ ...d, provisional: false })),
  ...provisionales.map((d) => ({ ...d, provisional: true })),
]));
