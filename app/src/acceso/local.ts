import type { Acceso } from "./acceso";

const CLAVE = "acceso-local-sub";

/** SOLO MODO SIMULADO: pases firmados por el Worker local (POST /api/dev/token) y Turnstile «local». */
export function crearAccesoLocal(): Acceso {
  let cache: { token: string; caduca: number } | null = null;

  function sub(): string {
    let s = localStorage.getItem(CLAVE);
    if (!s) {
      s = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(CLAVE, s);
    }
    return s;
  }

  return {
    async iniciar() {
      sub();
    },
    async pase(forzar) {
      if (!forzar && cache && cache.caduca > Date.now() + 60_000) return cache.token;
      const r = await fetch("/api/dev/token", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sub: sub() }),
      });
      if (!r.ok) throw new Error("El acceso local no responde");
      const { token } = (await r.json()) as { token: string };
      cache = { token, caduca: Date.now() + 3_600_000 };
      return token;
    },
    async tokenTurnstile() {
      return "local";
    },
  };
}
