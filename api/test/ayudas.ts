import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { crearApp } from "../src/app";
import type { Env } from "../src/env";
import { type FilaSetup, SQL_INSERTAR_SETUP, azarDe, valoresFila } from "../src/catalogo";

const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "clave-prueba", alg: "RS256", use: "sig" };
export const clavesPrueba = createLocalJWKSet({ keys: [jwk] });
export const otraClavePrivada = (await generateKeyPair("RS256")).privateKey;
export const app = crearApp({ claves: clavesPrueba });

export interface OpcionesToken {
  sub?: string;
  proyecto?: string;
  caduca?: number;        // segundos desde 1970
  proveedor?: string;
  clave?: CryptoKey;
}

export async function token(opciones: OpcionesToken = {}): Promise<string> {
  const proyecto = opciones.proyecto ?? env.FIREBASE_PROYECTO;
  return new SignJWT({ firebase: { sign_in_provider: opciones.proveedor ?? "anonymous" } })
    .setProtectedHeader({ alg: "RS256", kid: "clave-prueba" })
    .setIssuer(`https://securetoken.google.com/${proyecto}`)
    .setAudience(proyecto)
    .setSubject(opciones.sub ?? crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(opciones.caduca ?? Math.floor(Date.now() / 1000) + 3600)
    .sign(opciones.clave ?? privateKey);
}

export interface OpcionesPeticion {
  token?: string;
  cuerpo?: unknown;
  cuerpoCrudo?: string;
  origen?: string;
  ip?: string;                // por defecto, una distinta en cada petición (así no salta el límite por IP)
  entorno?: Partial<Env>;     // para sustituir bindings, p. ej. un limitador lleno
}

const ipAlAzar = () => `10.${Array.from(crypto.getRandomValues(new Uint8Array(3))).join(".")}`;

/** Limitador que siempre responde «límite superado» y apunta las claves que le piden. */
export function limitadorLleno(claves: string[] = []): RateLimit {
  return { limit: async ({ key }: { key: string }) => { claves.push(key); return { success: false }; } } as RateLimit;
}

export async function pedir(metodo: string, ruta: string, opciones: OpcionesPeticion = {},
                            aplicacion = app): Promise<Response> {
  const cabeceras = new Headers();
  if (opciones.token) cabeceras.set("Authorization", `Bearer ${opciones.token}`);
  if (opciones.origen) cabeceras.set("Origin", opciones.origen);
  cabeceras.set("CF-Connecting-IP", opciones.ip ?? ipAlAzar());
  let cuerpo: string | undefined = opciones.cuerpoCrudo;
  if (opciones.cuerpo !== undefined) {
    cabeceras.set("Content-Type", "application/json");
    cuerpo = JSON.stringify(opciones.cuerpo);
  }
  const peticion = new Request(`https://api.prueba${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo });
  const ctx = createExecutionContext();
  const entorno = opciones.entorno ? { ...env, ...opciones.entorno } : env;
  const respuesta = await aplicacion.fetch!(peticion, entorno, ctx);
  await waitOnExecutionContext(ctx);
  return respuesta;
}

const ALFABETO = "abcdefghijkmnpqrstuvwxyz23456789";

/** Id válido (12 caracteres del alfabeto de la fábrica) distinto para cada número. */
export function idPrueba(i: number): string {
  let s = "";
  let x = i;
  do {
    s = ALFABETO[x % 32] + s;
    x = Math.floor(x / 32);
  } while (x > 0);
  return s.padStart(12, "a");
}

export function fila(i: number, cambios: Partial<FilaSetup> = {}): FilaSetup {
  const id = idPrueba(i);
  return {
    id, activo: "xauusd", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
    tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil",
    indicadores: '["RSI"]', reserva: 0, azar: azarDe(id), ...cambios,
  };
}

export async function sembrarFilas(filas: FilaSetup[]): Promise<void> {
  for (let i = 0; i < filas.length; i += 100) {
    await env.DB.batch(filas.slice(i, i + 100).map((f) => env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(f))));
  }
}
