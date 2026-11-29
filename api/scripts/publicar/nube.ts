/**
 * Lo que comparten `npm run subir` y `npm run publicar` en el ordenador (Node): los ficheros de configuración, los
 * secretos de api/.env.publicar (nunca se imprimen) y wrangler con la cuenta y el token en su entorno.
 */
import { execSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type Wrangler, leerEnv, leerJsonc, sinRellenar } from "./comprobar.ts";

/** Escribe en un temporal y lo cambia de nombre: un corte a mitad no deja el fichero roto (revisión final del 3b). */
export function escribirAtomico(ruta: string, texto: string): void {
  writeFileSync(`${ruta}.tmp`, texto);
  renameSync(`${ruta}.tmp`, ruta);
}

export const API = path.resolve(import.meta.dirname, "..", "..");
export const RAIZ = path.resolve(API, "..");
export const FICHERO_SECRETOS = path.join(API, ".env.publicar");
export const CONFIG_PRODUCCION = "wrangler.produccion.jsonc";
export const CARPETA_SUBIDA = path.join(API, ".subida");   // ignorada por git

export const leerProduccion = () => leerJsonc(readFileSync(path.join(API, CONFIG_PRODUCCION), "utf8")) as Wrangler;
export const leerBase = () => leerJsonc(readFileSync(path.join(API, "wrangler.jsonc"), "utf8")) as Wrangler;
export const leerEnvApp = () => leerEnv(readFileSync(path.join(RAIZ, "app", ".env.production"), "utf8"));
export const leerSecretos = (): Record<string, string> =>
  existsSync(FICHERO_SECRETOS) ? leerEnv(readFileSync(FICHERO_SECRETOS, "utf8")) : {};

/** El entorno de wrangler: la cuenta y el token salen de api/.env.publicar, y sin preguntas (CI). */
function entorno(secretos: Record<string, string>): NodeJS.ProcessEnv {
  return { ...process.env, CLOUDFLARE_API_TOKEN: secretos.CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID: secretos.CLOUDFLARE_ACCOUNT_ID, CI: "1" };
}

export function wrangler(argumentos: string, secretos: Record<string, string>): void {
  execSync(`npx wrangler ${argumentos}`, { cwd: API, stdio: "inherit", env: entorno(secretos) });
}

/** wrangler con `entrada` por la entrada estándar (los secretos del Worker: ni en disco ni en la línea de órdenes). */
export function wranglerConEntrada(argumentos: string, entrada: string, secretos: Record<string, string>): void {
  const r = spawnSync(`npx wrangler ${argumentos}`, { cwd: API, shell: true, input: entrada, stdio: ["pipe", "inherit", "inherit"], env: entorno(secretos) });
  if (r.status !== 0) throw new Error(`wrangler ${argumentos.split(" ")[0]} ha fallado`);
}

/** Si faltan, genera las claves VAPID de producción y las añade a api/.env.publicar (como `claves-push`, sin enseñarlas). */
export async function asegurarVapid(secretos: Record<string, string>): Promise<Record<string, string>> {
  if (!sinRellenar(secretos.VAPID_PUBLICA) && !sinRellenar(secretos.VAPID_PRIVADA)) return secretos;
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publica = Buffer.from(await crypto.subtle.exportKey("raw", par.publicKey)).toString("base64url");
  const { d } = await crypto.subtle.exportKey("jwk", par.privateKey);
  appendFileSync(FICHERO_SECRETOS, `\n# Avisos (VAPID) de producción: generadas por «npm run publicar». Si se pierden, los avisos dejan de llegar.\n`
    + `VAPID_PUBLICA=${publica}\nVAPID_PRIVADA=${d}\n`);
  console.log("Claves VAPID de producción nuevas en api/.env.publicar (no se enseñan).");
  return { ...secretos, VAPID_PUBLICA: publica, VAPID_PRIVADA: d! };
}
