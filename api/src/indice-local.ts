/**
 * Entrada SOLO LOCAL (api/wrangler.local.jsonc): la API de siempre más un «Google de mentira» que firma pases
 * con el mismo formato que Firebase, y un Turnstile que acepta el token «local». Así la app se prueba sin cuentas.
 * Además imita las cuentas con email de Firebase (registro, entrar en una cuenta existente y olvidarla), para probar
 * el registro y la fusión (spec del hito 5, §12). Producción usa src/indice.ts, que no importa este fichero
 * (lo comprueba test/entradas.test.ts).
 *
 * Para la simulación de carga (2026-12-07), cada respuesta de la API lleva en cabeceras `x-medida-*` lo que gastó de
 * D1 y R2 (src/medir-local.ts), y `GET /api/dev/medidas` da el total desde el arranque o desde el último
 * `DELETE /api/dev/medidas` (peticiones, consultas, filas leídas y escritas, R2 y pasadas de la tarea programada).
 */
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { z } from "zod";
import { crearApp } from "./app";
import type { Env } from "./env";
import { json, leerJson } from "./http";
import { conMedidas, medidasVacias, medirD1, medirR2 } from "./medir-local";

/** Lo gastado desde el arranque (o desde el último DELETE /api/dev/medidas), con la tarea programada incluida. */
let total = medidasVacias();
let pasadasTarea = 0;
const medido = (env: Env, destinos: ReturnType<typeof medidasVacias>[]): Env =>
  ({ ...env, DB: medirD1(env.DB, destinos), SETUPS: medirR2(env.SETUPS, destinos) });

const PeticionPase = z.strictObject({
  sub: z.string().regex(/^[a-z0-9-]{8,64}$/),
  proveedor: z.enum(["anonymous", "google.com", "password"]).default("anonymous"),
  email: z.email().max(200).optional(),
  // cuándo se identificó (segundos), como el auth_time de Firebase; sin él, al firmar
  autenticadoEn: z.number().int().nonnegative().optional(),
});
const PeticionCuenta = z.discriminatedUnion("accion", [
  z.strictObject({ accion: z.literal("vincular"), email: z.email().max(200), sub: z.string().regex(/^[a-z0-9-]{8,64}$/) }),
  z.strictObject({ accion: z.literal("entrar"), email: z.email().max(200) }),
  z.strictObject({ accion: z.literal("olvidar"), email: z.email().max(200) }),
]);

// Workers no deja generar claves al cargar el módulo: se preparan en la primera petición.
let preparado: Promise<{ app: ExportedHandler<Env>; clave: CryptoKey }> | undefined;
function preparar() {
  preparado ??= (async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
    const jwk = { ...(await exportJWK(publicKey)), kid: "local", alg: "RS256", use: "sig" };
    const app = crearApp({ claves: createLocalJWKSet({ keys: [jwk] }), verificarTurnstile: async (t) => t === "local" });
    return { app, clave: privateKey };
  })();
  return preparado;
}

/** Dónde se guarda, en el R2 local, a qué cuenta (sub) pertenece cada email. */
async function claveCuenta(email: string): Promise<string> {
  const huella = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.toLowerCase()));
  return `dev-cuentas/${Array.from(new Uint8Array(huella), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function cuentaPorEmail(env: Env, email: string): Promise<string | null> {
  const objeto = await env.SETUPS.get(await claveCuenta(email));
  return objeto ? await objeto.text() : null;
}

export default {
  async fetch(request, env, ctx) {
    const { app, clave } = await preparar();
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/api/dev/token") {
      const datos = PeticionPase.safeParse(await leerJson(request).catch(() => null));
      if (!datos.success) return json({ error: "Petición no válida", codigo: "peticion" }, 400);
      const { sub, proveedor, email, autenticadoEn } = datos.data;
      const token = await new SignJWT({
        // como el enlace por email de Firebase, que deja el email verificado (src/auth.ts lo exige)
        firebase: { sign_in_provider: proveedor }, ...(email ? { email, email_verified: true } : {}),
        auth_time: autenticadoEn ?? Math.floor(Date.now() / 1000),
      })
        .setProtectedHeader({ alg: "RS256", kid: "local" })
        .setIssuer(`https://securetoken.google.com/${env.FIREBASE_PROYECTO}`)
        .setAudience(env.FIREBASE_PROYECTO)
        .setSubject(sub)
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(clave);
      return json({ token });
    }
    if (request.method === "POST" && pathname === "/api/dev/cuenta") {
      const datos = PeticionCuenta.safeParse(await leerJson(request).catch(() => null));
      if (!datos.success) return json({ error: "Petición no válida", codigo: "peticion" }, 400);
      const peticion = datos.data;
      const existente = await cuentaPorEmail(env, peticion.email);
      if (peticion.accion === "olvidar") {
        await env.SETUPS.delete(await claveCuenta(peticion.email));
        return json({ sub: null, existente: false });
      }
      if (existente) return json({ sub: existente, existente: true });
      if (peticion.accion === "entrar") return json({ sub: null, existente: false });
      await env.SETUPS.put(await claveCuenta(peticion.email), peticion.sub);
      return json({ sub: peticion.sub, existente: false });
    }
    if (pathname === "/api/dev/medidas" && (request.method === "GET" || request.method === "DELETE")) {
      if (request.method === "DELETE") {
        total = medidasVacias();
        pasadasTarea = 0;
      }
      return json({ ...total, pasadasTarea });
    }
    const esta = medidasVacias();
    esta.peticiones = 1;
    total.peticiones++;
    return conMedidas(await app.fetch!(request, medido(env, [esta, total]), ctx), esta);
  },
  // la tarea programada, como en producción (en local se lanza a mano con «wrangler dev --test-scheduled»)
  async scheduled(controller, env, ctx) {
    const { app } = await preparar();
    pasadasTarea++;
    await app.scheduled!(controller, medido(env, [total]), ctx);
  },
} satisfies ExportedHandler<Env>;
