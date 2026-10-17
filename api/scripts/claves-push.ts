/**
 * Genera el par de claves VAPID de los avisos para la API local y lo escribe en api/.dev.vars (ignorado por git),
 * sustituyendo el que hubiera. Nunca las imprime. Las de producción, en el 3b, van como secreto del Worker.
 *
 *     npm run claves-push -w @app/api
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const FICHERO = path.resolve(import.meta.dirname, "..", ".dev.vars");
const b64u = (b: ArrayBuffer) => Buffer.from(b).toString("base64url");

const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publica = b64u(await crypto.subtle.exportKey("raw", par.publicKey));
const { d } = await crypto.subtle.exportKey("jwk", par.privateKey);
const resto = existsSync(FICHERO)
  ? readFileSync(FICHERO, "utf8").split(/\r?\n/).filter((l) => l.trim() !== "" && !/^VAPID_(PUBLICA|PRIVADA)=/.test(l))
  : [];
writeFileSync(FICHERO, [...resto, `VAPID_PUBLICA=${publica}`, `VAPID_PRIVADA=${d}`, ""].join("\n"));
console.log(`Claves VAPID nuevas en ${path.relative(process.cwd(), FICHERO)} (no se enseñan). Reinicia la API local para usarlas.`);
