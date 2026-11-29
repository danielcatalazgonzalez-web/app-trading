/**
 * Lo que `npm run publicar` comprueba antes de tocar la nube (plan del hito 3b, T1). Sin imports de Node: también lo
 * prueban las pruebas de la API, en el simulador de Cloudflare. Nunca devuelve el valor de un secreto, solo su nombre.
 */

interface Limitador { name: string; namespace_id: string; simple: { limit: number; period: number } }

/** Lo que se lee de un fichero de wrangler (solo los campos que se comprueban). */
export interface Wrangler {
  name: string;
  main: string;
  compatibility_date: string;
  workers_dev?: boolean;
  preview_urls?: boolean;
  vars: Record<string, string>;
  triggers: { crons: string[] };
  d1_databases: { binding: string; database_name: string; database_id: string; migrations_dir?: string }[];
  r2_buckets: { binding: string; bucket_name: string; jurisdiction?: string }[];
  ratelimits: Limitador[];
  assets?: { directory: string; not_found_handling?: string; run_worker_first?: string[] };
  observability?: { enabled: boolean; logs?: { invocation_logs?: boolean } };
}

export interface Configuracion {
  produccion: Wrangler;   // api/wrangler.produccion.jsonc
  base: Wrangler;         // api/wrangler.jsonc, la que usan las pruebas
  envApp: Record<string, string>;   // app/.env.production
}

/** JSON con comentarios (// y /* *\/) y comas finales, como los ficheros de wrangler. */
export function leerJsonc(texto: string): unknown {
  let limpio = "";
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '"') {   // un texto entero, con sus escapes: dentro no hay comentarios
      let j = i + 1;
      while (j < texto.length && texto[j] !== '"') j += texto[j] === "\\" ? 2 : 1;
      limpio += texto.slice(i, j + 1);
      i = j;
    } else if (c === "/" && texto[i + 1] === "/") {
      while (i < texto.length && texto[i] !== "\n") i++;
      limpio += "\n";
    } else if (c === "/" && texto[i + 1] === "*") {
      i = texto.indexOf("*/", i + 2);
      if (i < 0) throw new Error("Comentario sin cerrar");
      i++;
    } else {
      limpio += c;
    }
  }
  return JSON.parse(limpio.replace(/,(\s*[}\]])/g, "$1"));
}

/** Un fichero .env: CLAVE=valor por línea; las líneas vacías y las que empiezan por # no cuentan. */
export function leerEnv(texto: string): Record<string, string> {
  const valores: Record<string, string> = {};
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(linea);
    if (m && !linea.trimStart().startsWith("#")) valores[m[1]] = m[2].trim();
  }
  return valores;
}

/** Los secretos de api/.env.publicar que necesitan la subida y la publicación. */
export const SECRETOS = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "TURNSTILE_SECRETO", "R2_CLAVE_ID", "R2_CLAVE_SECRETA"] as const;

/** Un valor que sigue siendo el de ejemplo de api/.env.publicar («pega-aqui-…») o está vacío. */
export const sinRellenar = (valor: string | undefined): boolean => !valor || valor.startsWith("pega-aqui");

export function problemasSecretos(env: Record<string, string | undefined>, nombres: readonly string[] = SECRETOS): string[] {
  return nombres.filter((n) => sinRellenar(env[n])).map((n) => `Falta ${n} en api/.env.publicar`);
}

const APP_OBLIGATORIAS = ["VITE_FIREBASE_API_KEY", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_APP_ID",
                          "VITE_TURNSTILE_CLAVE"] as const;
const VARS = ["FIREBASE_PROYECTO", "ORIGEN_APP", "DIARIO_INICIO", "VAPID_SUJETO"] as const;
const ORIGEN = /^https:\/\/app\.[a-z0-9-]+\.workers\.dev$/;
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Todo lo que impide publicar con estos ficheros; vacío si se puede. Los «Falta …» son valores aún por rellenar. */
export function problemasConfiguracion({ produccion: p, base, envApp }: Configuracion): string[] {
  const problemas: string[] = [];
  const falta = (que: string, donde: string) => problemas.push(`Falta ${que} en ${donde}`);
  const mal = (texto: string) => problemas.push(texto);
  const WP = "api/wrangler.produccion.jsonc";

  for (const v of VARS) if (!p.vars?.[v]) falta(v, WP);
  if (!p.d1_databases?.[0]?.database_id) falta("database_id", WP);
  for (const v of APP_OBLIGATORIAS) if (!envApp[v]) falta(v, "app/.env.production");

  const origen = p.vars?.ORIGEN_APP ?? "";
  if (origen && !ORIGEN.test(origen)) mal(`ORIGEN_APP tiene que ser https://app.<subdominio>.workers.dev, sin barra final (${WP})`);
  const proyecto = envApp.VITE_FIREBASE_PROJECT_ID;
  if (proyecto && p.vars?.FIREBASE_PROYECTO && proyecto !== p.vars.FIREBASE_PROYECTO) {
    mal("VITE_FIREBASE_PROJECT_ID (app/.env.production) no es el FIREBASE_PROYECTO de la API");
  }
  const dominio = envApp.VITE_FIREBASE_AUTH_DOMAIN;
  if (dominio && ORIGEN.test(origen) && dominio !== new URL(origen).host) {
    mal("VITE_FIREBASE_AUTH_DOMAIN tiene que ser el dominio de la app (el Worker pasa /__/auth/* a Firebase)");
  }
  const dia = p.vars?.DIARIO_INICIO ?? "";
  if (dia && !(/^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(`${dia}T00:00:00Z`)))) mal("DIARIO_INICIO tiene que ser AAAA-MM-DD");
  const sujeto = p.vars?.VAPID_SUJETO ?? "";
  if (sujeto && !/^mailto:[^@\s]+@[^@\s]+$/.test(sujeto)) mal("VAPID_SUJETO tiene que ser mailto:<email>");

  if (p.name !== "app") mal(`name tiene que ser «app»: la dirección es https://app.<subdominio>.workers.dev (${WP})`);
  if (p.main !== "src/indice.ts") mal("main tiene que ser src/indice.ts (sin el acceso local)");
  if (p.compatibility_date !== base.compatibility_date) mal("compatibility_date no es el de wrangler.jsonc, con el que se prueba");
  if (p.assets?.directory !== "../app/dist" || p.assets?.not_found_handling !== "single-page-application") {
    mal("assets tiene que servir ../app/dist como single-page-application");
  }
  const primero = p.assets?.run_worker_first ?? [];
  if (!["/api/*", "/__/auth/*"].every((r) => primero.includes(r))) mal("assets.run_worker_first tiene que llevar /api/* y /__/auth/*");
  if (!igual(p.ratelimits, base.ratelimits)) mal("ratelimits no son los de wrangler.jsonc");
  if (!igual(p.triggers?.crons, base.triggers?.crons)) mal("triggers.crons no son los de wrangler.jsonc");
  const bd = p.d1_databases?.[0];
  if (bd?.binding !== "DB" || bd.database_name !== base.d1_databases[0].database_name || bd.migrations_dir !== "migraciones") {
    mal("d1_databases no es la base «entrenamiento» con sus migraciones");
  }
  const r2 = p.r2_buckets?.[0];
  if (r2?.binding !== "SETUPS" || r2.bucket_name !== base.r2_buckets[0].bucket_name) mal("r2_buckets no es el bucket de los setups");
  if (r2?.jurisdiction !== "eu") mal("r2_buckets[0].jurisdiction tiene que ser «eu» (datos en la UE)");
  if (p.observability?.enabled !== true) mal("observability.enabled tiene que ser true (registros del Worker)");
  else if (p.observability.logs?.invocation_logs !== false) {
    mal("observability.logs.invocation_logs tiene que ser false: la petición del enlace del email lleva un código de acceso en la URL");
  }
  if (p.preview_urls !== false) mal("preview_urls tiene que ser false");
  if (p.workers_dev !== true) mal("workers_dev tiene que ser true");
  return problemas;
}
