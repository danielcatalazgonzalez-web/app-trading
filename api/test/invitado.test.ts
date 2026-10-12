import { describe, expect, it } from "vitest";
import { fila, nuevaSesion, pedir, responder, sembrarCompletos, token } from "./ayudas";

const invitado = () => token({ proveedor: "anonymous" });

describe("invitado: lo que no puede hacer", () => {
  it.each([
    [{ nivel: 2 }], [{ tipo: "examen", tamano: 30 }], [{ filtros: { dificultades: ["dificil"] } }],
    [{ filtros: { activos: ["xauusd", "eurusd"] } }], [{ filtros: { estilos: ["intradia", "swing"] } }],
    [{ filtros: { dificultades: ["facil", "media"] } }], [{ filtros: { tendencias: ["alcista"] } }],
    [{ filtros: { volatilidades: ["alta"] } }], [{ filtros: { sesiones: ["londres"] } }], [{ filtros: { estrategias: ["rebote_rsi"] } }],
  ])("el invitado no puede %j → 403 solo_registrados", async (extra) => {
    const r = await pedir("POST", "/api/sesiones", { token: await invitado(), cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 10, ...extra } });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
  });

  it("con un activo, un estilo y dificultad fácil sí puede", async () => {
    await sembrarCompletos(Array.from({ length: 5 }, (_, i) => fila(i + 900)));
    const s = await nuevaSesion(await invitado(), { tamano: 3, filtros: { activos: ["xauusd"], estilos: ["intradia"], dificultades: ["facil"] } });
    expect(s.setups.length).toBeGreaterThan(0);
  });
});

describe("invitado: 20 setups en total, en sesiones de 10 como mucho", () => {
  it("cada sesión es de 10 como mucho, se recorta a lo que le queda y a los 20 se corta, también en respuestas", async () => {
    await sembrarCompletos(Array.from({ length: 40 }, (_, i) => fila(i + 1)));
    const t = await invitado();
    const a = await nuevaSesion(t, { tamano: 12 });
    expect(a.setups).toHaveLength(10);
    const b = await nuevaSesion(t, { tamano: 12 });   // abierta antes de responder nada: aún le quedan 20
    expect(b.setups).toHaveLength(10);
    for (const s of a.setups) expect((await responder(t, a.id, s, "entraria")).status).toBe(201);
    for (const s of b.setups.slice(0, 5)) expect((await responder(t, b.id, s, "dudo")).status).toBe(201);
    const c = await nuevaSesion(t, { tamano: 12 });
    expect(c.setups).toHaveLength(5);   // le quedan 5
    for (const s of b.setups.slice(5)) expect((await responder(t, b.id, s, "dudo")).status).toBe(201);
    const r21 = await responder(t, c.id, c.setups[0], "dudo");
    expect(r21.status).toBe(403);
    expect(await r21.json()).toMatchObject({ codigo: "limite_invitado", error: "Has usado tus 20 setups de prueba" });
    const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 5 } });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "limite_invitado" });
  });

  it("un registrado no tiene esos límites", async () => {
    await sembrarCompletos(Array.from({ length: 30 }, (_, i) => fila(i + 500)));
    const s = await nuevaSesion(await token(), { nivel: 2, tamano: 20, filtros: { dificultades: ["facil", "media", "dificil"] } });
    expect(s.setups).toHaveLength(20);
  });
});
