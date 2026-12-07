import { type DecisionRevelada, HORAS_DUELO, MAX_DUELOS_ABIERTOS, SETUPS_DUELO, cifraAzar } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { type FilaDuelo, type VistaDuelo, caducarDuelos } from "../src/duelos";
import {
  TOPE_CONSULTAS, conApodo, contarConsultas, contarLecturasR2, decodificarSub, despuesSoloCola, fila, nuevaSesion, pedir, ponerSpreadAlto, responder,
  retirarCatalogo, sembrarCompletos, token, vaciarTablasRangos,
} from "./ayudas";

let base = 800_000;
/** Un catálogo público de `n` setups con sus ficheros: compra +1,17 R y venta −1,03 R en todos. */
async function catalogo(n = 30) {
  await retirarCatalogo();
  const filas = Array.from({ length: n }, (_, i) => fila(base + i));
  base += 1000;
  await sembrarCompletos(filas);
  return filas;
}
beforeEach(vaciarTablasRangos);

const crear = (t: string) => pedir("POST", "/api/duelos", { token: t });
const ver = async (t: string, codigo: string) => (await pedir("GET", `/api/duelos/${codigo}`, { token: t })).json<VistaDuelo>();
const aceptar = (t: string, codigo: string) => pedir("POST", `/api/duelos/${codigo}/aceptar`, { token: t });
async function jugar(t: string, v: VistaDuelo, decision: string, cuantos = SETUPS_DUELO) {
  for (const s of v.tuSesion!.setups.slice(0, cuantos)) expect((await responder(t, v.tuSesion!.sesion, s, decision)).status).toBe(201);
}
/** Un duelo de `a` aceptado por `b`, con las vistas de los dos. */
async function duelo(a: { t: string }, b: { t: string }) {
  const va = await (await crear(a.t)).json<VistaDuelo>();
  const vb = await (await aceptar(b.t, va.codigo)).json<VistaDuelo>();
  return { codigo: va.codigo, va, vb };
}
const r2 = (x: number) => Math.round(x * 100) / 100;

it("el balance cuenta todos tus duelos cerrados, también los que ya no salen en la lista (revisión final)", async () => {
  const [a, b] = [await conApodo(), await conApodo()];
  const ahora = Date.now();
  await env.DB.batch(Array.from({ length: 45 }, (_, i) => env.DB.prepare(
    `INSERT INTO duelos (codigo, retador, rival, setups, creado, caduca, estado, r_retador, r_rival, azar, cerrado)
     VALUES (?, ?, ?, '[]', ?, ?, 'cerrado', ?, 1, 0, ?)`,
  ).bind(`balance${String(i).padStart(9, "0")}`, a.id, b.id, new Date(ahora - (i + 1) * 60_000).toISOString(), new Date(ahora).toISOString(),
         i < 40 ? 2 : 0, new Date(ahora).toISOString())));
  const lista = await (await pedir("GET", "/api/duelos", { token: a.t })).json<{ duelos: FilaDuelo[]; balance: Record<string, number> }>();
  expect(lista.duelos).toHaveLength(20);
  expect(lista.balance).toEqual({ ganados: 40, empatados: 0, perdidos: 5 });
});

it("si la última respuesta se guardó pero el duelo no llegó a cerrarse, se cierra al verlo (revisión final)", async () => {
  await catalogo();
  const [a, b] = [await conApodo(), await conApodo()];
  const { codigo, va, vb } = await duelo(a, b);
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta", SETUPS_DUELO - 1);
  // la última de b, guardada sin pasar por el cierre: como si la petición se hubiera cortado justo después
  await env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 2, 'venta', 1.17, -1.03, ?)")
    .bind(b.id, vb.tuSesion!.sesion, vb.tuSesion!.setups[SETUPS_DUELO - 1], new Date().toISOString()).run();
  const v = await ver(a.t, codigo);
  expect(v.estado).toBe("cerrado");
  expect(v.resultado).toMatchObject({ ganador: "tu" });
});

it("un registrado con apodo crea un duelo: 10 setups de nivel 2 que no ha visto, un código de 16 caracteres y 48 horas", async () => {
  const filas = await catalogo(11);
  const a = await conApodo();
  await env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'entraria', 1, -1, ?)")
    .bind(a.id, crypto.randomUUID(), filas[0].id, new Date().toISOString()).run();
  const r = await crear(a.t);
  expect(r.status).toBe(201);
  const v = await r.json<VistaDuelo>();
  expect(v.codigo).toMatch(/^[a-z2-9]{16}$/);
  expect(v.tuSesion!.setups).toHaveLength(SETUPS_DUELO);
  expect(v.tuSesion!.setups).not.toContain(filas[0].id);
  expect(v).toMatchObject({ estado: "abierto", rol: "retador", puedesAceptar: false, rival: null, resultado: null });
  expect(Math.abs(Date.parse(v.caduca) - Date.now() - HORAS_DUELO * 3_600_000)).toBeLessThan(10_000);
  expect(await env.DB.prepare("SELECT tipo, nivel FROM sesiones WHERE id = ?").bind(v.tuSesion!.sesion).first()).toEqual({ tipo: "duelo", nivel: 2 });
});

it("sin apodo o como invitado no se puede retar, y como mucho hay 10 abiertos", async () => {
  await catalogo(SETUPS_DUELO * (MAX_DUELOS_ABIERTOS + 1));
  expect(await (await crear((await conApodo({ apodo: null })).t)).json()).toMatchObject({ codigo: "sin_apodo" });
  expect(await (await crear(await token({ proveedor: "anonymous" }))).json()).toMatchObject({ codigo: "solo_registrados" });
  const a = await conApodo();
  for (let i = 0; i < MAX_DUELOS_ABIERTOS; i++) expect((await crear(a.t)).status).toBe(201);
  const otro = await crear(a.t);
  expect(otro.status).toBe(409);
  expect(await otro.json()).toMatchObject({ codigo: "demasiados_duelos" });
});

it("un invitado acepta por el enlace y juega sin gastar sus 20 de prueba", async () => {
  await catalogo(40);
  const a = await conApodo();
  const invitado = await token({ proveedor: "anonymous" });
  const id = decodificarSub(invitado);
  const sesion = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano, estado) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 20, 'terminada')")
    .bind(sesion, id, new Date().toISOString()).run();
  await env.DB.batch(Array.from({ length: 20 }, (_, i) => env.DB.prepare(
    "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'entraria', 1, -1, ?)",
  ).bind(id, sesion, `zzzz${String(i).padStart(8, "0")}`, new Date().toISOString())));
  const va = await (await crear(a.t)).json<VistaDuelo>();
  expect((await ver(invitado, va.codigo))).toMatchObject({ retador: { apodo: a.apodo }, puedesAceptar: true, rol: null, tuSesion: null });
  const r = await aceptar(invitado, va.codigo);
  expect(r.status).toBe(200);
  await jugar(invitado, await r.json<VistaDuelo>(), "compra");
  expect(await (await pedir("POST", "/api/sesiones", { token: invitado, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: 10, filtros: {} } })).json())
    .toMatchObject({ codigo: "limite_invitado" });
});

it("el retador no puede aceptar su propio duelo, y si dos aceptan a la vez solo uno es el rival", async () => {
  await catalogo();
  const [a, b, c] = [await conApodo(), await conApodo(), await conApodo()];
  const va = await (await crear(a.t)).json<VistaDuelo>();
  expect(await (await aceptar(a.t, va.codigo)).json()).toMatchObject({ codigo: "propio" });
  const [rb, rc] = await Promise.all([aceptar(b.t, va.codigo), aceptar(c.t, va.codigo)]);
  expect([rb.status, rc.status].sort()).toEqual([200, 409]);
  const perdedor = rb.status === 409 ? rb : rc;
  expect(await perdedor.json()).toMatchObject({ codigo: "duelo_ocupado" });
  const rival = (await env.DB.prepare("SELECT rival FROM duelos WHERE codigo = ?").bind(va.codigo).first<{ rival: string }>())!.rival;
  expect([b.id, c.id]).toContain(rival);
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE tipo = 'duelo' AND usuario IN (?, ?)").bind(b.id, c.id).first<{ n: number }>())!.n).toBe(1);
});

it("nada del resultado hasta que acaban los dos: ni las R, ni el resultado de un setup, ni Progreso", async () => {
  await catalogo();
  const [a, b] = [await conApodo(), await conApodo()];
  const { codigo, va } = await duelo(a, b);
  const sesion = va.tuSesion!.sesion;
  const r = await responder(a.t, sesion, va.tuSesion!.setups[0], "compra");
  expect(await r.json()).toEqual({ ok: true });
  await jugar(a.t, { ...va, tuSesion: { ...va.tuSesion!, setups: va.tuSesion!.setups.slice(1) } }, "compra");
  const vista = await ver(a.t, codigo);
  expect(vista).toMatchObject({ estado: "abierto", resultado: null, otroTerminado: false, tuSesion: { respondidos: va.tuSesion!.setups } });
  expect((await ver(b.t, codigo)).otroTerminado).toBe(true);
  expect((await pedir("GET", `/api/sesiones/${sesion}/setups/${va.tuSesion!.setups[0]}/resultado`, { token: a.t })).status).toBe(404);
  const progreso = await (await pedir("GET", "/api/progreso/decisiones?desde=0", { token: a.t })).json<{ decisiones: DecisionRevelada[] }>();
  expect(progreso.decisiones).toEqual([]);
});

it("cuando acaba el segundo, gana quien suma más R; puede haber empate, y el azar sale con su cifra", async () => {
  await catalogo(40);
  const [a, b] = [await conApodo(), await conApodo()];
  const { codigo, va, vb } = await duelo(a, b);
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta");
  const azar = cifraAzar(Array.from({ length: SETUPS_DUELO }, () => ({ rCompra: 1.17, rVenta: -1.03 })));
  const deA = await ver(a.t, codigo);
  expect(deA.estado).toBe("cerrado");
  expect(deA.resultado).toMatchObject({ tu: r2(SETUPS_DUELO * 1.17), otro: r2(SETUPS_DUELO * -1.03), azar, ganador: "tu", anulados: [] });
  expect(deA.resultado!.setups[0]).toEqual({ setup: va.tuSesion!.setups[0], tu: "compra", otro: "venta", rCompra: 1.17, rVenta: -1.03 });
  expect((await ver(b.t, codigo)).resultado).toMatchObject({ ganador: "otro" });
  const otro = await duelo(a, b);
  await jugar(a.t, otro.va, "no_operar");
  await jugar(b.t, otro.vb, "no_operar");
  expect((await ver(a.t, otro.codigo)).resultado).toMatchObject({ tu: 0, otro: 0, ganador: "empate" });
});

it("un setup que el rival ya había visto no cuenta para ninguno de los dos", async () => {
  await catalogo();
  const [a, b] = [await conApodo(), await conApodo()];
  const va = await (await crear(a.t)).json<VistaDuelo>();
  const visto = va.tuSesion!.setups[0];
  await env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'entraria', 1, -1, ?)")
    .bind(b.id, crypto.randomUUID(), visto, new Date().toISOString()).run();
  const vb = await (await aceptar(b.t, va.codigo)).json<VistaDuelo>();
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta");
  const r = (await ver(a.t, va.codigo)).resultado!;
  expect(r.anulados).toEqual([visto]);
  expect([r.tu, r.otro]).toEqual([r2(9 * 1.17), r2(9 * -1.03)]);
  expect(r.azar).toBe(cifraAzar(Array.from({ length: 9 }, () => ({ rCompra: 1.17, rVenta: -1.03 }))));
});

it("al caducar: con los dos, cierra con lo contestado; con uno, «sin rival»; sin nadie, desaparece", async () => {
  await catalogo(40);
  const [a, b] = [await conApodo(), await conApodo()];
  const dos = await duelo(a, b);
  await jugar(a.t, dos.va, "compra", 3);
  await jugar(b.t, dos.vb, "compra", 1);
  const uno = await (await crear(a.t)).json<VistaDuelo>();
  await jugar(a.t, uno, "venta", 2);
  const nadie = await (await crear(a.t)).json<VistaDuelo>();
  expect(await caducarDuelos(env, Date.now() + (HORAS_DUELO + 1) * 3_600_000)).toBe(3);
  expect((await ver(a.t, dos.codigo)).resultado).toMatchObject({ tu: r2(3 * 1.17), otro: 1.17, ganador: "tu" });
  const sinRival = await ver(a.t, uno.codigo);
  expect(sinRival).toMatchObject({ estado: "sin_rival", resultado: { tu: r2(2 * -1.03), otro: null, ganador: null } });
  expect((await pedir("GET", `/api/duelos/${nadie.codigo}`, { token: a.t })).status).toBe(404);
  const lista = await (await pedir("GET", "/api/duelos", { token: a.t })).json<{ duelos: FilaDuelo[] }>();
  expect(lista.duelos.map((d) => d.codigo)).not.toContain(nadie.codigo);
});

// Revisión final: la tarea caduca duelos en la misma pasada que cierra el torneo, con 10 ms de CPU en el plan gratuito; las
// R de un «después» se leen de su cola, sin las velas.
it("al cerrar, las R de lo que nadie contestó salen de la cola del «después» (aquí con unas velas que el JSON entero no admite)", async () => {
  await catalogo(40);
  const [a, b] = [await conApodo(), await conApodo()];
  const { codigo, va, vb } = await duelo(a, b);
  await jugar(a.t, va, "compra", 3);
  await jugar(b.t, vb, "venta", 3);
  const nadie = va.tuSesion!.setups[5];
  await env.SETUPS.put(`despues/${nadie}.json.gz`, await despuesSoloCola(nadie, { r: 2.5, toca: "objetivo", minutos: 30 }, { r: -1.25, toca: "stop", minutos: 5 }));
  expect(await caducarDuelos(env, Date.now() + (HORAS_DUELO + 1) * 3_600_000)).toBe(1);
  const r = (await ver(a.t, codigo)).resultado!;
  expect(r.setups.find((s) => s.setup === nadie)).toMatchObject({ rCompra: 2.5, rVenta: -1.25 });
  expect(r.azar).toBe(cifraAzar(va.tuSesion!.setups.map((s) => (s === nadie ? { rCompra: 2.5, rVenta: -1.25 } : { rCompra: 1.17, rVenta: -1.03 }))));
});

it("mientras está abierto, sus setups no les salen en Entrenar ni al retador ni al rival", async () => {
  await catalogo(SETUPS_DUELO + 6);
  const [a, b] = [await conApodo(), await conApodo()];
  const { va } = await duelo(a, b);
  for (const t of [a.t, b.t]) {
    const s = await nuevaSesion(t, { tamano: 10 });
    expect(s.setups.filter((x) => va.tuSesion!.setups.includes(x))).toEqual([]);
  }
});

it("la revancha crea otro duelo para el mismo rival, que solo él puede aceptar", async () => {
  await catalogo(40);
  const [a, b, c] = [await conApodo(), await conApodo(), await conApodo()];
  const { codigo, va, vb } = await duelo(a, b);
  expect((await pedir("POST", `/api/duelos/${codigo}/revancha`, { token: a.t })).status).toBe(409);   // aún abierto
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta");
  const r = await pedir("POST", `/api/duelos/${codigo}/revancha`, { token: b.t });
  expect(r.status).toBe(201);
  const nueva = await r.json<VistaDuelo>();
  expect(await (await aceptar(c.t, nueva.codigo)).json()).toMatchObject({ codigo: "no_es_para_ti" });
  const deA = await (await pedir("GET", "/api/duelos", { token: a.t })).json<{ duelos: FilaDuelo[] }>();
  expect(deA.duelos.find((d) => d.codigo === nueva.codigo)).toMatchObject({ rol: "rival", estado: "abierto", otro: { apodo: b.apodo } });
  expect((await aceptar(a.t, nueva.codigo)).status).toBe(200);
});

it("los duelos no puntúan: al cerrar, sus respuestas quedan como «no puntúa»", async () => {
  await catalogo();
  const [a, b] = [await conApodo(), await conApodo()];
  const { va, vb } = await duelo(a, b);
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta");
  await pedir("GET", "/api/yo/rango", { token: a.t });
  expect(await env.DB.prepare("SELECT COUNT(*) AS n, SUM(puntua) AS puntuan FROM respuestas WHERE sesion = ?").bind(va.tuSesion!.sesion).first())
    .toEqual({ n: SETUPS_DUELO, puntuan: 0 });
  expect(await env.DB.prepare("SELECT 1 FROM puntuaciones WHERE usuario = ?").bind(a.id).first()).toBeNull();
});

it("tu lista de duelos trae los abiertos y los cerrados, con tu balance", async () => {
  await catalogo(40);
  const [a, b] = [await conApodo(), await conApodo()];
  const gana = await duelo(a, b);
  await jugar(a.t, gana.va, "compra");
  await jugar(b.t, gana.vb, "venta");
  const abierto = await (await crear(a.t)).json<VistaDuelo>();
  const lista = await (await pedir("GET", "/api/duelos", { token: a.t })).json<{ duelos: FilaDuelo[]; balance: Record<string, number> }>();
  expect(lista.balance).toEqual({ ganados: 1, empatados: 0, perdidos: 0 });
  expect(lista.duelos.map((d) => [d.codigo, d.estado, d.ganador])).toEqual([[abierto.codigo, "abierto", null], [gana.codigo, "cerrado", "tu"]]);
  expect((await (await pedir("GET", "/api/duelos", { token: b.t })).json<{ balance: Record<string, number> }>()).balance)
    .toEqual({ ganados: 0, empatados: 0, perdidos: 1 });
});

it("borrar la cuenta deja «Cuenta borrada» en sus duelos, y fusionar un invitado pasa sus duelos a la cuenta", async () => {
  await catalogo(40);
  const [a, b, c] = [await conApodo(), await conApodo(), await conApodo()];
  const { codigo, va, vb } = await duelo(a, b);
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta");
  expect((await pedir("DELETE", "/api/cuenta", { token: a.t })).status).toBe(204);
  expect(await ver(b.t, codigo)).toMatchObject({ retador: null, rol: "rival", resultado: { ganador: "otro" } });
  const invitado = await token({ proveedor: "anonymous" });
  const otro = await (await crear(c.t)).json<VistaDuelo>();
  await aceptar(invitado, otro.codigo);
  const cuenta = await conApodo();
  expect((await pedir("POST", "/api/cuenta/fusionar", { token: cuenta.t, cuerpo: { paseInvitado: invitado } })).status).toBe(200);
  expect(await ver(cuenta.t, otro.codigo)).toMatchObject({ rol: "rival", tuSesion: { sesion: expect.any(String) } });
});

it("no lleva setups con el spread por encima de medio stop (informe del 2026-12-07, punto 1b): salen los 10 buenos aunque haya altos", async () => {
  const filas = await catalogo(20);
  await ponerSpreadAlto(filas.filter((_, i) => i % 2 === 0));
  const lecturas = contarLecturasR2();
  const r = await pedir("POST", "/api/duelos", { token: (await conApodo()).t, entorno: { SETUPS: lecturas.bucket } });
  expect(r.status).toBe(201);
  const v = await r.json<VistaDuelo>();
  expect([...v.tuSesion!.setups].sort()).toEqual(filas.filter((_, i) => i % 2 === 1).map((f) => f.id).sort());
  expect(lecturas.claves.length).toBeLessThanOrEqual(2 * SETUPS_DUELO);
});

it("si lee 2 × 10 sin juntar los 10 buenos, para y da el 422 sin_setups de siempre", async () => {
  const filas = await catalogo(30);
  await ponerSpreadAlto(filas);
  const lecturas = contarLecturasR2();
  const r = await pedir("POST", "/api/duelos", { token: (await conApodo()).t, entorno: { SETUPS: lecturas.bucket } });
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({ codigo: "sin_setups" });
  expect(lecturas.claves).toHaveLength(2 * SETUPS_DUELO);
});

it("crear, aceptar y contestar el último setup se quedan por debajo del tope de consultas", async () => {
  await catalogo();
  const [a, b] = [await conApodo(), await conApodo()];
  const c1 = contarConsultas();
  const va = await (await pedir("POST", "/api/duelos", { token: a.t, entorno: { DB: c1.db } })).json<VistaDuelo>();
  expect(c1.consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  const c2 = contarConsultas();
  const vb = await (await pedir("POST", `/api/duelos/${va.codigo}/aceptar`, { token: b.t, entorno: { DB: c2.db } })).json<VistaDuelo>();
  expect(c2.consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  await jugar(a.t, va, "compra");
  await jugar(b.t, vb, "venta", SETUPS_DUELO - 1);
  const c3 = contarConsultas();
  const ultimo = vb.tuSesion!.setups[SETUPS_DUELO - 1];
  const r = await pedir("POST", "/api/respuestas", { token: b.t, cuerpo: { sesion: vb.tuSesion!.sesion, setup: ultimo, decision: "venta" }, entorno: { DB: c3.db } });
  expect(r.status).toBe(201);
  expect(c3.consultas()).toBeLessThanOrEqual(TOPE_CONSULTAS);
  expect((await ver(a.t, va.codigo)).estado).toBe("cerrado");
});
