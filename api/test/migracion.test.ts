import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { SQL_INSERTAR_SETUP, valoresFila } from "../src/catalogo";
import { decodificarSub, fila, idPrueba, token, vaciarTablasRangos } from "./ayudas";

it("sesiones admite examen y las columnas nuevas; usuarios tiene preferencias y versión de progreso", async () => {
  const t = await token({ proveedor: "google.com" });
  const sub = decodificarSub(t);
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'examen', 1, '{}', ?, 30)")
    .bind(crypto.randomUUID(), sub, new Date().toISOString()).run();
  const fila = await env.DB.prepare(
    "SELECT estado, completa, progreso_version, mayor_edad, preferencias FROM sesiones JOIN usuarios ON usuarios.id = sesiones.usuario WHERE usuario = ?",
  ).bind(sub).first();
  expect(fila).toEqual({ estado: "en_curso", completa: 0, progreso_version: 0, mayor_edad: null, preferencias: null });
  await expect(env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'otro', 1, '{}', ?)")
    .bind(crypto.randomUUID(), sub, new Date().toISOString()).run()).rejects.toThrow();
});

it("los índices nuevos existen", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  const nombres = results.map((r) => r.name);
  for (const i of ["sesiones_usuario_fecha", "sesiones_usuario_tipo_estado", "sesiones_posicion", "respuestas_usuario_setup", "setups_activo_azar"]) {
    expect(nombres).toContain(i);
  }
});

it("hito 7: setups con momento y cierre, sesiones de fondeo, retos_fondeo y riesgo en respuestas", async () => {
  const t = await token();
  const sub = decodificarSub(t);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 20)")
    .bind(id, sub, new Date().toISOString()).run();
  await env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
    VALUES (?, ?, 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?)`)
    .bind(id, sub, new Date().toISOString()).run();
  const columnas = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
  expect(await columnas("setups")).toEqual(expect.arrayContaining(["momento", "cierre"]));
  expect(await columnas("respuestas")).toContain("riesgo");
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  expect(results.map((r) => r.name)).toContain("setups_fondeo");
});

it("hito 6: la 0005 conserva sesiones, respuestas y retos de fondeo, y admite el tipo diario", async () => {
  // de vuelta a como estaba tras la 0004: fuera todas las tablas y se aplican las cuatro primeras
  const { results: tablas } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = true"), ...tablas.map((t) => env.DB.prepare(`DROP TABLE "${t.name}"`))]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.filter((m) => m.name < "0005"));
  const ahora = new Date().toISOString();
  const examen = crypto.randomUUID();
  const fondeo = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('u1', 0, ?)").bind(ahora),
    env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(fila(1))),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'examen', 1, '{}', ?, 1)").bind(examen, ahora),
    env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(examen, idPrueba(1)),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES ('u1', ?, ?, 1, 'entraria', 1, -1, ?)")
      .bind(examen, idPrueba(1), ahora),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'fondeo', 1, '{}', ?, 20)").bind(fondeo, ahora),
    env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima)
      VALUES (?, 'u1', 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?)`).bind(fondeo, ahora),
  ]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  const cuenta = async (tabla: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).first<{ n: number }>())!.n;
  expect([await cuenta("sesiones"), await cuenta("sesion_setups"), await cuenta("respuestas"), await cuenta("retos_fondeo")]).toEqual([2, 1, 1, 1]);
  const diario = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'diario', 1, ?, ?, 5)")
      .bind(diario, JSON.stringify({ fecha: "2026-10-12" }), ahora),
    env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion) VALUES ('u1', '2026-10-12', ?)").bind(diario),
  ]);
  const columnas = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
  expect(await columnas("retos_diarios")).toEqual(["fecha", "numero", "intento", "creado"]);
  expect(await columnas("retos_diarios_setups")).toEqual(["fecha", "orden", "setup", "jugadores", "entraron"]);   // las dos últimas, de la 0016
  expect(await columnas("reserva_diario")).toEqual(["setup", "activo", "momento", "estado", "uso"]);
  expect(await columnas("diarios_jugados")).toEqual(["usuario", "fecha", "sesion", "completado", "fusionado"]);
  expect(await columnas("suscripciones_push")).toEqual(["endpoint", "usuario", "p256dh", "auth", "zona", "hora_aviso", "recordatorio",
    "proximo_aviso", "proximo_recordatorio", "envios_fecha", "envios", "creada"]);
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  for (const i of ["sesiones_usuario_fecha", "sesiones_usuario_tipo_estado", "sesiones_posicion", "retos_fondeo_abierto", "reserva_diario_cola",
                   "suscripciones_aviso", "suscripciones_recordatorio"]) expect(results.map((r) => r.name)).toContain(i);
});

it("hito 6: índices para lo que se consulta en cada partida (lo jugado por sesión; el de las estadísticas de un setup lo quita la 0017)", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  expect(results.map((r) => r.name)).toContain("diarios_jugados_sesion");
});

it("0017: respuestas sin el índice por setup suelto, que ya no usa nadie y costaba una escritura más en cada respuesta", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'respuestas'").all<{ name: string }>();
  const nombres = results.map((r) => r.name);
  expect(nombres).not.toContain("respuestas_setup");
  expect(nombres).toEqual(expect.arrayContaining(["respuestas_usuario_fecha", "respuestas_usuario_setup", "respuestas_pendientes"]));
});

const columnasDe = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
const filasDe = async (tabla: string, orden: string) => (await env.DB.prepare(`SELECT * FROM ${tabla} ORDER BY ${orden}`).all()).results;

it("hito 8: la 0007 conserva usuarios, respuestas y retos de fondeo (el reto en modo libre, lo pendiente sin puntuar) y admite fin_temporada", async () => {
  // de vuelta a como estaba tras la 0006: fuera todas las tablas y se aplican las seis primeras
  const { results: tablas } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = true"), ...tablas.map((t) => env.DB.prepare(`DROP TABLE "${t.name}"`))]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.filter((m) => m.name < "0007"));
  const ahora = new Date().toISOString();
  const [examen, abierto, cerrado, ajeno] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const sesionFondeo = (id: string, usuario: string) =>
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 20)").bind(id, usuario, ahora);
  const retoFondeo = (id: string, usuario: string, saldo: number, motivo: string | null, pct: number | null) =>
    env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct, terminada)
      VALUES (?, ?, 1000000, 'intradia', '["xauusd","eurusd"]', ?, 990000, '2024-03-04', 7, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?, ?, ?, ?)`)
      .bind(id, usuario, saldo, ahora, motivo, pct, motivo ? ahora : null);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('u1', 0, ?)").bind(ahora),
    env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('u2', 1, ?)").bind(ahora),
    env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(fila(1))),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'examen', 1, '{}', ?, 1)").bind(examen, ahora),
    env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(examen, idPrueba(1)),
    sesionFondeo(abierto, "u1"), sesionFondeo(cerrado, "u1"), sesionFondeo(ajeno, "u2"),
    retoFondeo(abierto, "u1", 1020000, null, null),
    retoFondeo(cerrado, "u1", 970000, "fin_mes", -3),
    retoFondeo(ajeno, "u2", 1100000, "superado", 10),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES ('u1', ?, ?, 1, 'entraria', 1, -1, ?)")
      .bind(examen, idPrueba(1), ahora),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada, riesgo) VALUES ('u1', ?, ?, 1, 'compra', 1, -1, ?, 1.5)")
      .bind(abierto, idPrueba(1), ahora),
  ]);
  const antes = {
    usuarios: await filasDe("usuarios", "id"), respuestas: await filasDe("respuestas", "id"), retos: await filasDe("retos_fondeo", "sesion"),
    sesiones: await filasDe("sesiones", "id"), sesionSetups: await filasDe("sesion_setups", "sesion"),
  };
  expect(antes.usuarios).toHaveLength(2);
  expect(antes.respuestas).toHaveLength(2);
  expect(antes.retos).toHaveLength(3);

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

  // todo se conserva, con lo nuevo en su valor por defecto
  expect(await filasDe("usuarios", "id")).toEqual(antes.usuarios.map((u) => ({ ...u, apodo: null, apodo_normal: null, apodo_cambiado: null, oculto: 0, publica: 0 })));
  expect(await filasDe("respuestas", "id")).toEqual(antes.respuestas.map((r) => ({ ...r, puntua: null, puntos: null })));
  expect(await filasDe("retos_fondeo", "sesion")).toEqual(antes.retos.map((r) => ({ ...r, modo: "libre" })));
  expect(await filasDe("sesiones", "id")).toEqual(antes.sesiones);
  expect(await filasDe("sesion_setups", "sesion")).toEqual(antes.sesionSetups);
  expect((await env.DB.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);
  expect(await columnasDe("retos_fondeo")).toEqual(["sesion", "usuario", "capital", "estilo", "activos", "saldo", "saldo_dia", "dia", "respondidos",
    "desde", "hasta", "ultima", "motivo", "pct", "terminada", "modo"]);

  // el reto abierto sigue apuntando a su sesión y a su usuario, y los motivos nuevos y viejos se admiten
  const { results: indices } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  // (respuestas_setup lo quita después la 0017; los demás índices de respuestas siguen)
  expect(indices.map((i) => i.name)).toEqual(expect.arrayContaining(["retos_fondeo_abierto", "sesiones_usuario_fecha", "respuestas_usuario_setup"]));
  await env.DB.prepare("UPDATE retos_fondeo SET motivo = 'fin_temporada', pct = 2, terminada = ? WHERE sesion = ?").bind(ahora, abierto).run();
  expect(await env.DB.prepare("SELECT motivo FROM retos_fondeo WHERE sesion = ?").bind(abierto).first()).toEqual({ motivo: "fin_temporada" });
  await expect(env.DB.prepare("UPDATE retos_fondeo SET motivo = 'otro' WHERE sesion = ?").bind(cerrado).run()).rejects.toThrow();
});

it("hito 8: un reto abierto por usuario y modo (libre y torneo a la vez, pero no dos del mismo)", async () => {
  const sub = decodificarSub(await token());
  const abrir = async (modo: string) => {
    const id = crypto.randomUUID();
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 20)").bind(id, sub, ahora),
      env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima, modo)
        VALUES (?, ?, 1000000, 'intradia', '["xauusd"]', 1000000, 1000000, '2024-03-01T00:00:00Z', '2024-03-31T00:00:00Z', ?, ?)`).bind(id, sub, ahora, modo),
    ]);
    return id;
  };
  const libre = await abrir("libre");
  await abrir("torneo");
  await expect(abrir("libre")).rejects.toThrow();
  await expect(abrir("torneo")).rejects.toThrow();
  await expect(abrir("otro")).rejects.toThrow();
  // cerrado el libre, cabe otro libre
  await env.DB.prepare("UPDATE retos_fondeo SET motivo = 'abandonado' WHERE sesion = ?").bind(libre).run();
  await abrir("libre");
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM retos_fondeo WHERE usuario = ? AND motivo IS NULL").bind(sub).first<{ n: number }>())!.n).toBe(2);
});

it("hito 8: el apodo normalizado es único, pero cualquiera puede no tener apodo", async () => {
  const [a, b, c, d] = [decodificarSub(await token()), decodificarSub(await token()), decodificarSub(await token()), decodificarSub(await token())];
  const poner = (id: string, normal: string) => env.DB.prepare("UPDATE usuarios SET apodo = ?, apodo_normal = ? WHERE id = ?").bind(normal.toUpperCase(), normal, id).run();
  await poner(a, "ana_g");
  await expect(poner(b, "ana_g")).rejects.toThrow();
  await poner(b, "ana_h");
  // c y d no eligieron apodo: varios NULL a la vez
  expect(await env.DB.prepare("SELECT apodo, apodo_normal, oculto, publica FROM usuarios WHERE id IN (?, ?)").bind(c, d).all())
    .toMatchObject({ results: [{ apodo: null, apodo_normal: null, oculto: 0, publica: 0 }, { apodo: null, apodo_normal: null, oculto: 0, publica: 0 }] });
});

it("hito 8: tablas, columnas e índices nuevos, y vaciarTablasRangos las deja vacías", async () => {
  expect(await columnasDe("usuarios")).toEqual(expect.arrayContaining(["apodo", "apodo_normal", "apodo_cambiado", "oculto", "publica"]));
  expect(await columnasDe("respuestas")).toEqual(expect.arrayContaining(["puntua", "puntos"]));
  expect(await columnasDe("apodos_retenidos")).toEqual(["normal", "dueno", "hasta"]);
  expect(await columnasDe("puntuaciones")).toEqual(["usuario", "puntuacion", "margen", "volatilidad", "partidas", "ultima", "alcanzado", "temporada", "maxima"]);   // las dos últimas, de la 0013
  expect(await columnasDe("puntuaciones_setups")).toEqual(["setup", "nivel", "puntuacion", "margen", "volatilidad", "partidas"]);
  expect(await columnasDe("puntuaciones_dias")).toEqual(["usuario", "fecha", "puntuacion"]);
  expect(await columnasDe("aciertos_mes")).toEqual(["id", "usuario", "mes", "gan_vistos", "gan_cogidos", "perd_vistos", "perd_evitados", "decisiones", "pct", "alcanzado",
    "buenas"]);   // la última, del examen (0012)
  expect(await columnasDe("diario_semanas")).toEqual(["id", "usuario", "semana", "r_total", "retos", "alcanzado"]);
  expect(await columnasDe("torneos_fondeo")).toEqual(["id", "temporada", "usuario", "sesion", "zona", "saldo", "dias", "estado", "alcanzado",
    "setups", "maximo", "caida", "puntos"]);   // las cuatro últimas, del competitivo (0008)
  const ranking = await env.DB.prepare("SELECT sql FROM sqlite_master WHERE name = 'torneos_fondeo_ranking'").first<{ sql: string }>();
  expect(ranking?.sql).toContain("(temporada, estado, puntos DESC, alcanzado)");
  expect(await columnasDe("dias_torneo")).toEqual(["temporada", "usuario", "fecha"]);
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  expect(results.map((r) => r.name)).toEqual(expect.arrayContaining(["usuarios_apodo", "respuestas_pendientes", "puntuaciones_ranking", "aciertos_mes_usuario",
    "aciertos_mes_ranking", "diario_semanas_usuario", "diario_semanas_ranking", "torneos_fondeo_usuario", "torneos_fondeo_ranking"]));

  const sub = decodificarSub(await token());
  const ahora = new Date().toISOString();
  const torneo = (estado: string) => env.DB.prepare("INSERT INTO torneos_fondeo (temporada, usuario, sesion, zona, saldo, estado, alcanzado) VALUES ('2026-T6', ?, NULL, 'Europe/Madrid', 10000000, ?, ?)")
    .bind(sub, estado, ahora);
  await expect(torneo("otro").run()).rejects.toThrow();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO apodos_retenidos (normal, dueno, hasta) VALUES ('ana_g', ?, ?)").bind(sub, ahora),
    env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1500, 350, 0.06, 0, ?, ?)").bind(sub, ahora, ahora),
    env.DB.prepare("INSERT INTO puntuaciones_setups (setup, nivel, puntuacion, margen, volatilidad, partidas) VALUES (?, 1, 1500, 350, 0.06, 0)").bind(idPrueba(1)),
    env.DB.prepare("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (?, '2026-10-25', 1500)").bind(sub),
    env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, alcanzado) VALUES (?, '2026-10', ?)").bind(sub, ahora),
    env.DB.prepare("INSERT INTO diario_semanas (usuario, semana, r_total, retos, alcanzado) VALUES (?, '2026-W43', 1.5, 3, ?)").bind(sub, ahora),
    torneo("en_curso"),
    env.DB.prepare("INSERT INTO dias_torneo (temporada, usuario, fecha) VALUES ('2026-T6', ?, '2026-10-25')").bind(sub),
  ]);
  const tablasRangos = ["apodos_retenidos", "puntuaciones", "puntuaciones_setups", "puntuaciones_dias", "aciertos_mes", "diario_semanas", "torneos_fondeo", "dias_torneo"];
  const cuenta = async (tabla: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).first<{ n: number }>())!.n;
  expect(await Promise.all(tablasRangos.map(cuenta))).toEqual(tablasRangos.map(() => 1));
  await vaciarTablasRangos();
  expect(await Promise.all(tablasRangos.map(cuenta))).toEqual(tablasRangos.map(() => 0));
});

it("rankings del examen: la 0012 añade «buenas» a aciertos_mes y vacía los totales del nivel 1", async () => {
  const { results: tablas } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = true"), ...tablas.map((t) => env.DB.prepare(`DROP TABLE "${t.name}"`))]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.filter((m) => m.name < "0012"));
  const ahora = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('u1', 0, ?)").bind(ahora),
    env.DB.prepare(`INSERT INTO aciertos_mes (usuario, mes, gan_vistos, gan_cogidos, perd_vistos, perd_evitados, decisiones, pct, alcanzado)
                    VALUES ('u1', '2026-10', 40, 30, 60, 45, 100, 75, ?)`).bind(ahora),
  ]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  expect(await filasDe("aciertos_mes", "id")).toEqual([]);
  await env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, alcanzado) VALUES ('u1', '2026-10', ?)").bind(ahora).run();
  expect(await env.DB.prepare("SELECT buenas, decisiones, pct FROM aciertos_mes").first()).toEqual({ buenas: 0, decisiones: 0, pct: null });
});

it("hito 9: la 0013 conserva sesiones, sus setups, los retos de fondeo y lo jugado del reto diario, y admite los tipos semanal y duelo", async () => {
  const { results: tablas } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = true"), ...tablas.map((t) => env.DB.prepare(`DROP TABLE "${t.name}"`))]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.filter((m) => m.name < "0013"));
  const ahora = new Date().toISOString();
  const [examen, fondeo, diario] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await env.DB.batch([
    env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('u1', 0, ?)").bind(ahora),
    env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(fila(1))),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'examen', 2, '{}', ?, 30)").bind(examen, ahora),
    env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, 0)").bind(examen, idPrueba(1)),
    env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES ('u1', ?, ?, 2, 'compra', 1, -1, ?)")
      .bind(examen, idPrueba(1), ahora),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'fondeo', 1, '{}', ?, 20)").bind(fondeo, ahora),
    env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima, modo)
      VALUES (?, 'u1', 10000000, 'mixto', '[]', 10000000, 10000000, '2024-03-01T00:00:00Z', '2024-05-01T00:00:00Z', ?, 'torneo')`).bind(fondeo, ahora),
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'diario', 1, ?, ?, 5)")
      .bind(diario, JSON.stringify({ fecha: "2026-10-12" }), ahora),
    env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, fusionado) VALUES ('u1', '2026-10-12', ?, 1)").bind(diario),
    env.DB.prepare(`INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado)
      VALUES ('u1', 1700, 60, 0.06, 25, '2026-10-15T10:00:00Z', '2026-10-15T10:00:00Z')`),
  ]);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

  const cuenta = async (tabla: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).first<{ n: number }>())!.n;
  expect([await cuenta("sesiones"), await cuenta("sesion_setups"), await cuenta("respuestas"), await cuenta("retos_fondeo"),
          await cuenta("diarios_jugados")]).toEqual([3, 1, 1, 1, 1]);
  expect(await env.DB.prepare("SELECT modo FROM retos_fondeo").first()).toEqual({ modo: "torneo" });
  expect(await env.DB.prepare("SELECT fusionado FROM diarios_jugados").first()).toEqual({ fusionado: 1 });
  expect(await env.DB.prepare("SELECT temporada, maxima FROM puntuaciones").first()).toEqual({ temporada: "2026-T5", maxima: 1700 });

  const sesion = (tipo: string) => env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', ?, 2, '{}', ?, 10)")
    .bind(crypto.randomUUID(), tipo, ahora).run();
  await sesion("semanal");
  await sesion("duelo");
  await expect(sesion("liga")).rejects.toThrow(/CHECK/);

  const columnas = async (tabla: string) => (await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()).results.map((c) => c.name);
  expect((await columnas("puntuaciones")).slice(-2)).toEqual(["temporada", "maxima"]);
  expect((await columnas("reserva_diario")).at(-1)).toBe("uso");
  expect(await columnas("temporadas_rango")).toEqual(["id", "usuario", "temporada", "puntuacion", "maxima", "partidas", "ultima", "alcanzado"]);
  expect(await columnas("cierres")).toEqual(["clave", "hecho"]);
  expect(await columnas("semanales")).toEqual(["semana", "intento", "creado", "azar", "cerrado", "participantes", "terminados", "clasificados"]);   // las tres últimas, de la 0016
  expect(await columnas("semanal_setups")).toEqual(["semana", "orden", "setup", "r_compra", "r_venta", "compras", "ventas", "no_operar"]);
  expect(await columnas("semanal_participantes")).toEqual(["id", "semana", "usuario", "sesion", "r_total", "contestados", "ultima", "puesto",
    "puntuado", "avisado"]);
  expect(await columnas("duelos")).toEqual(["codigo", "retador", "rival", "para", "sesion_retador", "sesion_rival", "setups", "anulados", "creado",
    "caduca", "estado", "r_retador", "r_rival", "azar", "cerrado", "avisado"]);
  expect(await columnas("medallas")).toEqual(["id", "usuario", "tipo", "periodo", "puesto", "cifra", "participantes", "creada"]);
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all<{ name: string }>();
  for (const i of ["sesiones_usuario_fecha", "sesiones_usuario_tipo_estado", "sesiones_posicion", "sesiones_examen_abierto", "retos_fondeo_abierto",
                   "diarios_jugados_sesion", "puntuaciones_temporada", "temporadas_rango_usuario", "temporadas_rango_ranking", "reserva_diario_uso",
                   "semanal_participantes_usuario", "semanal_participantes_puesto", "semanal_participantes_pendientes", "duelos_retador",
                   "duelos_rival", "duelos_para", "duelos_caduca", "medallas_puesto", "medallas_usuario"]) {
    expect(results.map((r) => r.name)).toContain(i);
  }
  // el reto abierto sigue siendo uno por usuario y modo
  const otro = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, 'u1', 'fondeo', 1, '{}', ?, 20)").bind(otro, ahora).run();
  await expect(env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima, modo)
    VALUES (?, 'u1', 10000000, 'mixto', '[]', 10000000, 10000000, '2024-03-01T00:00:00Z', '2024-05-01T00:00:00Z', ?, 'torneo')`).bind(otro, ahora).run())
    .rejects.toThrow(/UNIQUE/);
});
