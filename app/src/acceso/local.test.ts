import { afterEach, describe, expect, it, vi } from "vitest";
import { crearAccesoLocal } from "./local";

describe("acceso local (Google de mentira)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("guarda un id propio en el dispositivo y reutiliza el pase mientras vale", async () => {
    const peticiones: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      peticiones.push(JSON.parse(init.body as string));
      return Response.json({ token: `pase-${peticiones.length}` });
    });
    const acceso = crearAccesoLocal();
    await acceso.iniciar();
    const sub = localStorage.getItem("acceso-local-sub");
    expect(sub).toMatch(/^[0-9a-f]{32}$/);
    expect(await acceso.pase(false)).toBe("pase-1");
    expect(await acceso.pase(false)).toBe("pase-1");
    expect(await acceso.pase(true)).toBe("pase-2");
    expect(peticiones).toEqual([{ sub }, { sub }]);
    expect(await acceso.tokenTurnstile(document.createElement("div"))).toBe("local");
  });
});

describe("acceso local: registro, entrada en otra cuenta y borrado", () => {
  afterEach(() => vi.unstubAllGlobals());

  function servidorFalso(cuentas: Record<string, string> = {}) {
    const pases: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const cuerpo = JSON.parse(init.body as string);
      if (url === "/api/dev/token") {
        pases.push(cuerpo);
        return Response.json({ token: `pase-${cuerpo.sub}-${cuerpo.proveedor ?? "anonymous"}` });
      }
      if (cuerpo.accion === "olvidar") { delete cuentas[cuerpo.email]; return Response.json({ sub: null, existente: false }); }
      if (cuentas[cuerpo.email]) return Response.json({ sub: cuentas[cuerpo.email], existente: true });
      if (cuerpo.accion === "entrar") return Response.json({ sub: null, existente: false });
      cuentas[cuerpo.email] = cuerpo.sub;
      return Response.json({ sub: cuerpo.sub, existente: false });
    });
    return { pases, cuentas };
  }

  it("registrarse con Google vincula la cuenta del dispositivo y cambia el proveedor del pase", async () => {
    const { pases, cuentas } = servidorFalso();
    localStorage.setItem("acceso-local-google", "yo@prueba.local");
    const acceso = crearAccesoLocal();
    await acceso.iniciar();
    const sub = localStorage.getItem("acceso-local-sub")!;
    expect(acceso.datos()).toEqual({ anonimo: true, email: null, nombre: null, proveedor: null });
    expect(await acceso.registrarConGoogle()).toEqual({ tipo: "vinculada" });
    expect(cuentas["yo@prueba.local"]).toBe(sub);
    expect(acceso.datos()).toMatchObject({ anonimo: false, email: "yo@prueba.local" });
    await acceso.pase(false);
    expect(pases.at(-1)).toEqual({ sub, proveedor: "google.com", email: "yo@prueba.local", autenticadoEn: 0 });
  });

  it("si el email ya tiene cuenta, entra en ella y devuelve el pase del invitado", async () => {
    servidorFalso({ "yo@prueba.local": "cuenta-existente" });
    const acceso = crearAccesoLocal();
    await acceso.iniciar();
    const invitado = localStorage.getItem("acceso-local-sub")!;
    const r = await acceso.enviarEnlaceEmail("yo@prueba.local");
    expect(r).toEqual({ tipo: "existente", paseInvitado: `pase-${invitado}-anonymous` });
    expect(localStorage.getItem("acceso-local-sub")).toBe("cuenta-existente");
    expect(await acceso.pase(false)).toBe("pase-cuenta-existente-password");
  });

  it("cerrar sesión deja el dispositivo como nuevo; borrar además olvida el email", async () => {
    const { cuentas } = servidorFalso();
    const acceso = crearAccesoLocal();
    await acceso.iniciar();
    await acceso.registrarConGoogle();
    await acceso.borrarAcceso();
    expect(cuentas["google@prueba.local"]).toBeUndefined();
    expect(localStorage.getItem("acceso-local-sub")).toBeNull();
    expect(acceso.datos().anonimo).toBe(true);
  });

  it("volver a identificarse: con Google al momento; con email, con el enlace que se apunta en el dispositivo", async () => {
    servidorFalso();
    const acceso = crearAccesoLocal();
    await acceso.iniciar();
    expect(acceso.datos().proveedor).toBeNull();
    await acceso.registrarConGoogle();
    expect(acceso.datos().proveedor).toBe("google");
    expect(await acceso.identificacionReciente()).toBe(false);
    expect(await acceso.reidentificar()).toBe("listo");
    expect(await acceso.identificacionReciente()).toBe(true);

    localStorage.clear();
    const otro = crearAccesoLocal();
    await otro.iniciar();
    await otro.enviarEnlaceEmail("yo@prueba.local");
    expect(otro.datos().proveedor).toBe("email");
    expect(await otro.reidentificar()).toBe("enlace_enviado");
    expect(await otro.identificacionReciente()).toBe(false);
    const enlace = localStorage.getItem("acceso-local-enlace")!;
    expect(enlace).toMatch(/^\/acceso\/email\?borrar=1&/);
    await expect(otro.completarReidentificacion("/acceso/email?borrar=1&oobCode=otro")).rejects.toThrow();
    await otro.completarReidentificacion(enlace);
    expect(await otro.identificacionReciente()).toBe(true);
  });
});
