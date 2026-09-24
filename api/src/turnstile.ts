import type { Env } from "./env";

export const URL_SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** ¿El token de Turnstile es válido, para la acción «alta» y emitido en nuestra web? */
export type VerificarTurnstile = (token: string, ip: string, env: Env) => Promise<boolean>;

export function crearVerificadorTurnstile(hacerFetch: typeof fetch = fetch): VerificarTurnstile {
  return async (token, ip, env) => {
    if (!env.TURNSTILE_SECRETO) {
      console.error("Falta el secreto TURNSTILE_SECRETO");
      return false;
    }
    const cuerpo = new FormData();
    cuerpo.set("secret", env.TURNSTILE_SECRETO);
    cuerpo.set("response", token);
    if (ip !== "desconocida") cuerpo.set("remoteip", ip);
    try {
      const r = await hacerFetch(URL_SITEVERIFY, { method: "POST", body: cuerpo });
      if (!r.ok) return false;
      const datos = await r.json() as { success?: boolean; action?: string; hostname?: string };
      return datos.success === true && datos.action === "alta" && datos.hostname === new URL(env.ORIGEN_APP).hostname;
    } catch {
      return false;
    }
  };
}
