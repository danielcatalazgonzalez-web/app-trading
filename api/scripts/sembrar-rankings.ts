/**
 * Jugadores de prueba en el D1 local (decisión 14 del plan del hito 8): 40 usuarios «local-prueba-*» con apodo, cuenta
 * pública (la mitad) y totales repartidos en los tres rankings del periodo actual, para ver las listas llenas. La
 * puntuación y el % de aciertos, como si salieran de exámenes de nivel 2 (spec del 2026-10-29): de 3 a 5 exámenes de 30
 * en el mes. Solo en local. Idempotente: borra los anteriores (también sus semanas del reto diario, que ya no tiene
 * ranking) antes de crearlos. Con `--borrar`, solo los borra.
 *
 *     npm run sembrar-rankings -w @app/api
 *     npm run sembrar-rankings -w @app/api -- --borrar
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CAPITAL_TORNEO, normalizarApodo, pctAciertos, periodoDe } from "@app/nucleo";

const RAIZ = path.resolve(import.meta.dirname, "..");
const FICHERO = path.join(RAIZ, ".wrangler", "sembrar-rankings.sql");
const PREFIJO = "local-prueba-";
const N = 40;
const NOMBRES = ["Toro", "Oso", "Lince", "Halcon", "Zorro", "Lobo", "Buho", "Tigre", "Puma", "Aguila"];

const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const ahora = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const borrar = [
  `DELETE FROM dias_torneo WHERE usuario LIKE '${PREFIJO}%'`,
  ...["aciertos_mes", "diario_semanas", "torneos_fondeo", "puntuaciones_dias", "puntuaciones", "medallas", "temporadas_rango"].map((t) => `DELETE FROM ${t} WHERE usuario LIKE '${PREFIJO}%'`),
  `DELETE FROM usuarios WHERE id LIKE '${PREFIJO}%'`,
];

const sentencias = [...borrar];
if (!process.argv.includes("--borrar")) {
  const mes = periodoDe("mes", ahora).clave;
  const temporada = periodoDe("temporada", ahora).clave;
  for (let i = 0; i < N; i++) {
    const id = `${PREFIJO}${String(i).padStart(2, "0")}`;
    const apodo = `${NOMBRES[i % NOMBRES.length]}_${NOMBRES[Math.floor(i / NOMBRES.length) % NOMBRES.length]}${i}`;
    const alcanzado = iso(ahora - (i + 1) * 60_000);
    // el competitivo: rentabilidades de +6 % a −13,5 %, caídas de 0 a 8,75 % y los puntos de la regla (rentabilidad − ½ caída)
    const capital = CAPITAL_TORNEO * 100;
    const saldo = capital + (12 - i) * 50_000;
    const pct = ((saldo - capital) / capital) * 100;
    const caida = (i % 8) * 1.25;
    // el % de aciertos: de 3 a 5 exámenes, del 62 % al 35 % (al azar se acierta un 33 %)
    const decisiones = 90 + 30 * (i % 3);
    const buenas = Math.round(decisiones * (0.62 - i * 0.007));
    sentencias.push(
      `INSERT INTO usuarios (id, anonimo, creado, apodo, apodo_normal, apodo_cambiado, oculto, publica)
       VALUES (${q(id)}, 0, ${q(iso(ahora - 86_400_000))}, ${q(apodo)}, ${q(normalizarApodo(apodo))}, ${q(alcanzado)}, 0, ${i % 2})`,
      `INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado, temporada, maxima)
       VALUES (${q(id)}, ${2050 - i * 18}, 70, 0.06, ${60 + i}, ${q(alcanzado)}, ${q(alcanzado)}, ${q(temporada)}, ${2050 - i * 18})`,
      `INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (${q(id)}, ${q(iso(ahora).slice(0, 10))}, ${2050 - i * 18})`,
      `INSERT INTO aciertos_mes (usuario, mes, buenas, decisiones, pct, alcanzado)
       VALUES (${q(id)}, ${q(mes)}, ${buenas}, ${decisiones}, ${pctAciertos({ buenas, decisiones })}, ${q(alcanzado)})`,
      `INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, dias, estado, alcanzado, setups, maximo, caida, puntos)
       VALUES (${q(temporada)}, ${q(id)}, NULL, 'Europe/Madrid', ${saldo}, ${i % 14}, ${q(i % 9 === 8 ? "perdida" : "en_curso")}, ${q(alcanzado)},
               ${(i * 7) % 90}, ${Math.max(capital, saldo)}, ${caida}, ${Math.round((pct - caida / 2) * 100) / 100})`,
    );
  }
}
mkdirSync(path.dirname(FICHERO), { recursive: true });
writeFileSync(FICHERO, sentencias.map((s) => `${s.replace(/\s+/g, " ").trim()};`).join("\n"));
execSync(`npx wrangler d1 execute entrenamiento --local --file "${FICHERO}"`, { cwd: RAIZ, stdio: ["ignore", "ignore", "inherit"] });
console.log(process.argv.includes("--borrar") ? "Jugadores de prueba borrados." : `${N} jugadores de prueba sembrados en los tres rankings.`);
