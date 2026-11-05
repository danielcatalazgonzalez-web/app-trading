/**
 * Mete la salida de la fábrica en el D1 y el R2 locales (los mismos que usa `wrangler dev`), spec del hito 10, §7.
 * Compara el lote de cada activo con lo ya cargado: carga completa (vacía la base local) o solo los activos nuevos.
 *
 *     npm run cargar:local -w api                 # lo que haga falta
 *     npm run cargar:local -w api -- --completa   # vaciar y cargar todo
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";
import { conReintentos, planCarga, sentenciasInsercion } from "./plan-carga.ts";
import { imprimirReserva } from "./reserva.ts";
import { SALIDA, escribirResumen, idsReservados, leerActivo, leerActivos } from "./salida.ts";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ESTADO = path.join(RAIZ, ".wrangler", "state");
const APUNTE = path.join(ESTADO, "catalogo-cargado.json");   // dentro del estado local: se borra con él
const SUBIDAS_A_LA_VEZ = 32;
const SENTENCIAS_POR_LOTE = 20;
const MARGEN_DISCO = 2 ** 30;

const inicio = Date.now();
const minutos = () => ((Date.now() - inicio) / 60_000).toFixed(1);
const gb = (bytes: number) => (bytes / 2 ** 30).toFixed(1);
const leerApunte = (): Record<string, string> | null =>
  existsSync(APUNTE) ? (JSON.parse(readFileSync(APUNTE, "utf8")) as { activos: Record<string, string> }).activos : null;

const { lotes } = await leerActivos();
const plan = planCarga(leerApunte(), lotes, process.argv.includes("--completa"));
if (plan.tipo === "nada") {
  console.log("El catálogo local ya está al día: nada que cargar.");
  process.exit(0);
}
console.log(plan.tipo === "completa" ? `Carga completa de ${plan.activos.length} activos` : `Añadir: ${plan.activos.join(", ")}`);

mkdirSync(ESTADO, { recursive: true });
const necesario = lotes.filter((l) => plan.activos.includes(l.id)).reduce((n, l) => n + l.bytes, 0) + MARGEN_DISCO;
const { bavail, bsize } = statfsSync(ESTADO);
if (bavail * bsize < necesario) {
  console.error(`No hay espacio en disco: hacen falta ${gb(necesario)} GB y quedan ${gb(bavail * bsize)} GB.`);
  process.exit(1);
}

if (plan.tipo === "completa") {
  try {   // primero el apunte: si algo se corta a medias, la próxima carga vuelve a ser completa
    rmSync(APUNTE, { force: true });
    for (const carpeta of ["d1", "r2"]) rmSync(path.join(ESTADO, "v3", carpeta), { recursive: true, force: true });
  } catch (error) {
    if (["EBUSY", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) {
      console.error('Los datos locales están en uso. Para la API local ("npm run dev:local") y vuelve a cargar.');
      process.exit(1);
    }
    throw error;
  }
  execSync("npx wrangler d1 migrations apply entrenamiento --local", { cwd: RAIZ, stdio: "inherit", env: { ...process.env, CI: "1" } });
}

async function subir(r2: R2Bucket, ficheros: [string, string][], alSubir: () => void): Promise<void> {
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < ficheros.length) {
      const [clave, ruta] = ficheros[siguiente++];
      const contenido = new Uint8Array(await readFile(ruta));
      await conReintentos(() => r2.put(clave, contenido));
      alSubir();
    }
  };
  await Promise.all(Array.from({ length: SUBIDAS_A_LA_VEZ }, trabajador));
}

const { env, dispose } = await getPlatformProxy<{ DB: D1Database; SETUPS: R2Bucket }>({
  configPath: path.join(RAIZ, "wrangler.jsonc"),
});
const apunte = leerApunte() ?? {};
let setups = 0;
let subidos = 0;
let reservados = new Set<string>();
try {
  for (const id of plan.activos) {
    const { filas, ficheros, sinTiempos } = await leerActivo(SALIDA, id);
    if (sinTiempos > 0) console.warn(`${id}: ${sinTiempos} setups sin tiempos (no entrarán en ningún reto)`);
    // primero los ficheros y luego las filas: un setup nunca está en D1 sin sus ficheros
    await subir(env.SETUPS, ficheros, () => {
      if (++subidos % 5000 === 0) console.log(`  ${subidos} ficheros subidos (${minutos()} min)`);
    });
    const sentencias = sentenciasInsercion(filas);
    for (let i = 0; i < sentencias.length; i += SENTENCIAS_POR_LOTE) {
      const lote = sentencias.slice(i, i + SENTENCIAS_POR_LOTE);
      await conReintentos(() => env.DB.batch(lote.map((s) => env.DB.prepare(s))));   // repetirlas no duplica nada
    }
    apunte[id] = lotes.find((l) => l.id === id)!.lote;
    writeFileSync(APUNTE, JSON.stringify({ v: 1, activos: apunte }));
    setups += filas.length;
    console.log(`${id}: ${filas.length} setups y ${ficheros.length} ficheros (${minutos()} min)`);
  }
  // la reserva del reto diario (hito 6), tras cualquier carga: elige el bloque de los activos nuevos y vuelve a marcar
  // el de los recargados (el «upsert» lo devuelve a público)
  await imprimirReserva(env.DB);
  reservados = await idsReservados(env.DB);
} finally {
  await dispose();
}
const resumen = await escribirResumen(reservados);
console.log(`Cargados ${setups} setups y ${subidos} ficheros en ${minutos()} min. Resumen de la app: ${resumen.total} setups públicos.`);
