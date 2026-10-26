import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { decodificarSub, limitadorLleno, pedir, token, vaciarTablasRangos } from "./ayudas";

const DIA = 86_400_000;
const haceDias = (dias: number) => new Date(Date.now() - dias * DIA).toISOString();
const enDias = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();
/** Dentro de un minuto de lo esperado (la petición tarda unos milisegundos). */
const cercaDe = (instante: string, esperado: string) => Math.abs(Date.parse(instante) - Date.parse(esperado)) < 60_000;

const elegir = (t: string, apodo: unknown) => pedir("PUT", "/api/yo/apodo", { token: t, cuerpo: { apodo } });
const libre = (t: string, apodo: string) => pedir("GET", `/api/yo/apodo/libre?apodo=${encodeURIComponent(apodo)}`, { token: t });
const retenido = (normal: string) =>
  env.DB.prepare("SELECT normal, dueno, hasta FROM apodos_retenidos WHERE normal = ?").bind(normal).first<{ normal: string; dueno: string | null; hasta: string }>();
const filaUsuario = (id: string) =>
  env.DB.prepare("SELECT apodo, apodo_normal, apodo_cambiado FROM usuarios WHERE id = ?").bind(id)
    .first<{ apodo: string | null; apodo_normal: string | null; apodo_cambiado: string | null }>();
const cuando = (id: string, iso: string | null) => env.DB.prepare("UPDATE usuarios SET apodo_cambiado = ? WHERE id = ?").bind(iso, id).run();

// El almacenamiento dura todo el fichero y el índice del apodo es único: cada prueba empieza sin apodos ni retenciones.
beforeEach(async () => {
  await vaciarTablasRangos();
  await env.DB.prepare("UPDATE usuarios SET apodo = NULL, apodo_normal = NULL, apodo_cambiado = NULL").run();
});

describe("elegir el apodo", () => {
  it("«Pepe_Trader» se guarda como se escribió, con su forma normalizada, y el plazo de 30 días empieza ya", async () => {
    const t = await token();
    const r = await elegir(t, "Pepe_Trader");
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ apodo: string; proximoCambio: string }>();
    expect(cuerpo.apodo).toBe("Pepe_Trader");
    expect(cercaDe(cuerpo.proximoCambio, enDias(30))).toBe(true);
    const fila = (await filaUsuario(decodificarSub(t)))!;
    expect(fila).toMatchObject({ apodo: "Pepe_Trader", apodo_normal: "pepetrader" });
    expect(cercaDe(fila.apodo_cambiado!, new Date().toISOString())).toBe(true);
  });

  it("otro usuario con «pepetr4der» (la misma forma normalizada) → 409 apodo_cogido", async () => {
    await elegir(await token(), "Pepe_Trader");
    const otro = await token();
    const r = await elegir(otro, "pepetr4der");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "apodo_cogido" });
    expect((await filaUsuario(decodificarSub(otro)))!.apodo).toBeNull();
  });

  it.each(["Adm1n", "s0p0rte_", "LeGanasAlAzar"])("«%s» → 400 apodo_no_permitido", async (apodo) => {
    const r = await elegir(await token(), apodo);
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ codigo: "apodo_no_permitido" });
  });

  it.each(["abc", "____", "ab__", "Peña", "Pepe Trader", "a".repeat(21), ""])("«%s» → 400 apodo_formato", async (apodo) => {
    const r = await elegir(await token(), apodo);
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ codigo: "apodo_formato" });
  });

  it("sin apodo, con otro campo, o con algo que no es un texto → 400 peticion", async () => {
    const t = await token();
    for (const cuerpo of [{}, { apodo: 7 }, { apodo: null }, { apodo: "Pepe_Trader", oculto: true }]) {
      const r = await pedir("PUT", "/api/yo/apodo", { token: t, cuerpo });
      expect(r.status, JSON.stringify(cuerpo)).toBe(400);
      expect(await r.json()).toMatchObject({ codigo: "peticion" });
    }
    expect((await pedir("PUT", "/api/yo/apodo", { token: t, cuerpoCrudo: "{roto" })).status).toBe(400);
  });

  it("dos a la vez con la misma forma normalizada: el índice único decide, uno recibe 409 apodo_cogido", async () => {
    const [a, b] = [await token(), await token()];
    const rs = await Promise.all([elegir(a, "Carrera_FX"), elegir(b, "carrer4_fx")]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const perdedora = rs.find((r) => r.status === 409)!;
    expect(await perdedora.json()).toMatchObject({ codigo: "apodo_cogido" });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE apodo_normal = 'carrerafx'").first())).toEqual({ n: 1 });
  });

  it("el mismo usuario desde dos dispositivos con apodos distintos: gana uno y el otro recibe 409 apodo_plazo", async () => {
    const t = await token();
    const rs = await Promise.all([elegir(t, "Primero_FX"), elegir(t, "Segundo_FX")]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const perdedora = rs.find((r) => r.status === 409)!;
    expect(await perdedora.json()).toMatchObject({ codigo: "apodo_plazo" });
    const fila = (await filaUsuario(decodificarSub(t)))!;
    expect(fila.apodo).toBe((await rs.find((r) => r.status === 200)!.json<{ apodo: string }>()).apodo);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM apodos_retenidos").first()).toEqual({ n: 0 });   // el que perdió nunca fue suyo
  });

  it("los invitados reciben 403 solo_registrados en todo lo de apodos y privacidad", async () => {
    const inv = await token({ proveedor: "anonymous" });
    const llamadas = [
      pedir("PUT", "/api/yo/apodo", { token: inv, cuerpo: { apodo: "Pepe_Trader" } }),
      libre(inv, "Pepe_Trader"),
      pedir("GET", "/api/yo/privacidad", { token: inv }),
      pedir("PUT", "/api/yo/privacidad", { token: inv, cuerpo: { oculto: true } }),
    ];
    for (const r of await Promise.all(llamadas)) {
      expect(r.status).toBe(403);
      expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
    }
    expect((await filaUsuario(decodificarSub(inv)))!.apodo).toBeNull();
  });

  it("sin sesión → 401", async () => {
    expect((await pedir("PUT", "/api/yo/apodo", { cuerpo: { apodo: "Pepe_Trader" } })).status).toBe(401);
    expect((await pedir("GET", "/api/yo/apodo/libre?apodo=Pepe_Trader")).status).toBe(401);
  });
});

describe("cambiar el apodo: un cambio cada 30 días", () => {
  it("antes de 30 días → 409 apodo_plazo con la fecha del próximo cambio, y no cambia nada", async () => {
    const t = await token();
    const primero = await (await elegir(t, "Pepe_Trader")).json<{ proximoCambio: string }>();
    const r = await elegir(t, "Otro_Nombre");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "apodo_plazo", proximoCambio: primero.proximoCambio });
    expect(await filaUsuario(decodificarSub(t))).toMatchObject({ apodo: "Pepe_Trader", apodo_normal: "pepetrader" });
    expect(await retenido("pepetrader")).toBeNull();
  });

  it("a los 29 días todavía no; con el último cambio de hace 31 días se puede, y el viejo queda retenido 30 días para su dueño", async () => {
    const t = await token();
    const id = decodificarSub(t);
    await elegir(t, "Pepe_Trader");
    await cuando(id, haceDias(29));
    expect((await elegir(t, "Otro_Nombre")).status).toBe(409);
    await cuando(id, haceDias(31));
    const r = await elegir(t, "Otro_Nombre");
    expect(r.status).toBe(200);
    const cuerpo = await r.json<{ apodo: string; proximoCambio: string }>();
    expect(cuerpo.apodo).toBe("Otro_Nombre");
    expect(cercaDe(cuerpo.proximoCambio, enDias(30))).toBe(true);   // el plazo vuelve a empezar
    const fila = (await filaUsuario(id))!;
    expect(fila).toMatchObject({ apodo: "Otro_Nombre", apodo_normal: "otronombre" });
    expect(cercaDe(fila.apodo_cambiado!, new Date().toISOString())).toBe(true);
    const viejo = (await retenido("pepetrader"))!;
    expect(viejo.dueno).toBe(id);
    expect(cercaDe(viejo.hasta, enDias(30))).toBe(true);
  });

  it("el apodo retenido: otro usuario no puede cogerlo y su dueño sí, cuando le vuelve a tocar cambio (Review Focus 5)", async () => {
    const dueno = await token();
    const id = decodificarSub(dueno);
    await elegir(dueno, "Pepe_Trader");
    await cuando(id, haceDias(31));
    await elegir(dueno, "Otro_Nombre");
    const otro = await token();
    for (const intento of ["Pepe_Trader", "pepetr4der", "PEPE_TRADER"]) {
      const r = await elegir(otro, intento);
      expect(r.status, intento).toBe(409);
      expect(await r.json()).toMatchObject({ codigo: "apodo_cogido" });
    }
    expect(await (await libre(otro, "Pepe_Trader")).json()).toEqual({ libre: false, motivo: "cogido" });
    // el dueño lo quiere de vuelta, pero su plazo no ha pasado: apodo_plazo
    const pronto = await elegir(dueno, "Pepe_Trader");
    expect(pronto.status).toBe(409);
    expect(await pronto.json()).toMatchObject({ codigo: "apodo_plazo" });
    // cuando le toca cambiar, lo recupera, y la retención del recuperado desaparece
    await cuando(id, haceDias(31));
    expect(await (await libre(dueno, "Pepe_Trader")).json()).toEqual({ libre: true });
    const r = await elegir(dueno, "Pepe_Trader");
    expect(r.status).toBe(200);
    expect(await filaUsuario(id)).toMatchObject({ apodo: "Pepe_Trader", apodo_normal: "pepetrader" });
    expect(await retenido("pepetrader")).toBeNull();
    expect((await retenido("otronombre"))!.dueno).toBe(id);   // y ahora el que deja es el otro
  });

  it("una retención caducada ya no bloquea a nadie, y quien lo coge la borra", async () => {
    const dueno = await token();
    const id = decodificarSub(dueno);
    await elegir(dueno, "Pepe_Trader");
    await cuando(id, haceDias(31));
    await elegir(dueno, "Otro_Nombre");
    await env.DB.prepare("UPDATE apodos_retenidos SET hasta = ? WHERE normal = 'pepetrader'").bind(haceDias(1)).run();
    const otro = await token();
    expect(await (await libre(otro, "Pepe_Trader")).json()).toEqual({ libre: true });
    expect((await elegir(otro, "Pepe_Trader")).status).toBe(200);
    expect(await retenido("pepetrader")).toBeNull();
    expect((await filaUsuario(decodificarSub(otro)))!.apodo_normal).toBe("pepetrader");
  });

  it("el mismo apodo con otras mayúsculas: 200 que cambia cómo se ve, sin gastar el plazo ni retener nada", async () => {
    const t = await token();
    const id = decodificarSub(t);
    const primero = await (await elegir(t, "Pepe_Trader")).json<{ proximoCambio: string }>();
    const antes = (await filaUsuario(id))!.apodo_cambiado;
    const r = await elegir(t, "PEPE_trader");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ apodo: "PEPE_trader", proximoCambio: primero.proximoCambio });
    expect(await filaUsuario(id)).toEqual({ apodo: "PEPE_trader", apodo_normal: "pepetrader", apodo_cambiado: antes });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM apodos_retenidos").first()).toEqual({ n: 0 });
    // y el plazo sigue siendo el de la elección: otro apodo distinto, aún no
    expect((await elegir(t, "Otro_Nombre")).status).toBe(409);
  });

  it("el mismo apodo con otras mayúsculas también vale cuando el plazo ya pasó, y no lo reinicia", async () => {
    const t = await token();
    const id = decodificarSub(t);
    await elegir(t, "Pepe_Trader");
    const hace = haceDias(40);
    await cuando(id, hace);
    const r = await elegir(t, "pepetr4der");
    expect(r.status).toBe(200);
    expect(await filaUsuario(id)).toEqual({ apodo: "pepetr4der", apodo_normal: "pepetrader", apodo_cambiado: hace });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM apodos_retenidos").first()).toEqual({ n: 0 });
  });

  it("un apodo retenido por una cuenta borrada no lo recupera nadie hasta que caduca", async () => {
    const t = await token();
    await elegir(t, "Pepe_Trader");
    const otro = await token();
    expect((await pedir("DELETE", "/api/cuenta", { token: t })).status).toBe(204);
    const r = await elegir(otro, "Pepe_Trader");
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: "apodo_cogido" });
    await env.DB.prepare("UPDATE apodos_retenidos SET hasta = ? WHERE normal = 'pepetrader'").bind(haceDias(1)).run();
    expect((await elegir(otro, "Pepe_Trader")).status).toBe(200);
  });
});

describe("¿está libre?", () => {
  it("libre, de formato, no permitido o cogido, y el propio apodo cuenta como libre para su dueño", async () => {
    const t = await token();
    const otro = await token();
    await elegir(otro, "Pepe_Trader");
    expect(await (await libre(t, "Daniel_FX")).json()).toEqual({ libre: true });
    expect(await (await libre(t, "abc")).json()).toEqual({ libre: false, motivo: "formato" });
    expect(await (await libre(t, "____")).json()).toEqual({ libre: false, motivo: "formato" });
    expect(await (await libre(t, "Adm1n")).json()).toEqual({ libre: false, motivo: "no_permitido" });
    expect(await (await libre(t, "pepetr4der")).json()).toEqual({ libre: false, motivo: "cogido" });
    expect(await (await libre(otro, "PEPE_TRADER")).json()).toEqual({ libre: true });
    const sinApodo = await pedir("GET", "/api/yo/apodo/libre", { token: t });
    expect(sinApodo.status).toBe(200);
    expect(await sinApodo.json()).toEqual({ libre: false, motivo: "formato" });
  });

  it("no guarda nada", async () => {
    const t = await token();
    await libre(t, "Daniel_FX");
    expect((await filaUsuario(decodificarSub(t)))!.apodo).toBeNull();
  });

  it("con 31 consultas en un minuto, la 31 recibe 429 limite_ritmo (30 por minuto y usuario)", async () => {
    const t = await token();
    const estados: number[] = [];
    for (let i = 0; i < 31; i++) estados.push((await libre(t, `Prueba_${i}`)).status);
    expect(estados.slice(0, 30).every((e) => e === 200)).toBe(true);
    expect(estados[30]).toBe(429);
    // el límite es de cada usuario: otro sigue pudiendo
    expect((await libre(await token(), "Prueba_0")).status).toBe(200);
  });

  it("el limitador es el de los apodos, con la clave «apodo:<usuario>»", async () => {
    const t = await token();
    const claves: string[] = [];
    const r = await pedir("GET", "/api/yo/apodo/libre?apodo=Daniel_FX", { token: t, entorno: { LIMITE_APODO: limitadorLleno(claves) } });
    expect(r.status).toBe(429);
    expect(await r.json()).toMatchObject({ codigo: "limite_ritmo" });
    expect(claves).toEqual([`apodo:${decodificarSub(t)}`]);
  });

  it("elegir el apodo no gasta el limitador de la comprobación", async () => {
    const t = await token();
    const r = await pedir("PUT", "/api/yo/apodo", { token: t, cuerpo: { apodo: "Daniel_FX" }, entorno: { LIMITE_APODO: limitadorLleno() } });
    expect(r.status).toBe(200);
  });
});

describe("privacidad", () => {
  it("de partida: sin apodo, no oculto y cuenta privada", async () => {
    const r = await pedir("GET", "/api/yo/privacidad", { token: await token() });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ apodo: null, proximoCambio: null, oculto: false, publica: false });
  });

  it("PUT cambia «oculto» y «publica» por separado, y GET lo devuelve", async () => {
    const t = await token();
    const a = await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo: { oculto: true } });
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual({ apodo: null, proximoCambio: null, oculto: true, publica: false });
    const b = await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo: { publica: true } });
    expect(await b.json()).toEqual({ apodo: null, proximoCambio: null, oculto: true, publica: true });
    const c = await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo: { oculto: false, publica: false } });
    expect(await c.json()).toEqual({ apodo: null, proximoCambio: null, oculto: false, publica: false });
    await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo: { publica: true } });
    expect(await (await pedir("GET", "/api/yo/privacidad", { token: t })).json()).toEqual({ apodo: null, proximoCambio: null, oculto: false, publica: true });
    expect(await env.DB.prepare("SELECT oculto, publica FROM usuarios WHERE id = ?").bind(decodificarSub(t)).first()).toEqual({ oculto: 0, publica: 1 });
  });

  it("con apodo, lo devuelve con la fecha en que se podrá cambiar", async () => {
    const t = await token();
    const elegido = await (await elegir(t, "Pepe_Trader")).json<{ proximoCambio: string }>();
    const r = await pedir("GET", "/api/yo/privacidad", { token: t });
    expect(await r.json()).toEqual({ apodo: "Pepe_Trader", proximoCambio: elegido.proximoCambio, oculto: false, publica: false });
    const puesta = await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo: { oculto: true } });
    expect(await puesta.json()).toEqual({ apodo: "Pepe_Trader", proximoCambio: elegido.proximoCambio, oculto: true, publica: false });
  });

  it("solo acepta booleanos y los campos que existen → 400 peticion", async () => {
    const t = await token();
    for (const cuerpo of [{ oculto: 1 }, { publica: "si" }, { oculto: null }, { apodo: "Pepe_Trader" }, { otra: true }]) {
      const r = await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo });
      expect(r.status, JSON.stringify(cuerpo)).toBe(400);
      expect(await r.json()).toMatchObject({ codigo: "peticion" });
    }
  });

  it("el cambio de uno no toca a otro", async () => {
    const [a, b] = [await token(), await token()];
    await pedir("PUT", "/api/yo/privacidad", { token: a, cuerpo: { oculto: true, publica: true } });
    expect(await (await pedir("GET", "/api/yo/privacidad", { token: b })).json()).toMatchObject({ oculto: false, publica: false });
  });
});

describe("borrar la cuenta y el apodo", () => {
  it("su apodo queda retenido 30 días, sin dueño", async () => {
    const t = await token();
    await elegir(t, "Pepe_Trader");
    expect((await pedir("DELETE", "/api/cuenta", { token: t })).status).toBe(204);
    const fila = (await retenido("pepetrader"))!;
    expect(fila.dueno).toBeNull();
    expect(cercaDe(fila.hasta, enDias(30))).toBe(true);
    expect(await filaUsuario(decodificarSub(t))).toBeNull();
  });

  it("quien no tiene apodo no deja nada retenido, y lo de otro no se toca", async () => {
    const [sin, con] = [await token(), await token()];
    await elegir(con, "Pepe_Trader");
    expect((await pedir("DELETE", "/api/cuenta", { token: sin })).status).toBe(204);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM apodos_retenidos").first()).toEqual({ n: 0 });
    expect(await filaUsuario(decodificarSub(con))).toMatchObject({ apodo: "Pepe_Trader" });
  });

  it("borrar la cuenta de quien tenía un apodo retenido de antes deja los dos retenidos, sin dueño", async () => {
    const t = await token();
    const id = decodificarSub(t);
    await elegir(t, "Pepe_Trader");
    await cuando(id, haceDias(31));
    await elegir(t, "Otro_Nombre");
    await pedir("DELETE", "/api/cuenta", { token: t });
    expect((await retenido("otronombre"))!.dueno).toBeNull();
    expect((await retenido("pepetrader"))!.dueno).toBeNull();   // ya no hay quien lo recupere
  });
});
