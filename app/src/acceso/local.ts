import type { Acceso, DatosAcceso, ResultadoRegistro } from "./acceso";

const CLAVE = "acceso-local-sub";
const CLAVE_CUENTA = "acceso-local-cuenta";
const CLAVE_GOOGLE = "acceso-local-google";   // el email de «Google»; las pruebas de extremo a extremo lo cambian

interface CuentaLocal { proveedor: "google.com" | "password"; email: string }

/**
 * SOLO MODO SIMULADO: pases firmados por el Worker local (POST /api/dev/token) y Turnstile «local». Imita el
 * registro de Firebase: vincular un email a la cuenta del dispositivo o, si ya tenía cuenta, entrar en ella
 * (POST /api/dev/cuenta). Así se prueban el registro y la fusión sin cuentas reales.
 */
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

  function cuenta(): CuentaLocal | null {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_CUENTA) ?? "null");
    } catch {
      return null;
    }
  }

  async function pase(forzar: boolean): Promise<string> {
    if (!forzar && cache && cache.caduca > Date.now() + 60_000) return cache.token;
    const c = cuenta();
    const r = await fetch("/api/dev/token", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(c ? { sub: sub(), proveedor: c.proveedor, email: c.email } : { sub: sub() }),
    });
    if (!r.ok) throw new Error("El acceso local no responde");
    const { token } = (await r.json()) as { token: string };
    cache = { token, caduca: Date.now() + 3_600_000 };
    return token;
  }

  async function pedirCuenta(cuerpo: Record<string, string>): Promise<{ sub: string | null; existente: boolean }> {
    const r = await fetch("/api/dev/cuenta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    if (!r.ok) throw new Error("El acceso local no responde");
    return r.json();
  }

  async function vincularOEntrar(email: string, proveedor: CuentaLocal["proveedor"]): Promise<ResultadoRegistro> {
    const r = await pedirCuenta({ accion: "vincular", email, sub: sub() });
    if (!r.existente) {
      localStorage.setItem(CLAVE_CUENTA, JSON.stringify({ proveedor, email }));
      cache = null;
      return { tipo: "vinculada" };
    }
    const paseInvitado = await pase(false);
    localStorage.setItem(CLAVE, r.sub!);
    localStorage.setItem(CLAVE_CUENTA, JSON.stringify({ proveedor, email }));
    cache = null;
    return { tipo: "existente", paseInvitado };
  }

  function olvidarDispositivo() {
    localStorage.removeItem(CLAVE);
    localStorage.removeItem(CLAVE_CUENTA);
    cache = null;
  }

  return {
    async iniciar() {
      sub();
    },
    pase,
    async tokenTurnstile() {
      return "local";
    },
    datos(): DatosAcceso {
      const c = cuenta();
      return { anonimo: !c, email: c?.email ?? null, nombre: null };
    },
    registrarConGoogle: () => vincularOEntrar(localStorage.getItem(CLAVE_GOOGLE) ?? "google@prueba.local", "google.com"),
    enviarEnlaceEmail: (email) => vincularOEntrar(email, "password"),
    completarEnlaceEmail: (_url, email) => vincularOEntrar(email ?? "", "password"),
    async cerrarSesion() {
      olvidarDispositivo();
    },
    async borrarAcceso() {
      const c = cuenta();
      if (c) await pedirCuenta({ accion: "olvidar", email: c.email });
      olvidarDispositivo();
    },
  };
}
