import { describe, expect, it } from "vitest";
import { antesDe, fila, nuevaSesion, pedir, sembrarCompletos, token } from "./ayudas";

describe("GET /sesiones/:sesion/setups/:setup/antes", () => {
  it("entrega el «antes» de un setup de la sesión propia, sin resultados", async () => {
    const filas = [fila(5000, { activo: "antes1" })];
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["antes1"] } });
    const r = await pedir("GET", `/api/sesiones/${s.id}/setups/${filas[0].id}/antes`, { token: t });
    expect(r.status).toBe(200);
    const doc = await r.json();
    expect(doc).toEqual(antesDe(filas[0]));
    expect(doc).not.toHaveProperty("compra");
    expect(doc).not.toHaveProperty("venta");
  });

  it("en el nivel 2 quita la dirección", async () => {
    const filas = [fila(5100, { activo: "antes2" })];
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { nivel: 2, filtros: { activos: ["antes2"] } });
    const doc = await (await pedir("GET", `/api/sesiones/${s.id}/setups/${filas[0].id}/antes`, { token: t })).json();
    expect(doc).not.toHaveProperty("direccion");
    expect(doc).toHaveProperty("stop");
  });

  it("otro usuario no puede leer la sesión ajena", async () => {
    const filas = [fila(5200, { activo: "antes3" })];
    await sembrarCompletos(filas);
    const s = await nuevaSesion(await token(), { filtros: { activos: ["antes3"] } });
    const r = await pedir("GET", `/api/sesiones/${s.id}/setups/${filas[0].id}/antes`, { token: await token() });
    expect(r.status).toBe(404);
  });

  it("un setup que no está en la sesión da 404", async () => {
    const filas = [fila(5300, { activo: "antes4" }), fila(5301, { activo: "antes5" })];
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["antes4"] } });
    const r = await pedir("GET", `/api/sesiones/${s.id}/setups/${filas[1].id}/antes`, { token: t });
    expect(r.status).toBe(404);
  });

  it("ids mal formados dan 404 sin consultar nada", async () => {
    const t = await token();
    expect((await pedir("GET", "/api/sesiones/no-es-uuid/setups/aaaaaaaaaaaa/antes", { token: t })).status).toBe(404);
    expect((await pedir("GET", `/api/sesiones/${crypto.randomUUID()}/setups/MAYUSCULAS1/antes`, { token: t })).status).toBe(404);
  });

  it("no entrega más de 5 setups sin responder (lo que se puede usar sin conexión)", async () => {
    const filas = Array.from({ length: 7 }, (_, i) => fila(5400 + i, { activo: "antes6" }));
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { tamano: 7, filtros: { activos: ["antes6"] } });
    const antes = (i: number) => pedir("GET", `/api/sesiones/${s.id}/setups/${s.setups[i]}/antes`, { token: t });
    for (let i = 0; i < 5; i++) expect((await antes(i)).status).toBe(200);
    const sexto = await antes(5);
    expect(sexto.status).toBe(403);
    expect(await sexto.json()).toEqual({ error: "Responde los setups que ya tienes antes de descargar más", codigo: "limite_descargas" });
    await pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion: s.id, setup: s.setups[0], decision: "dudo" } });
    expect((await antes(5)).status).toBe(200);
    expect((await antes(6)).status).toBe(403);
  });

  it("sin token da 401", async () => {
    expect((await pedir("GET", `/api/sesiones/${crypto.randomUUID()}/setups/aaaaaaaaaaaa/antes`)).status).toBe(401);
  });
});
