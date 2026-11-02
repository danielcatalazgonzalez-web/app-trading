import { fechaUtc, periodoAnterior, periodoDe, sumarDias } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { decodificarSub, fila, idPrueba, pedir, sembrarFilas, token, vaciarTablasRangos } from "./ayudas";

const HORA = 3_600_000;
const perfil = (t: string, apodo: string) => pedir("GET", `/api/perfiles/${encodeURIComponent(apodo)}`, { token: t });

interface Jugador { t: string; id: string }
/** Un registrado con apodo y, si se pide, oculto o con la cuenta pública. */
async function jugador(apodo: string, privacidad: { oculto?: boolean; publica?: boolean } = {}): Promise<Jugador> {
  const t = await token();
  expect((await pedir("PUT", "/api/yo/apodo", { token: t, cuerpo: { apodo } })).status).toBe(200);
  if (Object.keys(privacidad).length) expect((await pedir("PUT", "/api/yo/privacidad", { token: t, cuerpo: privacidad })).status).toBe(200);
  return { t, id: decodificarSub(t) };
}

// El almacenamiento dura todo el fichero y el índice del apodo es único: cada prueba empieza sin apodos ni totales.
beforeEach(async () => {
  await vaciarTablasRangos();
  await env.DB.prepare("UPDATE usuarios SET apodo = NULL, apodo_normal = NULL, apodo_cambiado = NULL, oculto = 0, publica = 0").run();
});

describe("perfil de una cuenta privada", () => {
  it("el apodo y el rango, sin «publico»", async () => {
    const lector = await token();
    await jugador("Pepe_Trader");
    const r = await perfil(lector, "Pepe_Trader");
    expect(r.status).toBe(200);
    const cuerpo = await r.json<Record<string, unknown>>();
    expect(cuerpo).toEqual({
      apodo: "Pepe_Trader", rankings: [], medallas: [], insignias: [],
      rango: { puntuacion: 1500, rango: "intermedio", division: 2, calibrando: 0, leyenda: false },
    });
    expect("publico" in cuerpo).toBe(false);
  });

  it("con partidas jugadas, su rango es el de «Tu rango»", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader");
    await env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1730.4, 80, 0.06, 25, ?, ?)")
      .bind(p.id, new Date().toISOString(), new Date().toISOString()).run();
    const suyo = await (await pedir("GET", "/api/yo/rango", { token: p.t })).json<{ puntuacion: number; rango: string; division: string }>();
    const visto = await (await perfil(lector, "Pepe_Trader")).json<{ rango: unknown }>();
    expect(visto.rango).toEqual({ puntuacion: 1730, rango: suyo.rango, division: suyo.division, calibrando: null, leyenda: false });
    expect(suyo.puntuacion).toBe(1730);
  });

  it("un perfil no sale con el apodo de otro: cada apodo es su cuenta", async () => {
    const [a, b] = [await jugador("Ana_Lisa"), await jugador("Pepe_Trader")];
    await env.DB.prepare("INSERT INTO puntuaciones (usuario, puntuacion, margen, volatilidad, partidas, ultima, alcanzado) VALUES (?, 1900, 80, 0.06, 25, ?, ?)")
      .bind(b.id, new Date().toISOString(), new Date().toISOString()).run();
    expect(await (await perfil(a.t, "Pepe_Trader")).json()).toMatchObject({ apodo: "Pepe_Trader", rango: { puntuacion: 1900 } });
    expect(await (await perfil(b.t, "Ana_Lisa")).json()).toMatchObject({ apodo: "Ana_Lisa", rango: { puntuacion: 1500 } });
  });

  it("no se guarda en ninguna caché: «Cache-Control: no-store»", async () => {
    await jugador("Pepe_Trader", { publica: true });
    const r = await perfil(await token(), "Pepe_Trader");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("perfil de una cuenta pública", () => {
  it("sin nada jugado, el «publico» sale vacío", async () => {
    await jugador("Pepe_Trader", { publica: true });
    const cuerpo = await (await perfil(await token(), "Pepe_Trader")).json<{ publico: unknown }>();
    expect(cuerpo.publico).toEqual({ grafica: [], aciertosMes: { pct: null, decisiones: 0 }, fondeos: [], racha: { actual: 0, maxima: 0 }, diarios: [] });
  });

  it("la gráfica es la de «Tu rango», la de la temporada, redondeada y con un punto por día", async () => {
    const p = await jugador("Pepe_Trader", { publica: true });
    const inicio = periodoDe("temporada", Date.now()).inicio;
    const dia = (n: number) => new Date(inicio + n * 86_400_000).toISOString().slice(0, 10);
    await env.DB.batch([[dia(-1), 1490], [dia(0), 1500.4], [dia(1), 1512.5], [dia(3), 1498.6]].map(([f, x]) =>
      env.DB.prepare("INSERT INTO puntuaciones_dias (usuario, fecha, puntuacion) VALUES (?, ?, ?)").bind(p.id, f, x)));
    const { publico } = await (await perfil(await token(), "Pepe_Trader")).json<{ publico: { grafica: unknown[] } }>();
    const suya = await (await pedir("GET", "/api/yo/rango", { token: p.t })).json<{ grafica: unknown[] }>();
    expect(publico.grafica).toEqual(suya.grafica);
    expect(publico.grafica).toEqual([
      { fecha: dia(0), puntuacion: 1500 }, { fecha: dia(1), puntuacion: 1513 }, { fecha: dia(3), puntuacion: 1499 },
    ]);
  });

  it("el % de aciertos es el del mes en curso (con sus decisiones), o null", async () => {
    const lector = await token();
    const [con, sin] = [await jugador("Con_Aciertos", { publica: true }), await jugador("Sin_Aciertos", { publica: true })];
    const mes = periodoDe("mes", Date.now()).clave;
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, decisiones, pct, alcanzado) VALUES (?, ?, 120, 62.5, ?)").bind(con.id, mes, ahora),
      env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, decisiones, pct, alcanzado) VALUES (?, ?, 120, 41, ?)").bind(con.id, periodoAnterior("mes", mes), ahora),
      env.DB.prepare("INSERT INTO aciertos_mes (usuario, mes, decisiones, pct, alcanzado) VALUES (?, ?, 120, 41, ?)").bind(sin.id, periodoAnterior("mes", mes), ahora),
    ]);
    const mio = await (await perfil(lector, "Con_Aciertos")).json<{ publico: { aciertosMes: unknown } }>();
    const otro = await (await perfil(lector, "Sin_Aciertos")).json<{ publico: { aciertosMes: unknown } }>();
    expect(mio.publico.aciertosMes).toEqual({ pct: 62.5, decisiones: 120 });
    expect(otro.publico.aciertosMes).toEqual({ pct: null, decisiones: 0 });   // solo tiene el mes pasado
  });

  it("los retos de fondeo: abiertos y cerrados, del más reciente al más antiguo, 20 como mucho, sin ids", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader", { publica: true });
    const otro = await jugador("Otro_Jugador", { publica: true });
    const ahora = Date.now();
    const sesiones: string[] = [];
    const sentencias: D1PreparedStatement[] = [];
    const reto = (usuario: string, i: number, abierto: boolean) => {
      const id = crypto.randomUUID();
      sesiones.push(id);
      const creada = new Date(ahora - i * HORA).toISOString();
      sentencias.push(
        env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'fondeo', 1, '{}', ?, 10)").bind(id, usuario, creada),
        env.DB.prepare(`INSERT INTO retos_fondeo (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, desde, hasta, ultima, motivo, pct, terminada, modo)
                        VALUES (?, ?, 10000000, 'intradia', '["xauusd"]', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(id, usuario, abierto ? 10_500_000 : 10_000_000 + i * 100_000, abierto ? 10_500_000 : 10_000_000 + i * 100_000,
                "2024-03-01T00:00:00Z", "2024-03-31T00:00:00Z", creada, abierto ? null : "fin_mes", abierto ? null : i, abierto ? null : creada,
                abierto ? "torneo" : "libre"));
    };
    reto(p.id, 0, true);   // el más reciente: el abierto del torneo
    for (let i = 1; i <= 21; i++) reto(p.id, i, false);
    reto(otro.id, 2, false);   // de otro: no sale
    for (let i = 0; i < sentencias.length; i += 24) await env.DB.batch(sentencias.slice(i, i + 24));

    const texto = await (await perfil(lector, "Pepe_Trader")).text();
    const { publico } = JSON.parse(texto) as { publico: { fondeos: Record<string, unknown>[] } };
    expect(publico.fondeos).toHaveLength(20);
    expect(publico.fondeos[0]).toEqual({ modo: "torneo", capital: 10_000_000, saldo: 10_500_000, pct: null, motivo: null, terminada: null });
    expect(publico.fondeos[1]).toMatchObject({ modo: "libre", capital: 10_000_000, saldo: 10_100_000, pct: 1, motivo: "fin_mes" });
    expect(typeof publico.fondeos[1].terminada).toBe("string");
    expect(publico.fondeos.slice(1).map((f) => f.pct)).toEqual(Array.from({ length: 19 }, (_, k) => k + 1));   // 1 … 19: el 20 y el 21 se quedan fuera
    expect(Object.keys(publico.fondeos[1]).sort()).toEqual(["capital", "modo", "motivo", "pct", "saldo", "terminada"]);
    for (const id of [...sesiones, p.id, otro.id]) expect(texto).not.toContain(id);
  });

  it("la racha y los 20 últimos retos diarios, del más reciente al más antiguo, con su R total", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader", { publica: true });
    const hoy = fechaUtc(Date.now());
    const sesionDe = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const cuando = new Date().toISOString();
    const sentencias: D1PreparedStatement[] = [];
    for (let i = 1; i <= 25; i++) {   // 25 días seguidos hasta ayer; solo el de ayer lleva respuestas
      const fecha = sumarDias(hoy, -i);
      sentencias.push(
        env.DB.prepare("INSERT INTO retos_diarios (fecha, numero, intento, creado) VALUES (?, ?, 'x', ?)").bind(fecha, 100 - i, cuando),
        env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'diario', 1, '{}', ?, 5)").bind(sesionDe(i), p.id, cuando),
        env.DB.prepare("INSERT INTO diarios_jugados (usuario, fecha, sesion, completado) VALUES (?, ?, ?, ?)").bind(p.id, fecha, sesionDe(i), cuando),
      );
    }
    for (let i = 0; i < sentencias.length; i += 25) await env.DB.batch(sentencias.slice(i, i + 25));
    // ayer: 5 setups; entra en tres (R 2, −1 y 0,5), no entra en uno y duda en otro: 1,5 R
    const filas = Array.from({ length: 5 }, (_, i) => fila(310 + i));
    await sembrarFilas(filas);
    const decisiones = [["entraria", 2], ["entraria", -1], ["entraria", 0.5], ["no_entraria", 3], ["dudo", -2]] as const;
    await env.DB.batch([
      ...filas.map((f, orden) => env.DB.prepare("INSERT INTO retos_diarios_setups (fecha, orden, setup) VALUES (?, ?, ?)").bind(sumarDias(hoy, -1), orden, f.id)),
      ...filas.map((f, i) => env.DB.prepare(
        "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, ?, ?, ?, ?)",
      ).bind(p.id, sesionDe(1), f.id, decisiones[i][0], decisiones[i][1], -decisiones[i][1], cuando)),
    ]);

    const { publico } = await (await perfil(lector, "Pepe_Trader")).json<{ publico: { racha: unknown; diarios: { fecha: string; numero: number; rTotal: number }[] } }>();
    expect(publico.racha).toEqual({ actual: 25, maxima: 25 });
    expect(publico.diarios).toHaveLength(20);
    expect(publico.diarios[0]).toEqual({ fecha: sumarDias(hoy, -1), numero: 99, rTotal: 1.5 });
    expect(publico.diarios[1]).toEqual({ fecha: sumarDias(hoy, -2), numero: 98, rTotal: 0 });
    expect(publico.diarios.map((d) => d.fecha)).toEqual(Array.from({ length: 20 }, (_, k) => sumarDias(hoy, -(k + 1))));
    expect(Object.keys(publico.diarios[0]).sort()).toEqual(["fecha", "numero", "rTotal"]);
  });

  it("nunca sale el email, las sesiones de entrenamiento, los exámenes ni los ajustes", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader", { publica: true });
    await env.DB.prepare("UPDATE usuarios SET preferencias = '{\"secreto\":\"ajuste-privado\"}' WHERE id = ?").bind(p.id).run();
    const sesion = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada, tamano) VALUES (?, ?, 'entrenamiento', 1, '{}', ?, 10)").bind(sesion, p.id, new Date().toISOString()),
      env.DB.prepare("INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, ?, 1, 'entraria', 1, -1, ?)")
        .bind(p.id, sesion, idPrueba(1), new Date().toISOString()),
    ]);
    const r = await perfil(lector, "Pepe_Trader");
    const texto = await r.text();
    expect(Object.keys(JSON.parse(texto)).sort()).toEqual(["apodo", "insignias", "medallas", "publico", "rango", "rankings"]);
    expect(Object.keys(JSON.parse(texto).publico).sort()).toEqual(["aciertosMes", "diarios", "fondeos", "grafica", "racha"]);
    for (const prohibido of [p.id, sesion, "ajuste-privado", "@", "email", "preferencias"]) expect(texto).not.toContain(prohibido);
  });

  it("pasar de pública a privada oculta todo al momento", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader", { publica: true });
    expect("publico" in await (await perfil(lector, "Pepe_Trader")).json<object>()).toBe(true);
    await pedir("PUT", "/api/yo/privacidad", { token: p.t, cuerpo: { publica: false } });
    const despues = await (await perfil(lector, "Pepe_Trader")).json<object>();
    expect("publico" in despues).toBe(false);
    expect(despues).toMatchObject({ apodo: "Pepe_Trader" });
  });
});

describe("perfil no disponible", () => {
  it("oculto, inexistente y borrado dan el mismo 404 con el mismo cuerpo; ocultarse gana a la cuenta pública", async () => {
    const lector = await token();
    await jugador("Escondido_FX", { oculto: true, publica: true });
    const borrado = await jugador("Borrado_FX", { publica: true });
    expect((await pedir("DELETE", "/api/cuenta", { token: borrado.t })).status).toBe(204);
    const respuestas = [await perfil(lector, "Escondido_FX"), await perfil(lector, "Inventado_FX"), await perfil(lector, "Borrado_FX")];
    const textos = await Promise.all(respuestas.map((r) => r.text()));
    expect(respuestas.map((r) => r.status)).toEqual([404, 404, 404]);
    expect(new Set(textos).size).toBe(1);
    expect(JSON.parse(textos[0])).toMatchObject({ codigo: "perfil_no_disponible" });
    expect(new Set(respuestas.map((r) => [...r.headers].map(([k, v]) => `${k}:${v}`).sort().join("|"))).size).toBe(1);
    expect(textos[0]).not.toMatch(/Escondido|Borrado|Inventado/);
  });

  it("al dejar de estar oculto vuelve a verse, y al ocultarse desaparece al momento", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader", { oculto: true });
    expect((await perfil(lector, "Pepe_Trader")).status).toBe(404);
    await pedir("PUT", "/api/yo/privacidad", { token: p.t, cuerpo: { oculto: false } });
    expect((await perfil(lector, "Pepe_Trader")).status).toBe(200);
    await pedir("PUT", "/api/yo/privacidad", { token: p.t, cuerpo: { oculto: true } });
    expect((await perfil(lector, "Pepe_Trader")).status).toBe(404);
  });

  it("un apodo que no puede existir (formato raro o mal codificado) también da el mismo 404", async () => {
    const lector = await token();
    const referencia = await (await perfil(lector, "Inventado_FX")).text();
    for (const apodo of ["ab", "con espacio", "Peña_FX", "a".repeat(40), "%E0%A4%A", "..%2F..%2Fyo"]) {
      const r = await pedir("GET", `/api/perfiles/${apodo}`, { token: lector });
      expect(r.status, apodo).toBe(404);
      expect(await r.text(), apodo).toBe(referencia);
    }
  });
});

describe("quién lo puede abrir", () => {
  it("con otras mayúsculas (o el apodo parecido) sale el mismo perfil, con el apodo como lo escribió su dueño", async () => {
    const lector = await token();
    await jugador("Pepe_Trader", { publica: true });
    const base = await (await perfil(lector, "Pepe_Trader")).json();
    for (const escrito of ["PEPE_TRADER", "pepe_trader", "pepetr4der"]) {
      const r = await perfil(lector, escrito);
      expect(r.status, escrito).toBe(200);
      expect(await r.json(), escrito).toEqual(base);
    }
    expect(base).toMatchObject({ apodo: "Pepe_Trader" });
  });

  it("al cambiar de apodo, el enlace con el viejo deja de funcionar y el nuevo abre el mismo perfil", async () => {
    const lector = await token();
    const p = await jugador("Pepe_Trader", { publica: true });
    const antes = await (await perfil(lector, "Pepe_Trader")).json<{ apodo: string }>();
    await env.DB.prepare("UPDATE usuarios SET apodo_cambiado = ? WHERE id = ?").bind(new Date(Date.now() - 31 * 86_400_000).toISOString(), p.id).run();
    expect((await pedir("PUT", "/api/yo/apodo", { token: p.t, cuerpo: { apodo: "Otro_Nombre" } })).status).toBe(200);
    expect((await perfil(lector, "Pepe_Trader")).status).toBe(404);
    const despues = await (await perfil(lector, "Otro_Nombre")).json<{ apodo: string }>();
    expect(despues).toEqual({ ...antes, apodo: "Otro_Nombre" });
  });

  it("un invitado lo puede ver, también el público", async () => {
    await jugador("Pepe_Trader", { publica: true });
    await jugador("Ana_Lisa");
    const invitado = await token({ proveedor: "anonymous" });
    const publico = await perfil(invitado, "Pepe_Trader");
    expect(publico.status).toBe(200);
    expect(await publico.json()).toHaveProperty("publico");
    const privado = await perfil(invitado, "Ana_Lisa");
    expect(privado.status).toBe(200);
    expect(await privado.json()).toMatchObject({ apodo: "Ana_Lisa" });
  });

  it("hace falta una sesión: sin ella, 401", async () => {
    await jugador("Pepe_Trader");
    expect((await pedir("GET", "/api/perfiles/Pepe_Trader")).status).toBe(401);
  });

  it("solo GET en /api/perfiles/:apodo", async () => {
    const t = await token();
    expect((await pedir("DELETE", "/api/perfiles/Pepe_Trader", { token: t })).status).toBe(404);
    expect((await pedir("GET", "/api/perfiles", { token: t })).status).toBe(404);
  });
});
