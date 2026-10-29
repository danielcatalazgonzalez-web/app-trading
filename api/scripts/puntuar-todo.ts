/**
 * Puntuación retroactiva en el D1 local (spec del hito 8, §4.2 y §13): puntúa con las mismas reglas que la API todas las
 * respuestas pendientes y ya reveladas de los registrados, en orden global (creada, id) entre usuarios, para que los
 * setups evolucionen como lo habrían hecho. Cada respuesta se juega en el instante en que se dio (su día, su mes y la
 * inactividad entre una y otra). Juega con `jugarPendiente`, el mismo paso de la API. Escribe todo en un .sql dentro de
 * `.wrangler/` y lo ejecuta de una vez (en local, wrangler lo aplica en un solo lote). Idempotente: solo toca las
 * respuestas con `puntua` nulo, así que una segunda vez puntúa 0.
 *
 *     npm run puntuar-todo -w @app/api
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { aciertoEquilibrado } from "@app/nucleo";
import { COLUMNAS_DECISION, type FilaDecision, aDecision } from "../src/examenes.ts";
import {
  type FilaPuntuacion, type FilaSetupPuntuado, type Ficha, type Jugador, type MesAciertos, type SetupJugado, type TipoSesion, claveSetup,
  jugadorDe, jugarPendiente, setupDeFila,
} from "../src/puntuacion.ts";

const RAIZ = path.resolve(import.meta.dirname, "..");
const FICHERO = path.join(RAIZ, ".wrangler", "puntuar-todo.sql");
const PAGINA = 5000;

/** Una consulta de lectura al D1 local (sin comillas dobles en `sql`: va entre ellas en la línea de órdenes). */
function leer<T>(sql: string): T[] {
  const salida = execSync(`npx wrangler d1 execute entrenamiento --local --json --command "${sql.replace(/\s+/g, " ").trim()}"`, {
    cwd: RAIZ, encoding: "utf8", maxBuffer: 2 ** 30, stdio: ["ignore", "pipe", "inherit"],
  });
  return (JSON.parse(salida) as { results: T[] }[])[0].results;
}

function porUsuario<T extends { usuario: string }>(filas: T[]): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const f of filas) {
    if (!grupos.has(f.usuario)) grupos.set(f.usuario, []);
    grupos.get(f.usuario)!.push(f);
  }
  return grupos;
}

const texto = (s: string) => `'${s.replaceAll("'", "''")}'`;
const numero = (n: number | null) => (n === null ? "NULL" : String(n));
const iso = (instante: number) => new Date(instante).toISOString();

const inicio = Date.now();
// Solo hace falta el estado de los usuarios y setups con algo pendiente (en la instalación, todo está vacío).
const PENDIENTES = "SELECT usuario, setup FROM respuestas WHERE puntua IS NULL";
const usuarios = new Map(leer<FilaPuntuacion & { usuario: string }>(
  `SELECT usuario, puntuacion, margen, volatilidad, partidas, ultima FROM puntuaciones WHERE usuario IN (SELECT usuario FROM (${PENDIENTES}))`,
).map((f) => [f.usuario, jugadorDe(f)]));
const setups = new Map(leer<FilaSetupPuntuado>(
  `SELECT setup, nivel, puntuacion, margen, volatilidad, partidas FROM puntuaciones_setups WHERE setup IN (SELECT setup FROM (${PENDIENTES}))`,
).map((f) => [claveSetup(f.setup, f.nivel), setupDeFila(f)]));
const puntuados = porUsuario(leer<{ usuario: string; setup: string }>(
  `SELECT DISTINCT usuario, setup FROM respuestas WHERE puntua IS NOT NULL AND usuario IN (SELECT usuario FROM (${PENDIENTES}))`,
));
const meses = porUsuario(leer<{ usuario: string; mes: string; gan_vistos: number; gan_cogidos: number; perd_vistos: number; perd_evitados: number;
  decisiones: number; alcanzado: string }>(
  `SELECT usuario, mes, gan_vistos, gan_cogidos, perd_vistos, perd_evitados, decisiones, alcanzado FROM aciertos_mes
   WHERE usuario IN (SELECT usuario FROM (${PENDIENTES}))`,
));

/** La ficha de cada usuario, con lo que ya tenía: sus setups puntuados y sus meses (para escribir solo lo que cambie). */
const fichas = new Map<string, { ficha: Ficha; antes: Jugador; mesesAntes: Map<string, MesAciertos> }>();
function fichaDe(usuario: string) {
  let f = fichas.get(usuario);
  if (!f) {
    const antes = usuarios.get(usuario) ?? jugadorDe(null);
    const mesesAntes = new Map((meses.get(usuario) ?? []).map((m) => [m.mes, {
      conteo: { ganVistos: m.gan_vistos, ganCogidos: m.gan_cogidos, perdVistos: m.perd_vistos, perdEvitados: m.perd_evitados, decisiones: m.decisiones },
      alcanzado: Date.parse(m.alcanzado),
    }]));
    const ficha: Ficha = { jugador: antes, puntuados: new Set((puntuados.get(usuario) ?? []).map((p) => p.setup)),
                           dias: new Map(), meses: new Map(mesesAntes) };
    f = { ficha, antes, mesesAntes };
    fichas.set(usuario, f);
  }
  return f.ficha;
}

// Las pendientes reveladas de los registrados, en orden global y en páginas, jugadas según llegan.
const respuestas: { id: number; puntua: 0 | 1; puntos: number | null }[] = [];
const movidos = new Set<string>();
let desde: { creada: string; id: number } | null = null;
for (;;) {
  const pagina: (FilaDecision & { usuario: string; tipo: TipoSesion })[] = leer<FilaDecision & { usuario: string; tipo: TipoSesion }>(
    `SELECT ${COLUMNAS_DECISION}, r.usuario, s.tipo FROM respuestas r
     JOIN usuarios u ON u.id = r.usuario JOIN sesiones s ON s.id = r.sesion JOIN setups st ON st.id = r.setup
     WHERE r.puntua IS NULL AND u.anonimo = 0 AND (s.tipo IN ('entrenamiento', 'fondeo') OR s.estado = 'terminada')
     ${desde ? `AND (r.creada > ${texto(desde.creada)} OR (r.creada = ${texto(desde.creada)} AND r.id > ${desde.id}))` : ""}
     ORDER BY r.creada, r.id LIMIT ${PAGINA}`,
  );
  for (const f of pagina) {
    const j = jugarPendiente(fichaDe(f.usuario), setups, { tipo: f.tipo, d: aDecision(f) }, Date.parse(f.creada));
    respuestas.push({ id: f.id, puntua: j.puntua, puntos: j.puntos });
    if (j.puntua === 1) movidos.add(claveSetup(f.setup, f.nivel));
  }
  console.log(`  ${respuestas.length} respuestas leídas y jugadas`);
  if (pagina.length < PAGINA) break;
  const ultima = pagina[pagina.length - 1];
  desde = { creada: ultima.creada, id: ultima.id };
}

const puntuadas = respuestas.filter((r) => r.puntua === 1).length;
if (respuestas.length === 0) {
  console.log("Respuestas puntuadas: 0 (no había nada pendiente).");
  process.exit(0);
}

// El lote: usuarios, setups, días y meses con su valor final; las respuestas, solo si siguen pendientes. Con varias filas
// por sentencia: en local, cada sentencia del fichero cuesta lo suyo (una por fila tardaba 4 minutos con 7.000 respuestas).
const sql: string[] = [];
const FILAS = 200;
/** `INSERT … VALUES (fila), (fila)… ON CONFLICT …`, de `FILAS` en `FILAS`. */
function insertar(cabecera: string, filas: string[], conflicto: string): void {
  for (let i = 0; i < filas.length; i += FILAS) sql.push(`${cabecera} VALUES\n  ${filas.slice(i, i + FILAS).join(",\n  ")}\n${conflicto};`);
}
const filasUsuarios: string[] = [];
const filasDias: string[] = [];
const filasMeses: string[] = [];
for (const [usuario, { ficha, antes, mesesAntes }] of fichas) {
  const j = ficha.jugador;
  const u = texto(usuario);
  if (j !== antes) {
    const ultima = iso(Math.max(j.ultima!, antes.ultima ?? 0));
    filasUsuarios.push(`(${u}, ${numero(j.glicko.puntuacion)}, ${numero(j.glicko.margen)}, ${numero(j.glicko.volatilidad)}, ${j.partidas}, `
      + `${texto(ultima)}, ${texto(iso(j.ultima!))})`);
  }
  for (const [fecha, puntuacion] of ficha.dias) filasDias.push(`(${u}, ${texto(fecha)}, ${numero(puntuacion)})`);
  for (const [mes, m] of ficha.meses) {
    if (mesesAntes.get(mes) === m) continue;
    const c = m.conteo;
    filasMeses.push(`(${u}, ${texto(mes)}, ${c.ganVistos}, ${c.ganCogidos}, ${c.perdVistos}, ${c.perdEvitados}, ${c.decisiones}, `
      + `${numero(aciertoEquilibrado(c))}, ${texto(iso(m.alcanzado))})`);
  }
}
insertar("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado)", filasUsuarios,
  `ON CONFLICT (usuario) DO UPDATE SET puntuacion = excluded.puntuacion, margen = excluded.margen, volatilidad = excluded.volatilidad,
  partidas = excluded.partidas, ultima = excluded.ultima, alcanzado = excluded.alcanzado`);
insertar("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion)", filasDias,
  "ON CONFLICT (usuario, fecha) DO UPDATE SET puntuacion = excluded.puntuacion");
insertar("INSERT INTO aciertos_mes (usuario, mes, gan_vistos, gan_cogidos, perd_vistos, perd_evitados, decisiones, pct, alcanzado)", filasMeses,
  `ON CONFLICT (usuario, mes) DO UPDATE SET gan_vistos = excluded.gan_vistos, gan_cogidos = excluded.gan_cogidos,
  perd_vistos = excluded.perd_vistos, perd_evitados = excluded.perd_evitados, decisiones = excluded.decisiones, pct = excluded.pct,
  alcanzado = excluded.alcanzado`);
insertar("INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas)", [...movidos].map((clave) => {
  const s: SetupJugado = setups.get(clave)!;
  const [setup, nivel] = clave.split(":");
  return `(${texto(setup)}, ${Number(nivel)}, ${numero(s.glicko.puntuacion)}, ${numero(s.glicko.margen)}, ${numero(s.glicko.volatilidad)}, ${s.partidas})`;
}), `ON CONFLICT (setup, nivel) DO UPDATE SET puntuacion = excluded.puntuacion, margen = excluded.margen, volatilidad = excluded.volatilidad,
  partidas = excluded.partidas`);
// las respuestas, juntas por lo que se les escribe (puntua y puntos), de 500 ids en 500
const porValor = new Map<string, number[]>();
for (const r of respuestas) {
  const valor = `puntua = ${r.puntua}, puntos = ${numero(r.puntos)}`;
  if (!porValor.has(valor)) porValor.set(valor, []);
  porValor.get(valor)!.push(r.id);
}
for (const [valor, ids] of porValor) {
  for (let i = 0; i < ids.length; i += 500) sql.push(`UPDATE respuestas SET ${valor} WHERE puntua IS NULL AND id IN (${ids.slice(i, i + 500).join(", ")});`);
}

mkdirSync(path.dirname(FICHERO), { recursive: true });
writeFileSync(FICHERO, `${sql.join("\n")}\n`);
console.log(`Escribiendo ${sql.length} sentencias (${FICHERO})…`);
execSync(`npx wrangler d1 execute entrenamiento --local --file "${FICHERO}"`, { cwd: RAIZ, stdio: ["ignore", "ignore", "inherit"] });
const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
console.log(`Respuestas puntuadas: ${puntuadas} (y ${respuestas.length - puntuadas} que no puntúan: su setup ya se había puntuado),`
  + ` de ${filasUsuarios.length} registrados; ${movidos.size} setups movidos. En ${segundos} s.`);
