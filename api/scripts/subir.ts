/**
 * Sube el catálogo a producción (plan del hito 3b, T3): primero todos los ficheros a R2 y después las filas de D1, sin
 * pasarse de las escrituras del día del plan gratuito. Se ejecuta una vez al día hasta que diga «completa» (~8 días).
 * Lo hecho se apunta en api/.subida/ (ignorada por git), con la base, el bucket y los lotes de la fábrica a los que
 * corresponde: si se corta, se vuelve a ejecutar y sigue; si algo de eso cambia, se niega.
 *
 *     npm run subir -w @app/api                          # lo que toque hoy
 *     npm run subir -w @app/api -- --presupuesto 50000   # menos escrituras hoy (por defecto, 90.000; como mucho, 95.000)
 *     npm run subir -w @app/api -- --verificar           # lista el bucket y devuelve al apunte lo que falte
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { problemasSecretos } from "./publicar/comprobar.ts";
import { CARPETA_SUBIDA, CONFIG_PRODUCCION, RAIZ, escribirAtomico, leerProduccion, leerSecretos, wrangler } from "./publicar/nube.ts";
import { SALIDA, escribirResumen, leerActivo, leerActivos } from "./salida.ts";
import { d1Remota } from "./subida/d1-remota.ts";
import { LIBRE_PARA_RESERVA, cuandoSeguir, leerPresupuesto } from "./subida/presupuesto.ts";
import { r2S3 } from "./subida/r2.ts";
import { type ApunteSubida, apunteNuevo, subirCatalogo } from "./subida/subir-catalogo.ts";

const SUBIDOS = path.join(CARPETA_SUBIDA, "r2.txt");
const APUNTE = path.join(CARPETA_SUBIDA, "d1.json");
const argumento = (nombre: string) => {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const salir = (texto: string): never => {
  console.error(texto);
  process.exit(1);
};

const secretos = leerSecretos();
const faltan = problemasSecretos(secretos);
const produccion = leerProduccion();
const bd = produccion.d1_databases[0].database_id;
if (faltan.length || !bd) salir([...faltan, ...(bd ? [] : [`Falta database_id en api/${CONFIG_PRODUCCION}`])].join("\n"));
let presupuesto = 0;
try {
  presupuesto = leerPresupuesto(argumento("--presupuesto"));
} catch (error) {
  salir((error as Error).message);
}
if (presupuesto < LIBRE_PARA_RESERVA) console.warn(`Con menos de ${LIBRE_PARA_RESERVA} escrituras al día, la reserva del reto diario no llega a hacerse.`);
mkdirSync(CARPETA_SUBIDA, { recursive: true });
// el apunte de R2 sin el de D1 (que es el que dice a qué bucket corresponde) no se sabe de dónde es
if (existsSync(SUBIDOS) && !existsSync(APUNTE)) salir("Hay api/.subida/r2.txt sin api/.subida/d1.json: borra la carpeta api/.subida/ y vuelve a empezar.");

const bucket = produccion.r2_buckets[0].bucket_name;
const { lotes } = await leerActivos();
const cache = new Map<string, Awaited<ReturnType<typeof leerActivo>>>();
const leer = async (id: string) => {
  if (!cache.has(id)) cache.set(id, await leerActivo(SALIDA, id));
  return cache.get(id)!;
};
const subidos = new Set(existsSync(SUBIDOS) ? readFileSync(SUBIDOS, "utf8").split(/\r?\n/).filter(Boolean) : []);
const r2 = r2S3({ fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bucket, claveId: secretos.R2_CLAVE_ID, claveSecreta: secretos.R2_CLAVE_SECRETA, jurisdiccion: "eu" });

if (process.argv.includes("--verificar")) {
  console.log("Listando el bucket…");
  const enR2 = new Set(await r2.listar());
  const esperadas = (await Promise.all(lotes.map(async ({ id }) => (await leer(id)).ficheros.map(([clave]) => clave)))).flat();
  const faltanR2 = esperadas.filter((k) => !enR2.has(k));
  console.log(`En R2: ${enR2.size} ficheros; esperados: ${esperadas.length}; faltan: ${faltanR2.length}.`);
  if (faltanR2.length) {   // fuera del apunte: la próxima subida los sube, también con la subida completa
    for (const k of faltanR2) subidos.delete(k);
    escribirAtomico(SUBIDOS, [...subidos].join("\n") + "\n");
    console.log("Quitados del apunte: «npm run subir -w @app/api» los sube.");
  }
  process.exit(0);
}

console.log("Migraciones de D1 en producción…");
wrangler(`d1 migrations apply entrenamiento --remote -c ${CONFIG_PRODUCCION}`, secretos);

const db = d1Remota({ fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bd, token: secretos.CLOUDFLARE_API_TOKEN });
let r2Hechos = 0;
const fin = await subirCatalogo({
  destino: `${secretos.CLOUDFLARE_ACCOUNT_ID}/${bd}/${bucket}`,
  activos: lotes.map(({ id, lote }) => ({ id, lote })),
  leerActivo: leer,
  leerFichero: async (ruta) => new Uint8Array(await readFile(ruta)),
  r2: { put: (clave, contenido) => r2.put(clave, contenido) },
  subidos: {
    tiene: (k) => subidos.has(k),
    anotar: async (k) => {
      subidos.add(k);
      appendFileSync(SUBIDOS, `${k}\n`);   // una línea a medias solo hace que ese fichero se vuelva a subir
      if (++r2Hechos % 5000 === 0) console.log(`  R2: ${r2Hechos} ficheros más`);
    },
  },
  db,
  apunte: {
    leer: async () => (existsSync(APUNTE) ? JSON.parse(readFileSync(APUNTE, "utf8")) as ApunteSubida : apunteNuevo()),
    guardar: async (a) => escribirAtomico(APUNTE, JSON.stringify(a, null, 1)),
  },
  ahora: () => new Date(),
  presupuesto,
  avisar: (t) => console.log(t),
});

if (fin.estado === "presupuesto") {
  console.log(`Hoy ya van ${fin.apunte.escritas} escrituras de D1. Vuelve a ejecutarlo ${cuandoSeguir(new Date())}.`);
} else {
  const destino = path.join(RAIZ, "app", "public", "catalogo-resumen.json");
  const antes = existsSync(destino) ? readFileSync(destino, "utf8") : "";
  const resumen = await escribirResumen(fin.reservados);
  const cambia = readFileSync(destino, "utf8") !== antes;
  console.log(`Catálogo completo en producción: ${fin.total} setups (${resumen.total} públicos).`
    + (cambia ? " El resumen de la app ha cambiado: hay que hacer commit de app/public/catalogo-resumen.json antes de publicar." : ""));
}
