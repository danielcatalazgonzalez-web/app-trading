/**
 * Eventos de prueba en el D1 local para el comando `metricas` (spec del hito 11, §7.3): 20 días hasta hoy, con entre 5
 * y 15 aperturas diarias de usuarios «semilla-metricas-*»; una parte juega, se registra, completa retos y vuelve. Azar
 * con semilla fija: dos ejecuciones el mismo día dan lo mismo. Solo en local. Idempotente: antes borra esos eventos y
 * las cifras ya cerradas de esos 20 días. Con `--borrar`, solo los borra.
 *
 *     npm run sembrar-metricas -w @app/api
 *     npm run sembrar-metricas -w @app/api -- --borrar
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fechaUtc, sumarDias } from "@app/nucleo";

const RAIZ = path.resolve(import.meta.dirname, "..");
const FICHERO = path.join(RAIZ, ".wrangler", "sembrar-metricas.sql");
const PREFIJO = "semilla-metricas-";
const DIAS = 20;

/** mulberry32: un azar con semilla, siempre el mismo. */
function azar(semilla: number): () => number {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const hoy = fechaUtc(Date.now());
const primero = sumarDias(hoy, -(DIAS - 1));
const sentencias = [
  `DELETE FROM eventos WHERE usuario LIKE '${PREFIJO}%'`,
  `DELETE FROM metricas_dia WHERE fecha BETWEEN '${primero}' AND '${hoy}'`,
];

if (!process.argv.includes("--borrar")) {
  const r = azar(11);
  const evento = (usuario: string, tipo: string, dia: string) => {
    if (dia <= hoy) sentencias.push(`INSERT OR IGNORE INTO eventos (usuario, tipo, dia, creado) VALUES ('${usuario}', '${tipo}', '${dia}', '${dia}T10:00:00.000Z')`);
  };
  for (let i = 0; i < DIAS; i++) {
    const dia = sumarDias(primero, i);
    const nuevos = 5 + Math.floor(r() * 11);
    for (let j = 0; j < nuevos; j++) {
      const u = `${PREFIJO}${dia}-${j}`;
      evento(u, "apertura", dia);
      evento(u, "visita", dia);
      if (r() < 0.6) evento(u, "primer_ejercicio", sumarDias(dia, Math.floor(r() * 3)));
      if (r() < 0.25) evento(u, "registro", sumarDias(dia, Math.floor(r() * 5)));
      for (let k = 1; k <= 10; k++) {
        if (r() < (k === 1 ? 0.4 : 0.22)) {
          evento(u, "visita", sumarDias(dia, k));
          if (r() < 0.5) evento(u, "reto_diario", sumarDias(dia, k));
        }
      }
    }
  }
}

mkdirSync(path.dirname(FICHERO), { recursive: true });
writeFileSync(FICHERO, sentencias.map((s) => `${s};`).join("\n"));
execSync(`npx wrangler d1 execute entrenamiento --local --file "${FICHERO}"`, { cwd: RAIZ, stdio: ["ignore", "ignore", "inherit"] });
console.log(process.argv.includes("--borrar") ? "Borrados los eventos de prueba." : `Sembrados ${sentencias.length - 2} eventos de ${DIAS} días (${primero} a ${hoy}).`);
