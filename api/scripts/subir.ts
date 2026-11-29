/**
 * Sube el catálogo a producción (plan del hito 3b, T3): primero todos los ficheros a R2 y después las filas de D1, sin
 * pasarse de las escrituras del día del plan gratuito. Se ejecuta una vez al día hasta que diga «completa» (~7 días).
 * Lo hecho se apunta en api/.subida/ (ignorada por git): si se corta, se vuelve a ejecutar y sigue.
 *
 *     npm run subir -w @app/api                          # lo que toque hoy
 *     npm run subir -w @app/api -- --presupuesto 50000   # menos escrituras hoy (por defecto, 90.000)
 *     npm run subir -w @app/api -- --verificar           # lista el bucket y vuelve a subir lo que falte
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { problemasSecretos } from "./publicar/comprobar.ts";
import { CARPETA_SUBIDA, CONFIG_PRODUCCION, RAIZ, leerProduccion, leerSecretos, wrangler } from "./publicar/nube.ts";
import { SALIDA, escribirResumen, leerActivo, leerActivos } from "./salida.ts";
import { d1Remota } from "./subida/d1-remota.ts";
import { PRESUPUESTO_DIARIO, cuandoSeguir } from "./subida/presupuesto.ts";
import { r2S3 } from "./subida/r2.ts";
import { type ApunteSubida, apunteNuevo, subirCatalogo } from "./subida/subir-catalogo.ts";

const SUBIDOS = path.join(CARPETA_SUBIDA, "r2.txt");
const APUNTE = path.join(CARPETA_SUBIDA, "d1.json");
const argumento = (nombre: string) => {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const secretos = leerSecretos();
const faltan = problemasSecretos(secretos);
const produccion = leerProduccion();
const bd = produccion.d1_databases[0].database_id;
if (faltan.length || !bd) {
  for (const f of faltan) console.error(f);
  if (!bd) console.error(`Falta database_id en api/${CONFIG_PRODUCCION}`);
  process.exit(1);
}
mkdirSync(CARPETA_SUBIDA, { recursive: true });

const { activos } = await leerActivos();
const ids = activos.map((a) => a.id);
const cache = new Map<string, Awaited<ReturnType<typeof leerActivo>>>();
const leer = async (id: string) => {
  if (!cache.has(id)) cache.set(id, await leerActivo(SALIDA, id));
  return cache.get(id)!;
};
const subidos = new Set(existsSync(SUBIDOS) ? readFileSync(SUBIDOS, "utf8").split(/\r?\n/).filter(Boolean) : []);
const r2 = r2S3({
  fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bucket: produccion.r2_buckets[0].bucket_name,
  claveId: secretos.R2_CLAVE_ID, claveSecreta: secretos.R2_CLAVE_SECRETA, jurisdiccion: "eu",
});

if (process.argv.includes("--verificar")) {
  console.log("Listando el bucket…");
  const enR2 = new Set(await r2.listar());
  const esperadas = (await Promise.all(ids.map(async (id) => (await leer(id)).ficheros.map(([clave]) => clave)))).flat();
  const faltanR2 = esperadas.filter((k) => !enR2.has(k));
  console.log(`En R2: ${enR2.size} ficheros; esperados: ${esperadas.length}; faltan: ${faltanR2.length}.`);
  if (faltanR2.length) {   // fuera del apunte: la próxima subida los vuelve a subir
    for (const k of faltanR2) subidos.delete(k);
    writeFileSync(SUBIDOS, [...subidos].join("\n") + "\n");
    console.log("Quitados del apunte: «npm run subir -w @app/api» los sube.");
  }
  process.exit(0);
}

console.log("Migraciones de D1 en producción…");
wrangler(`d1 migrations apply entrenamiento --remote -c ${CONFIG_PRODUCCION}`, secretos);

const db = d1Remota({ fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bd, token: secretos.CLOUDFLARE_API_TOKEN });
let r2Hechos = 0;
const fin = await subirCatalogo({
  activos: ids,
  leerActivo: leer,
  leerFichero: async (ruta) => new Uint8Array(await readFile(ruta)),
  r2: { put: (clave, contenido) => r2.put(clave, contenido) },
  subidos: {
    tiene: (k) => subidos.has(k),
    anotar: async (k) => {
      subidos.add(k);
      appendFileSync(SUBIDOS, `${k}\n`);
      if (++r2Hechos % 5000 === 0) console.log(`  R2: ${r2Hechos} ficheros más`);
    },
  },
  db,
  apunte: {
    leer: async () => (existsSync(APUNTE) ? JSON.parse(readFileSync(APUNTE, "utf8")) as ApunteSubida : apunteNuevo()),
    guardar: async (a) => writeFileSync(APUNTE, JSON.stringify(a, null, 1)),
  },
  ahora: () => new Date(),
  presupuesto: Number(argumento("--presupuesto") ?? PRESUPUESTO_DIARIO),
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
