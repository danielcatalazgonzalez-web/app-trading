import { periodoAnterior, periodoDe } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  decodificarSub, fila, filaCompeticion, idPrueba, medirFilas, nuevaSesion, nuevoExamen, pedir, responder, retirarCatalogo, sembrarCompletos, sembrarFilas,
  token, vaciarTablasRangos,
} from "./ayudas";

describe("preferencias en la cuenta", () => {
  it("hasta 8 KB, objeto JSON, solo registrados", async () => {
    const t = await token();
    expect(await (await pedir("GET", "/api/yo/preferencias", { token: t })).json()).toEqual({ preferencias: null });
    expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: '{"modo":"claro"}' } })).status).toBe(204);
    expect(await (await pedir("GET", "/api/yo/preferencias", { token: t })).json()).toEqual({ preferencias: '{"modo":"claro"}' });
    expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: `{"x":"${"a".repeat(8190)}"}` } })).status).toBe(400);
    expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: "[1]" } })).status).toBe(400);
    expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias: "{roto" } })).status).toBe(400);
    const inv = await token({ proveedor: "anonymous" });
    expect((await pedir("GET", "/api/yo/preferencias", { token: inv })).status).toBe(403);
  });

  // la app ya no las vuelve a mandar si no cambian (2026-12-07), pero otra pestaña, una versión vieja de la app o un
  // móvil sin almacenamiento local sí podrían: guardarlas iguales no gasta escrituras de D1
  it("guardar otra vez las mismas no escribe nada en la base", async () => {
    const t = await token();
    const preferencias = '{"modo":"oscuro"}';
    expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias } })).status).toBe(204);
    const m = medirFilas();
    expect((await pedir("PUT", "/api/yo/preferencias", { token: t, cuerpo: { preferencias }, entorno: { DB: m.db } })).status).toBe(204);
    expect(m.escritas()).toBe(0);
    expect(await (await pedir("GET", "/api/yo/preferencias", { token: t })).json()).toEqual({ preferencias });
  });
});

describe("fusión de un invitado en una cuenta", () => {
  it("la primera respuesta gana, las sesiones se mueven y el invitado desaparece (Review Focus 3)", async () => {
    await sembrarCompletos(Array.from({ length: 20 }, (_, i) => fila(i + 1)));
    const cuenta = await token();
    const inv = await token({ proveedor: "anonymous" });
    const idInv = decodificarSub(inv);
    const sc = await nuevaSesion(cuenta, { tamano: 2 });
    await responder(cuenta, sc.id, sc.setups[0], "entraria");
    const x = sc.setups[0];
    const y = [1, 2, 3, 4, 5].map((i) => idPrueba(i)).find((id) => id !== x && id !== sc.setups[1])!;
    const g = crypto.randomUUID();
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 2)").bind(g, idInv, ahora),
      env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'no_entraria', 1.17, -1.03, ?)").bind(idInv, g, x, ahora),
      env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'entraria', 1.17, -1.03, ?)").bind(idInv, g, y, ahora),
    ]);
    const r = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ movidas: 1 });
    expect((await pedir("GET", "/api/yo", { token: inv })).status).toBe(403);   // sin_alta: ya no existe
    expect(await (await pedir("GET", "/api/yo", { token: cuenta })).json()).toMatchObject({ respondidos: 2 });
    const idCuenta = decodificarSub(cuenta);
    expect(await env.DB.prepare("SELECT usuario FROM sesiones WHERE id = ?").bind(g).first()).toEqual({ usuario: idCuenta });
    expect(await env.DB.prepare("SELECT decision FROM respuestas WHERE usuario = ? AND setup = ?").bind(idCuenta, x).first())
      .toEqual({ decision: "entraria" });
    expect(await env.DB.prepare("SELECT progreso_version FROM usuarios WHERE id = ?").bind(idCuenta).first()).toEqual({ progreso_version: 1 });
  });

  it("la fusión pasa los retos diarios del invitado salvo las fechas que ya tenía la cuenta, y sus suscripciones", async () => {
    const cuenta = await token();
    const inv = await token({ proveedor: "anonymous" });
    const idCuenta = decodificarSub(cuenta);
    const idInv = decodificarSub(inv);
    const ahora = new Date().toISOString();
    const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const sesion = (id: string, usuario: string) =>
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(id, usuario, ahora);
    const jugado = (usuario: string, fecha: string, id: string) =>
      env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, ?, ?, ?)").bind(usuario, fecha, id, ahora);
    await env.DB.batch([
      sesion(a, idInv), sesion(b, idInv), sesion(c, idCuenta),
      jugado(idInv, "2026-10-11", a), jugado(idInv, "2026-10-12", b), jugado(idCuenta, "2026-10-12", c),
      env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso, creada)
        VALUES ('https://fcm.googleapis.com/fcm/send/inv', ?, 'p', 'a', 'Europe/Madrid', '09:00', 1, 0, ?)`).bind(idInv, ahora),
    ]);
    const r = await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } });
    expect(r.status).toBe(200);
    const filas = await env.DB.prepare("SELECT fecha, sesion FROM diarios_jugados WHERE usuario = ? ORDER BY fecha").bind(idCuenta).all();
    expect(filas.results).toEqual([{ fecha: "2026-10-11", sesion: a }, { fecha: "2026-10-12", sesion: c }]);   // en la del 12 gana la cuenta
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM diarios_jugados WHERE usuario = ?").bind(idInv).first()).toEqual({ n: 0 });
    expect(await env.DB.prepare("SELECT usuario FROM suscripciones_push").first()).toEqual({ usuario: idCuenta });
  });

  it("la fusión no cuenta dos veces en «lo que hicieron todos» a quien jugó el mismo reto como invitado y con su cuenta (revisión final)", async () => {
    const cuenta = await token();
    const inv = await token({ proveedor: "anonymous" });
    const [idCuenta, idInv] = [decodificarSub(cuenta), decodificarSub(inv)];
    const ahora = new Date().toISOString();
    const [s, t] = [fila(990_101, { reserva: 2 }), fila(990_102, { reserva: 2 })];
    await sembrarFilas([s, t]);
    const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const sesion = (id: string, usuario: string) =>
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(id, usuario, ahora);
    const respuesta = (usuario: string, sesionId: string, setup: string, decision: string) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, ?, 1, -1, ?)",
    ).bind(usuario, sesionId, setup, decision, ahora);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO retos_diarios (fecha, numero, intento, creado) VALUES ('2026-10-11', 1, 'x', ?1), ('2026-10-12', 2, 'x', ?1)").bind(ahora),
      // el 12, el mismo setup como invitado y con la cuenta (los dos entraron); el 11, otro solo como invitado (no entró)
      env.DB.prepare("INSERT INTO retos_diarios_setups (fecha, orden, setup, jugadores, entraron) VALUES ('2026-10-11', 0, ?, 1, 0), ('2026-10-12', 0, ?, 2, 2)")
        .bind(t.id, s.id),
      sesion(a, idInv), sesion(b, idInv), sesion(c, idCuenta),
      respuesta(idInv, a, t.id, "no_entraria"), respuesta(idInv, b, s.id, "entraria"), respuesta(idCuenta, c, s.id, "entraria"),
    ]);
    expect((await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } })).status).toBe(200);
    const { results } = await env.DB.prepare("SELECT setup, jugadores, entraron FROM retos_diarios_setups WHERE setup IN (?, ?) ORDER BY fecha")
      .bind(t.id, s.id).all();
    expect(results).toEqual([{ setup: t.id, jugadores: 1, entraron: 0 }, { setup: s.id, jugadores: 1, entraron: 1 }]);
  });

  it.each([
    ["un pase de registrado", () => token()],
    ["un pase alterado", async () => `${await token({ proveedor: "anonymous" })}x`],
    ["un invitado sin alta", () => token({ proveedor: "anonymous", alta: false })],
  ])("fusión rechazada con %s → 400 pase_invitado", async (_nombre, crear) => {
    const r = await pedir("POST", "/api/cuenta/fusionar", { token: await token(), cuerpo: { paseInvitado: await crear() } });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ codigo: "pase_invitado" });
  });

  it("el pase viejo de invitado de una cuenta que ya se registró no la fusiona en otra → 400 pase_invitado; la cuenta y lo suyo siguen", async () => {
    const viejo = await token({ proveedor: "anonymous" });   // A se da de alta como invitado y guarda su pase
    const idA = decodificarSub(viejo);
    const nuevo = await token({ sub: idA, proveedor: "anonymous", identidades: { "google.com": ["123"] }, alta: false });
    expect((await pedir("GET", "/api/yo", { token: nuevo })).status).toBe(200);   // se registra: su fila, a 0
    const sesion = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 2)")
      .bind(sesion, idA, new Date().toISOString()).run();
    const r = await pedir("POST", "/api/cuenta/fusionar", { token: await token(), cuerpo: { paseInvitado: viejo } });   // otra cuenta, B
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ codigo: "pase_invitado" });
    expect(await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(idA).first()).toEqual({ anonimo: 0 });
    expect(await env.DB.prepare("SELECT usuario FROM sesiones WHERE id = ?").bind(sesion).first()).toEqual({ usuario: idA });
  });

  it("la fusión conserva la edad que confirmó el invitado; la de la cuenta, si ya la tenía, no cambia", async () => {
    const edad = (t: string) => env.DB.prepare("SELECT mayor_edad FROM usuarios WHERE id = ?").bind(decodificarSub(t)).first<{ mayor_edad: string | null }>();
    const cuenta = await token();
    const inv = await token({ proveedor: "anonymous" });
    expect((await pedir("PUT", "/api/yo", { token: inv, cuerpo: { mayorEdad: true } })).status).toBe(204);
    const delInvitado = (await edad(inv))!.mayor_edad;
    expect((await pedir("POST", "/api/cuenta/fusionar", { token: cuenta, cuerpo: { paseInvitado: inv } })).status).toBe(200);
    expect((await edad(cuenta))!.mayor_edad).toBe(delInvitado);
    expect(await (await pedir("GET", "/api/yo", { token: cuenta })).json()).toMatchObject({ mayorEdad: true });

    const otra = await token();
    await env.DB.prepare("UPDATE usuarios SET mayor_edad = '2026-01-01T00:00:00.000Z' WHERE id = ?").bind(decodificarSub(otra)).run();
    const inv2 = await token({ proveedor: "anonymous" });
    expect((await pedir("PUT", "/api/yo", { token: inv2, cuerpo: { mayorEdad: true } })).status).toBe(204);
    expect((await pedir("POST", "/api/cuenta/fusionar", { token: otra, cuerpo: { paseInvitado: inv2 } })).status).toBe(200);
    expect((await edad(otra))!.mayor_edad).toBe("2026-01-01T00:00:00.000Z");
  });

  it("un invitado no puede fusionar hacia sí mismo → 403 solo_registrados", async () => {
    const inv = await token({ proveedor: "anonymous" });
    const r = await pedir("POST", "/api/cuenta/fusionar", { token: inv, cuerpo: { paseInvitado: inv } });
    expect(r.status).toBe(403);
  });
});

describe("borrar la cuenta", () => {
  it("se va todo lo del usuario y nada de otro", async () => {
    await sembrarCompletos(Array.from({ length: 20 }, (_, i) => fila(i + 100)));
    const a = await token();
    const b = await token({ proveedor: "anonymous" });
    for (const t of [a, b]) {
      const s = await nuevaSesion(t, { tamano: 2 });
      await responder(t, s.id, s.setups[0], "dudo");
    }
    const r = await pedir("DELETE", "/api/cuenta", { token: a });
    expect(r.status).toBe(204);
    expect((await pedir("GET", "/api/yo", { token: a })).status).toBe(403);
    const idA = decodificarSub(a);
    for (const [tabla, col] of [["respuestas", "usuario"], ["sesiones", "usuario"], ["usuarios", "id"]]) {
      expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${col} = ?`).bind(idA).first()).toEqual({ n: 0 });
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesion_setups ss LEFT JOIN sesiones s ON s.id = ss.sesion WHERE s.id IS NULL").first())
      .toEqual({ n: 0 });
    expect(await (await pedir("GET", "/api/yo", { token: b })).json()).toMatchObject({ respondidos: 1 });
  });

  it("solo con la identificación de hace menos de 4,5 minutos según el servidor (revisión final del 3b) → si no, 403 y no se borra nada", async () => {
    await sembrarCompletos(Array.from({ length: 20 }, (_, i) => fila(i + 300)));
    const ahora = Math.floor(Date.now() / 1000);
    for (const autenticadoEn of [ahora - 5 * 60, null]) {
      const t = await token({ autenticadoEn });
      const s = await nuevaSesion(t, { tamano: 2 });
      await responder(t, s.id, s.setups[0], "dudo");
      const r = await pedir("DELETE", "/api/cuenta", { token: t });
      expect(r.status).toBe(403);
      expect(await r.json()).toMatchObject({ codigo: "identificacion_caducada" });
      expect(await (await pedir("GET", "/api/yo", { token: t })).json()).toMatchObject({ respondidos: 1 });
    }
    const reciente = await token({ autenticadoEn: ahora - 4 * 60 });
    expect((await pedir("DELETE", "/api/cuenta", { token: reciente })).status).toBe(204);
  });

  it("un invitado no puede borrar su cuenta (empezaría otra con 20 setups de prueba) → 403 solo_registrados; sus datos siguen", async () => {
    await sembrarCompletos(Array.from({ length: 20 }, (_, i) => fila(i + 200)));
    const inv = await token({ proveedor: "anonymous" });
    const s = await nuevaSesion(inv, { tamano: 2 });
    await responder(inv, s.id, s.setups[0], "dudo");
    const r = await pedir("DELETE", "/api/cuenta", { token: inv });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "solo_registrados" });
    expect(await (await pedir("GET", "/api/yo", { token: inv })).json()).toMatchObject({ respondidos: 1 });
  });

  it("borrar la cuenta tras un pase viejo de invitado: con el pase registrado se borra todo, y el pase viejo después da 403 sin_alta sin volver a crearla", async () => {
    const viejo = await token({ proveedor: "anonymous" });   // alta como invitado
    const sub = decodificarSub(viejo);
    const nuevo = await token({ sub, proveedor: "anonymous", identidades: { "google.com": ["123"] }, alta: false });
    expect((await pedir("GET", "/api/yo", { token: nuevo })).status).toBe(200);
    expect((await pedir("GET", "/api/yo", { token: viejo })).status).toBe(200);
    expect((await pedir("DELETE", "/api/cuenta", { token: nuevo })).status).toBe(204);   // identificado ahora (auth_time)
    const r = await pedir("GET", "/api/yo", { token: viejo });
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "sin_alta" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first()).toEqual({ n: 0 });
  });

  it("borrar la cuenta borra sus retos diarios y sus suscripciones de avisos", async () => {
    const t = await token();
    const sub = decodificarSub(t);
    const id = crypto.randomUUID();
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(id, sub, ahora),
      env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, '2026-10-12', ?, ?)").bind(sub, id, ahora),
      env.DB.prepare(`INSERT INTO suscripciones_push (endpoint, usuario, p256dh, auth, zona, hora_aviso, recordatorio, proximo_aviso, creada)
        VALUES ('https://fcm.googleapis.com/fcm/send/a', ?, 'p', 'a', 'Europe/Madrid', '09:00', 1, 0, ?)`).bind(sub, ahora),
    ]);
    expect((await pedir("DELETE", "/api/cuenta", { token: t })).status).toBe(204);
    for (const tabla of ["diarios_jugados", "suscripciones_push", "sesiones", "usuarios"]) {
      const col = tabla === "usuarios" ? "id" : "usuario";
      expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${col} = ?`).bind(sub).first(), tabla).toEqual({ n: 0 });
    }
  });

  it("borrar la cuenta con un reto de fondeo lo borra todo (Review Focus 3)", async () => {
    await sembrarCompletos([fila(150)]);
    const t = await token();
    const sub = decodificarSub(t);
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 1)")
        .bind(id, sub, new Date().toISOString()),
      env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(id, idPrueba(150)),
      env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
        VALUES (?, ?, 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?)`)
        .bind(id, sub, new Date().toISOString()),
    ]);
    expect((await pedir("DELETE", "/api/cuenta", { token: t })).status).toBe(204);
    for (const [tabla, col] of [["retos_fondeo", "usuario"], ["sesiones", "usuario"]]) {
      expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${col} = ?`).bind(sub).first()).toEqual({ n: 0 });
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sesion_setups WHERE sesion = ?").bind(id).first()).toEqual({ n: 0 });
  });

  it("borra la puntuación y los totales del periodo en curso; los de periodos cerrados quedan sin dueño (spec del hito 8, §7.3)", async () => {
    await vaciarTablasRangos();
    await retirarCatalogo();   // así el examen solo ve estos
    await sembrarCompletos(Array.from({ length: 30 }, (_, i) => filaCompeticion(300 + i, { activo: "bor01", dificultad: "dificil" })));
    const t = await token();
    const sub = decodificarSub(t);
    const subOtro = decodificarSub(await token());
    // su puntuación, su día y su mes, de verdad: con un examen, lo único que puntúa (spec del 2026-10-29, §4.2)
    const s = await nuevoExamen(t);
    expect((await responder(t, s.id, s.setups[0], "compra")).status).toBe(201);
    expect((await pedir("POST", `/api/sesiones/${s.id}/terminar`, { token: t })).status).toBe(200);
    const ahora = Date.now();
    const cuando = new Date(ahora).toISOString();
    const [mes, semana, temporada] = (["mes", "semana", "temporada"] as const).map((tipo) => periodoDe(tipo, ahora).clave);
    const mesAnterior = periodoAnterior("mes", mes);
    const semanaAnterior = periodoAnterior("semana", semana);
    const temporadaAnterior = periodoAnterior("temporada", temporada);
    const mesDe = (usuario: string, m: string) =>
      env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, decisiones, alcanzado) VALUES (?, ?, 3, ?)").bind(usuario, m, cuando);
    const semanaDe = (usuario: string, w: string) =>
      env.DB.prepare("INSERT INTO diario_semanas (usuario, semana, r_total, retos, alcanzado) VALUES (?, ?, 1.5, 1, ?)").bind(usuario, w, cuando);
    const torneoDe = (usuario: string, temp: string, sesion: string) => env.DB.prepare(
      "INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, alcanzado) VALUES (?, ?, ?, 'Europe/Madrid', 10000000, ?)",
    ).bind(temp, usuario, sesion, cuando);
    await env.DB.batch([
      mesDe(sub, mesAnterior), mesDe(subOtro, mes),
      semanaDe(sub, semana), semanaDe(sub, semanaAnterior), semanaDe(subOtro, semana),
      torneoDe(sub, temporada, crypto.randomUUID()), torneoDe(sub, temporadaAnterior, crypto.randomUUID()), torneoDe(subOtro, temporada, crypto.randomUUID()),
      env.DB.prepare("INSERT INTO dias_torneo (temporada, usuario, fecha) VALUES (?, ?, ?)").bind(temporada, sub, cuando.slice(0, 10)),
      env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1500, 350, 0.06, 0, ?, ?)")
        .bind(subOtro, cuando, cuando),
    ]);
    const cuenta = async (tabla: string, donde: string, ...valores: unknown[]) =>
      (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`).bind(...valores).first<{ n: number }>())!.n;
    expect(await cuenta("aciertos_mes", "usuario = ? AND mes = ?", sub, mes)).toBe(1);   // el de la respuesta
    expect(await cuenta("puntuaciones_dias", "usuario = ?", sub)).toBe(1);

    expect((await pedir("DELETE", "/api/cuenta", { token: t })).status).toBe(204);
    for (const tabla of ["puntuaciones", "puntuaciones_dias", "dias_torneo", "aciertos_mes", "diario_semanas", "torneos_fondeo"]) {
      expect(await cuenta(tabla, "usuario = ?", sub), tabla).toBe(0);
    }
    expect(await cuenta("puntuaciones_setups", "setup = ?", s.setups[0])).toBe(1);   // la del setup no es suya
    // los periodos cerrados se quedan sin dueño («Cuenta borrada»); los del periodo en curso se van
    expect((await env.DB.prepare("SELECT mes, decisiones FROM aciertos_mes WHERE usuario IS NULL").all()).results)
      .toEqual([{ mes: mesAnterior, decisiones: 3 }]);
    expect((await env.DB.prepare("SELECT semana, r_total FROM diario_semanas WHERE usuario IS NULL").all()).results)
      .toEqual([{ semana: semanaAnterior, r_total: 1.5 }]);
    expect((await env.DB.prepare("SELECT temporada, sesion, saldo FROM torneos_fondeo WHERE usuario IS NULL").all()).results)
      .toEqual([{ temporada: temporadaAnterior, sesion: null, saldo: 10_000_000 }]);
    // lo del otro usuario no se toca
    for (const tabla of ["puntuaciones", "aciertos_mes", "diario_semanas", "torneos_fondeo"]) {
      expect(await cuenta(tabla, "usuario = ?", subOtro), tabla).toBe(1);
    }
  });
});
