import { env } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import { limitadorLleno, pedir, token } from "./ayudas";

it("una ruta desconocida da 404 en JSON con cabeceras de seguridad", async () => {
  const r = await pedir("GET", "/api/no-existe");
  expect(r.status).toBe(404);
  expect(await r.json()).toEqual({ error: "No encontrado", codigo: "no_encontrado" });
  expect(r.headers.get("Content-Type")).toContain("application/json");
  expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(r.headers.get("Cache-Control")).toBe("no-store");
});

it("el navegador de la app recibe permiso CORS", async () => {
  const r = await pedir("OPTIONS", "/api/sesiones", { origen: env.ORIGEN_APP });
  expect(r.status).toBe(204);
  expect(r.headers.get("Access-Control-Allow-Origin")).toBe(env.ORIGEN_APP);
  expect(r.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
});

it("otras webs no reciben permiso CORS", async () => {
  const r = await pedir("OPTIONS", "/api/sesiones", { origen: "https://malvada.example" });
  expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
});

it("las migraciones crean todas las tablas", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
  const nombres = results.map((r) => r.name);
  for (const tabla of ["setups", "usuarios", "sesiones", "sesion_setups", "respuestas"]) expect(nombres).toContain(tabla);
});

it("demasiadas peticiones desde una IP dan 429 antes de mirar el token", async () => {
  const claves: string[] = [];
  const r = await pedir("GET", "/api/yo", { ip: "198.51.100.9", entorno: { LIMITE_IP: limitadorLleno(claves) } });
  expect(r.status).toBe(429);
  expect(r.headers.get("Retry-After")).toBe("60");
  expect(await r.json()).toEqual({ error: "Demasiadas peticiones; espera un minuto", codigo: "limite_ritmo" });
  expect(claves).toEqual(["ip:198.51.100.9"]);
});

it("una petición rechazada queda registrada", async () => {
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await pedir("GET", "/api/no-existe", { ip: "203.0.113.7" });
    expect(aviso).toHaveBeenCalledOnce();
    expect(JSON.parse(String(aviso.mock.calls[0][0]))).toEqual({
      evento: "peticion_rechazada", estado: 404, motivo: "No encontrado", metodo: "GET", ruta: "/api/no-existe", ip: "203.0.113.7",
    });
  } finally {
    aviso.mockRestore();
  }
});

it("las rutas de la API solo existen bajo /api", async () => {
  const r = await pedir("GET", "/yo", { token: await token() });
  expect(r.status).toBe(404);
  expect(await r.json()).toEqual({ error: "No encontrado", codigo: "no_encontrado" });
});

it("un fallo inesperado da 500 con código y sin detalles internos", async () => {
  const fallo = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const dbRota = { prepare() { throw new Error("detalle interno secreto"); } } as unknown as D1Database;
    const r = await pedir("GET", "/api/yo", { token: await token(), entorno: { DB: dbRota } });
    expect(r.status).toBe(500);
    const texto = await r.text();
    expect(JSON.parse(texto)).toEqual({ error: "Error interno", codigo: "interno" });
    expect(texto).not.toContain("secreto");
  } finally {
    fallo.mockRestore();
  }
});
