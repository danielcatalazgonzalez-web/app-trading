/**
 * Las competiciones en el D1 local (spec del hito 9, §14): deja en blanco el torneo de esta semana (sus filas, sus sesiones
 * y respuestas, y sus setups vuelven a la reserva) y siembra, con los jugadores de `sembrar-rankings`, la semana pasada ya
 * cerrada (puestos, azar y medallas), las insignias de las dos temporadas anteriores y las medallas del Competitivo de la
 * anterior. Los duelos no se siembran: solo los ven sus dos jugadores. Solo en local. Idempotente.
 *
 *     npm run sembrar-rankings -w @app/api
 *     npm run sembrar-competir -w @app/api
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { periodoAnterior, periodoDe, periodoDeClave } from "@app/nucleo";

const RAIZ = path.resolve(import.meta.dirname, "..");
const FICHERO = path.join(RAIZ, ".wrangler", "sembrar-competir.sql");
const PREFIJO = "local-prueba-";
const JUGARON = 30;   // de los 40 de sembrar-rankings
const AZAR = 1.33;

const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const iso = (ms: number) => new Date(ms).toISOString();
const jugador = (i: number) => `${PREFIJO}${String(i).padStart(2, "0")}`;
const r2 = (x: number) => Math.round(x * 100) / 100;

const ahora = Date.now();
const actual = periodoDe("semana", ahora).clave;
const pasada = periodoAnterior("semana", actual);
const temporada = periodoDe("temporada", ahora).clave;
const anterior = periodoAnterior("temporada", temporada);
const anteAnterior = periodoAnterior("temporada", anterior);

/** Una semana del torneo, entera: sus sesiones y respuestas, sus medallas y sus filas; sus setups vuelven a la reserva. */
function vaciarSemana(semana: string): string[] {
  const sesiones = `SELECT sesion FROM semanal_participantes WHERE semana = ${q(semana)} AND sesion IS NOT NULL`;
  return [
    `DELETE FROM respuestas WHERE sesion IN (${sesiones})`,
    `DELETE FROM sesion_setups WHERE sesion IN (${sesiones})`,
    `DELETE FROM sesiones WHERE id IN (${sesiones})`,
    `UPDATE reserva_diario SET estado = 'libre' WHERE setup IN (SELECT setup FROM semanal_setups WHERE semana = ${q(semana)})`,
    `DELETE FROM medallas WHERE tipo = 'semanal' AND periodo = ${q(semana)}`,
    `DELETE FROM semanal_participantes WHERE semana = ${q(semana)}`,
    `DELETE FROM semanal_setups WHERE semana = ${q(semana)}`,
    `DELETE FROM semanales WHERE semana = ${q(semana)}`,
  ];
}

const sentencias = [
  ...vaciarSemana(actual),
  ...vaciarSemana(pasada),
  `DELETE FROM medallas WHERE usuario LIKE '${PREFIJO}%'`,
  `DELETE FROM temporadas_rango WHERE usuario LIKE '${PREFIJO}%'`,
];

// la semana pasada, cerrada: 20 setups de la reserva del torneo (el libre más antiguo de cada activo, como al prepararla)
const { inicio, fin } = periodoDeClave("semana", pasada);
sentencias.push(
  `INSERT INTO semanales (semana, intento, creado, azar, cerrado) VALUES (${q(pasada)}, 'semilla', ${q(iso(inicio))}, ${AZAR}, ${q(iso(fin + 120_000))})`,
  `INSERT INTO semanal_setups (semana, orden, setup)
   SELECT ${q(pasada)}, ROW_NUMBER() OVER (ORDER BY activo) - 1, setup FROM (
     SELECT setup, activo, ROW_NUMBER() OVER (PARTITION BY activo ORDER BY momento, setup) AS n
     FROM reserva_diario WHERE estado = 'libre' AND uso = 'semanal'
   ) WHERE n = 1 ORDER BY activo LIMIT 20`,
  `UPDATE reserva_diario SET estado = 'usado' WHERE setup IN (SELECT setup FROM semanal_setups WHERE semana = ${q(pasada)})`,
  // lo que eligió la gente en cada setup: de 6 a 16 compras y de 4 a 12 ventas; el resto, no operar
  `UPDATE semanal_setups SET compras = 6 + (orden * 7) % 11, ventas = 4 + (orden * 5) % 9,
     no_operar = ${JUGARON} - (6 + (orden * 7) % 11) - (4 + (orden * 5) % 9) WHERE semana = ${q(pasada)}`,
);
for (let i = 0; i < JUGARON; i++) {
  // de +6,4 R a −3,17 R: los 3 primeros superan al azar y llevan medalla; uno de cada 7 dejó 6 sin contestar
  const r = r2(6.4 - i * 0.33);
  sentencias.push(`INSERT INTO semanal_participantes (semana, usuario, sesion, r_total, contestados, ultima, puesto, puntuado, avisado)
    VALUES (${q(pasada)}, ${q(jugador(i))}, NULL, ${r}, ${i % 7 === 6 ? 14 : 20}, ${q(iso(inicio + 86_400_000 + i * 3 * 3_600_000))}, ${i + 1}, 1, 1)`);
  if (i < 3 && r > AZAR) {
    sentencias.push(`INSERT INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada)
      VALUES (${q(jugador(i))}, 'semanal', ${q(pasada)}, ${i + 1}, ${r}, ${JUGARON}, ${q(iso(fin + 120_000))})`);
  }
}

// las insignias: la temporada anterior, los 40; la de antes, los 12 primeros
for (const [clave, cuantos, base, paso] of [[anterior, 40, 2100, 20], [anteAnterior, 12, 1900, 25]] as const) {
  const cierre = periodoDeClave("temporada", clave).fin;
  for (let i = 0; i < cuantos; i++) {
    const puntuacion = base - i * paso;
    sentencias.push(`INSERT INTO temporadas_rango (usuario, temporada, puntuacion, maxima, partidas, ultima, alcanzado)
      VALUES (${q(jugador(i))}, ${q(clave)}, ${puntuacion}, ${puntuacion + 30}, ${40 + i}, ${q(iso(cierre - (i + 1) * 3_600_000))},
              ${q(iso(cierre - (i + 1) * 3_600_000))})`);
  }
}

// las medallas del Competitivo de la temporada anterior
const cierreCompetitivo = iso(periodoDeClave("temporada", anterior).fin + 3_600_000);
for (const [i, puesto, puntos] of [[3, 1, 9.5], [4, 2, 7.25], [5, 3, 4.1]] as const) {
  sentencias.push(`INSERT INTO medallas (usuario, tipo, periodo, puesto, cifra, participantes, creada)
    VALUES (${q(jugador(i))}, 'competitivo', ${q(anterior)}, ${puesto}, ${puntos}, 41, ${q(cierreCompetitivo)})`);
}

mkdirSync(path.dirname(FICHERO), { recursive: true });
writeFileSync(FICHERO, sentencias.map((s) => `${s.replace(/\s+/g, " ").trim()};`).join("\n"));
execSync(`npx wrangler d1 execute entrenamiento --local --file "${FICHERO}"`, { cwd: RAIZ, stdio: ["ignore", "ignore", "inherit"] });
console.log(`Torneo de la semana ${actual} en blanco; semana ${pasada} cerrada con ${JUGARON} jugadores; insignias de ${anteAnterior} y ${anterior}.`);
