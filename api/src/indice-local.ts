/**
 * Entrada SOLO LOCAL (api/wrangler.local.jsonc): la API de siempre más un «Google de mentira» que firma pases
 * con el mismo formato que Firebase, y un Turnstile que acepta el token «local». Así la app se prueba sin cuentas.
 * Producción usa src/indice.ts, que no importa este fichero (lo comprueba test/entradas.test.ts).
 */
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { z } from "zod";
import { crearApp } from "./app";
import type { Env } from "./env";
import { json, leerJson } from "./http";

const PeticionPase = z.strictObject({ sub: z.string().regex(/^[a-z0-9-]{8,64}$/) });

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

export default {
  async fetch(request, env, ctx) {
    const { app, clave } = await preparar();
    if (request.method === "POST" && new URL(request.url).pathname === "/api/dev/token") {
      const datos = PeticionPase.safeParse(await leerJson(request).catch(() => null));
      if (!datos.success) return json({ error: "Petición no válida", codigo: "peticion" }, 400);
      const token = await new SignJWT({ firebase: { sign_in_provider: "anonymous" } })
        .setProtectedHeader({ alg: "RS256", kid: "local" })
        .setIssuer(`https://securetoken.google.com/${env.FIREBASE_PROYECTO}`)
        .setAudience(env.FIREBASE_PROYECTO)
        .setSubject(datos.data.sub)
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(clave);
      return json({ token });
    }
    return app.fetch!(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
