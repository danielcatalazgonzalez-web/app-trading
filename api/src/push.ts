/**
 * Web Push estándar desde el Worker (spec del hito 6, §2 y §7; decisión 1 del plan): el aviso va cifrado para la
 * suscripción (RFC 8291, «aes128gcm» de la RFC 8188) y firmado con las claves VAPID del servidor (RFC 8292). Sin
 * librerías: WebCrypto y `jose`, que ya es dependencia.
 */
import { SignJWT, importJWK } from "jose";
import { MAX_AVISOS_DIA, fechaLocal } from "@app/nucleo";
import type { Env } from "./env";

/** Los servicios push de los navegadores; a cualquier otro sitio no se manda nada (decisión 2 del plan). */
export const HOSTS_PUSH: readonly (string | RegExp)[] = [
  "fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", /\.push\.apple\.com$/, /\.notify\.windows\.com$/,
];

export function endpointValido(url: string): boolean {
  if (url.length > 1024) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.protocol === "https:" && u.port === "" && HOSTS_PUSH.some((h) => (typeof h === "string" ? u.hostname === h : h.test(u.hostname)));
}

export const aB64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const unir = (...partes: Uint8Array[]) => {
  const total = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    total.set(p, i);
    i += p.length;
  }
  return total;
};
const texto = (s: string) => new TextEncoder().encode(s);
const P256 = { name: "ECDH", namedCurve: "P-256" } as const;
const TAMANO_REGISTRO = 4096;

async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, largo: number): Promise<Uint8Array> {
  const clave = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, clave, largo * 8));
}

/**
 * Cifra el aviso para la suscripción, en un solo registro de 4096 (RFC 8291 §3.4): ECDH entre una clave efímera del
 * servidor y `p256dh`; IKM con `auth`; CEK y nonce con una sal nueva; AES-128-GCM sobre el texto y el delimitador 0x02.
 * El cuerpo es la cabecera (sal ‖ tamaño del registro ‖ 65 ‖ clave pública efímera) y el cifrado. `prueba`: la sal y
 * la clave efímera fijas (el ejemplo de la RFC).
 */
export async function cifrarAviso(contenido: string, s: { p256dh: string; auth: string },
                                  prueba?: { sal: Uint8Array; servidor: CryptoKeyPair }): Promise<Uint8Array> {
  const uaPublica = deB64u(s.p256dh);
  const servidor = prueba?.servidor ?? await crypto.subtle.generateKey(P256, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublica = new Uint8Array(await crypto.subtle.exportKey("raw", servidor.publicKey) as ArrayBuffer);
  const claveUa = await crypto.subtle.importKey("raw", uaPublica, P256, false, []);
  // «public» es el nombre estándar (el que lee el runtime); los tipos de Workers lo llaman «$public» por ser palabra reservada
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: claveUa } as unknown as SubtleCryptoDeriveKeyAlgorithm,
                                                             servidor.privateKey, 256));
  const sal = prueba?.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const ikm = await hkdf(deB64u(s.auth), ecdh, unir(texto("WebPush: info\0"), uaPublica, asPublica), 32);
  const cek = await hkdf(sal, ikm, texto("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, texto("Content-Encoding: nonce\0"), 12);
  const clave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, clave, unir(texto(contenido), new Uint8Array([2]))));
  const tamano = new Uint8Array(4);
  new DataView(tamano.buffer).setUint32(0, TAMANO_REGISTRO);
  return unir(sal, tamano, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

/**
 * «vapid t=<jwt>, k=<clave pública>» (RFC 8292): un JWT ES256 para el origen del servicio push, válido 12 h, firmado
 * con la clave privada (su `d`; `x` e `y` salen de la pública, el punto sin comprimir en base64url).
 */
export async function cabeceraVapid(endpoint: string, claves: { publica: string; privada: string }, sujeto: string, ahora: number): Promise<string> {
  const p = deB64u(claves.publica);
  const privada = await importJWK({ kty: "EC", crv: "P-256", x: aB64u(p.slice(1, 33)), y: aB64u(p.slice(33, 65)), d: claves.privada }, "ES256");
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", typ: "JWT" })
    .setAudience(new URL(endpoint).origin)
    .setExpirationTime(Math.floor(ahora / 1000) + 12 * 3600)
    .setSubject(sujeto)
    .sign(privada);
  return `vapid t=${jwt}, k=${claves.publica}`;
}

export interface Aviso { titulo: string; cuerpo: string; url: string }

/** Manda un aviso. 404 o 410: la suscripción ya no existe («caducada», se borra); otro error, «fallo» (se reintenta otro día). */
export async function enviarAviso(env: Env, s: { endpoint: string; p256dh: string; auth: string }, aviso: Aviso,
                                  hacerFetch: typeof fetch, ahora: number): Promise<"enviado" | "caducada" | "fallo"> {
  if (!env.VAPID_PUBLICA || !env.VAPID_PRIVADA || !endpointValido(s.endpoint)) return "fallo";
  try {
    const respuesta = await hacerFetch(s.endpoint, {
      method: "POST",
      headers: {
        TTL: "43200", Urgency: "normal", "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm",
        Authorization: await cabeceraVapid(s.endpoint, { publica: env.VAPID_PUBLICA, privada: env.VAPID_PRIVADA }, env.VAPID_SUJETO, ahora),
      },
      body: await cifrarAviso(JSON.stringify(aviso), s),
    });
    if (respuesta.status === 404 || respuesta.status === 410) return "caducada";
    return respuesta.ok ? "enviado" : "fallo";
  } catch {
    return "fallo";
  }
}

interface SuscripcionAviso { endpoint: string; usuario: string; p256dh: string; auth: string; zona: string; envios_fecha: string | null; envios: number }

/** La hora (0-23) en una zona en ese instante. */
export function horaLocal(zona: string, instante: number): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: zona, hour: "2-digit", hourCycle: "h23" }).format(instante));
}

const FILAS_POR_UPDATE = 33;   // 3 parámetros por fila: 99 (D1 admite 100 por consulta)

/**
 * Un aviso suelto (spec del hito 9, §12) a las suscripciones de esos usuarios que hoy, en su día local, lleven menos de 2
 * (como el reto diario, hito 6). Suma el envío del día sin tocar cuándo les toca el aviso del reto, y borra las caducadas.
 * Devuelve cuántos mandó.
 */
export async function avisarUsuarios(env: Env, usuarios: string[], aviso: Aviso, ahora: number, hacerFetch: typeof fetch): Promise<number> {
  if (usuarios.length === 0) return 0;
  const { results } = await env.DB.prepare(
    `SELECT endpoint, usuario, p256dh, auth, zona, envios_fecha, envios FROM suscripciones_push WHERE usuario IN (${usuarios.map(() => "?").join(", ")})`,
  ).bind(...usuarios).all<SuscripcionAviso>();
  const caducadas: string[] = [];
  const enviadas: { endpoint: string; envios: number; hoy: string }[] = [];
  for (const s of results) {
    const hoy = fechaLocal(s.zona, ahora);
    const enviosHoy = s.envios_fecha === hoy ? s.envios : 0;
    if (enviosHoy >= MAX_AVISOS_DIA) continue;
    const resultado = await enviarAviso(env, s, aviso, hacerFetch, ahora);
    if (resultado === "caducada") caducadas.push(s.endpoint);
    if (resultado === "enviado") enviadas.push({ endpoint: s.endpoint, envios: enviosHoy + 1, hoy });
  }
  const sentencias: D1PreparedStatement[] = [];
  if (caducadas.length) {
    sentencias.push(env.DB.prepare(`DELETE FROM suscripciones_push WHERE endpoint IN (${caducadas.map(() => "?").join(", ")})`).bind(...caducadas));
  }
  for (let i = 0; i < enviadas.length; i += FILAS_POR_UPDATE) {
    const trozo = enviadas.slice(i, i + FILAS_POR_UPDATE);
    sentencias.push(env.DB.prepare(
      `UPDATE suscripciones_push SET envios = v.column2, envios_fecha = v.column3
       FROM (VALUES ${trozo.map(() => "(?, ?, ?)").join(", ")}) AS v WHERE suscripciones_push.endpoint = v.column1`,
    ).bind(...trozo.flatMap((e) => [e.endpoint, e.envios, e.hoy])));
  }
  if (sentencias.length) await env.DB.batch(sentencias);
  return enviadas.length;
}
