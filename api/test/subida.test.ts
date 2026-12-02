import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { FilaSetup } from "../src/catalogo";
import { sentenciasInsercion } from "../scripts/plan-carga";
import { d1Remota } from "../scripts/subida/d1-remota";
import { problemasCatalogoRemoto } from "../scripts/subida/comprobar-remoto";
import { ESCRITURAS_POR_SETUP, alDia, cabe, cuandoSeguir, diaUtc, leerPresupuesto } from "../scripts/subida/presupuesto";
import { r2S3 } from "../scripts/subida/r2";
import { type ApunteSubida, apunteNuevo, subirCatalogo } from "../scripts/subida/subir-catalogo";
import { fila } from "./ayudas";

const sinEsperar = async () => {};

describe("presupuesto de escrituras de D1 (100.000 al día en el plan gratuito)", () => {
  it("cada setup cuesta lo que escribe de verdad: su fila, su clave primaria y sus 3 índices (medido en el simulador)", async () => {
    const filas = Array.from({ length: 50 }, (_, i) => fila(940_000 + i));
    const [s] = sentenciasInsercion(filas);
    const r = await env.DB.prepare(s).run();
    expect(ESCRITURAS_POR_SETUP).toBeGreaterThanOrEqual(r.meta.rows_written / filas.length);
    expect(ESCRITURAS_POR_SETUP).toBe(5);
  });

  it("el contador vuelve a cero al cambiar el día en UTC (con 10 minutos de margen), no en la hora de España", () => {
    const apunte = { ...apunteNuevo(), dia: "2026-11-29", escritas: 80_000 };
    expect(alDia(apunte, new Date("2026-11-29T23:30:00Z")).escritas).toBe(80_000);   // ya es día 30 en España
    // si el reloj del ordenador va adelantado, no se gasta un día que Cloudflare aún no ha empezado
    expect(alDia(apunte, new Date("2026-11-30T00:05:00Z")).escritas).toBe(80_000);
    expect(alDia(apunte, new Date("2026-11-30T00:11:00Z"))).toMatchObject({ dia: "2026-11-30", escritas: 0 });
    expect(diaUtc(new Date("2026-11-30T00:01:00+01:00"))).toBe("2026-11-29");
  });

  it("--presupuesto: un entero de 1 a 95.000, sin adivinar «50.000» ni pasar del día", () => {
    expect(leerPresupuesto(undefined)).toBe(90_000);
    expect(leerPresupuesto("50000")).toBe(50_000);
    for (const malo of ["50.000", "150000", "0", "-5", "abc", "95001", ""]) expect(() => leerPresupuesto(malo), malo).toThrow(/--presupuesto/);
  });

  it("para antes de pasarse", () => {
    const apunte = { ...apunteNuevo(), escritas: 88_000 };
    expect(cabe(apunte, 1_600, 90_000)).toBe(true);
    expect(cabe(apunte, 2_001, 90_000)).toBe(false);
  });

  it("dice cuándo seguir en hora de España, en invierno y en verano", () => {
    expect(cuandoSeguir(new Date("2026-11-29T22:10:00Z"))).toBe("a partir de las 01:10 del 30/11 (hora de España)");
    expect(cuandoSeguir(new Date("2027-07-01T10:00:00Z"))).toBe("a partir de las 02:10 del 02/07 (hora de España)");
    expect(cuandoSeguir(new Date("2026-11-30T00:05:00Z"))).toBe("a partir de las 01:10 del 30/11 (hora de España)");
  });

  it("las sentencias no pasan del tamaño que admite D1 (100 KB), aunque lleven menos de 400 filas", () => {
    const filas = Array.from({ length: 1000 }, (_, i) => fila(950_000 + i, { indicadores: `["RSI","${"x".repeat(300)}"]` }));
    const sentencias = sentenciasInsercion(filas, 400, 90_000);
    expect(sentencias.length).toBeGreaterThan(3);
    for (const s of sentencias) expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(90_000);
    expect(sentencias.join(" ").match(/\('/g)).toHaveLength(1000);
  });
});

/** La API REST de D1 de mentira: apunta lo que se pide y responde como Cloudflare. */
function apiD1(respuesta: (sql: string, n: number) => Response) {
  const pedidas: { url: string; cuerpo: { sql: string; params?: unknown[] }; auth: string }[] = [];
  const falso = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const cuerpo = JSON.parse(String(init?.body));
    pedidas.push({ url: String(url), cuerpo, auth: new Headers(init?.headers).get("Authorization") ?? "" });
    return respuesta(cuerpo.sql, pedidas.length);
  }) as typeof fetch;
  return { fetch: falso, pedidas };
}
const ok = (results: unknown[] = [], escritas = 0) =>
  Response.json({ success: true, errors: [], result: [{ success: true, results, meta: { rows_written: escritas, rows_read: 0 } }] });

describe("D1 remota por la API REST de Cloudflare", () => {
  it("una sentencia por petición, con sus parámetros, y suma las filas escritas", async () => {
    const { fetch, pedidas } = apiD1((sql) => (sql.startsWith("SELECT") ? ok([{ id: "a" }, { id: "b" }]) : ok([], 7)));
    const db = d1Remota({ fetch, cuenta: "c1", bd: "b1", token: "tk", esperar: sinEsperar });
    const leidas = await db.prepare("SELECT id FROM setups WHERE reserva <> ?").bind(0).all<{ id: string }>();
    expect(leidas.results).toEqual([{ id: "a" }, { id: "b" }]);
    expect(await db.prepare("SELECT id FROM setups").first("id")).toBe("a");
    const lote = await db.batch([db.prepare("UPDATE a SET x = 1"), db.prepare("UPDATE b SET x = 1")]);
    expect(lote.map((r) => r.meta.rows_written)).toEqual([7, 7]);
    expect(db.escritas()).toBe(14);
    expect(pedidas[0]).toEqual({
      url: "https://api.cloudflare.com/client/v4/accounts/c1/d1/database/b1/query",
      cuerpo: { sql: "SELECT id FROM setups WHERE reserva <> ?", params: [0] }, auth: "Bearer tk",
    });
    expect(pedidas.slice(2).map((p) => p.cuerpo.sql)).toEqual(["UPDATE a SET x = 1", "UPDATE b SET x = 1"]);   // en orden
  });

  it("reintenta los 429 y 5xx; un error de SQL falla al momento, con el mensaje de Cloudflare y sin el token", async () => {
    const { fetch, pedidas } = apiD1((_sql, n) => (n < 3 ? new Response("ocupado", { status: n === 1 ? 429 : 503 }) : ok([], 1)));
    const db = d1Remota({ fetch, cuenta: "c", bd: "b", token: "tk-secreto", esperar: sinEsperar });
    await db.prepare("INSERT INTO x VALUES (1)").run();
    expect(pedidas).toHaveLength(3);
    const mala = d1Remota({
      fetch: apiD1(() => Response.json({ success: false, errors: [{ code: 7500, message: "no such table: x" }] }, { status: 400 })).fetch,
      cuenta: "c", bd: "b", token: "tk-secreto", esperar: sinEsperar,
    });
    const error = await mala.prepare("SELECT * FROM x").all().catch((e: Error) => e);
    expect(String(error)).toContain("no such table: x");
    expect(String(error)).not.toContain("tk-secreto");
  });
});

describe("R2 por su API S3", () => {
  function s3(respuesta: (req: Request, n: number) => Response) {
    const pedidas: Request[] = [];
    const falso = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(entrada, init);
      pedidas.push(req);
      return respuesta(req, pedidas.length);
    }) as typeof fetch;
    return { fetch: falso, pedidas };
  }
  const opciones = { cuenta: "cuenta1", bucket: "setups-entrenamiento", claveId: "ID123", claveSecreta: "SECRETA456", esperar: sinEsperar };

  it("sube firmado al bucket de la UE, sin la clave secreta en la petición", async () => {
    const { fetch, pedidas } = s3(() => new Response(null, { status: 200 }));
    const r2 = r2S3({ ...opciones, fetch });
    await r2.put("antes/abc.json.gz", new Uint8Array([31, 139, 8]));
    const req = pedidas[0];
    expect(req.method).toBe("PUT");
    expect(req.url).toBe("https://cuenta1.eu.r2.cloudflarestorage.com/setups-entrenamiento/antes/abc.json.gz");
    expect(req.headers.get("Authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=ID123\/\d{8}\/auto\/s3\/aws4_request, /);
    // con el resumen del contenido firmado, R2 rechaza un fichero que llegue cambiado
    const resumen = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([31, 139, 8])))]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(req.headers.get("x-amz-content-sha256")).toBe(resumen);
    expect(new Uint8Array(await req.arrayBuffer())).toEqual(new Uint8Array([31, 139, 8]));
    expect(JSON.stringify([...req.headers]) + req.url).not.toContain("SECRETA456");
  });

  it("reintenta los 5xx y falla con los 4xx", async () => {
    let { fetch, pedidas } = s3((_r, n) => new Response(null, { status: n < 3 ? 500 : 200 }));
    await r2S3({ ...opciones, fetch }).put("despues/x.json.gz", new Uint8Array([1]));
    expect(pedidas).toHaveLength(3);
    ({ fetch, pedidas } = s3(() => new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 })));
    await expect(r2S3({ ...opciones, fetch }).put("antes/x.json.gz", new Uint8Array([1]))).rejects.toThrow(/403/);
    expect(pedidas).toHaveLength(1);
  });

  it("lista todas las claves, página a página", async () => {
    const pagina = (claves: string[], siguiente?: string) => new Response(
      `<?xml version="1.0"?><ListBucketResult><IsTruncated>${siguiente ? "true" : "false"}</IsTruncated>`
      + claves.map((k) => `<Contents><Key>${k}</Key><Size>3</Size></Contents>`).join("")
      + (siguiente ? `<NextContinuationToken>${siguiente}</NextContinuationToken>` : "") + "</ListBucketResult>");
    const { fetch, pedidas } = s3((_r, n) => (n === 1 ? pagina(["antes/a.json.gz", "antes/b&amp;c.json.gz"], "tok/2") : pagina(["despues/a.json.gz"])));
    expect(await r2S3({ ...opciones, fetch }).listar()).toEqual(["antes/a.json.gz", "antes/b&c.json.gz", "despues/a.json.gz"]);
    expect(new URL(pedidas[0].url).searchParams.get("list-type")).toBe("2");
    expect(new URL(pedidas[1].url).searchParams.get("continuation-token")).toBe("tok/2");
  });
});


describe("subir el catálogo (reanudable, con el presupuesto del día)", () => {
  /** Dos activos de mentira con momentos, para que la reserva del reto diario tenga de dónde elegir. */
  const activos: Record<string, FilaSetup[]> = Object.fromEntries(["sub01", "sub02"].map((activo, a) => [activo,
    Array.from({ length: 450 }, (_, i) => fila(960_000 + a * 1000 + i, {
      activo, momento: new Date(Date.UTC(2024, 0, 1) + i * 86_400_000).toISOString().replace(".000Z", "Z"), cierre: 30,
    }))]));
  const todasLasClaves = () => Object.values(activos).flat().flatMap((f) => [`antes/${f.id}.json.gz`, `despues/${f.id}.json.gz`]);

  /**
   * La D1 de producción como la ve la subida: la API REST de Cloudflare (`d1Remota`, una sentencia por petición, sin
   * lotes atómicos) delante de la D1 del simulador. Apunta en `orden` cada INSERT de setups.
   */
  function d1PorApi(orden: string[]) {
    return d1Remota({
      cuenta: "c", bd: "b", token: "t", esperar: sinEsperar,
      fetch: (async (_url: RequestInfo | URL, init?: RequestInit) => {
        const { sql, params } = JSON.parse(String(init?.body)) as { sql: string; params: unknown[] };
        if (sql.startsWith("INSERT INTO setups")) orden.push("d1");
        const r = await env.DB.prepare(sql).bind(...params).all();
        return Response.json({ success: true, errors: [], result: [{ success: true, results: r.results, meta: r.meta }] });
      }) as typeof fetch,
    });
  }

  function dependencias(apunte: { valor: ApunteSubida }, subidos: Set<string>, ahora: Date, presupuesto: number, orden: string[],
                        o: { destino?: string; lote?: string } = {}) {
    return {
      destino: o.destino ?? "c/b/setups-entrenamiento",
      activos: Object.keys(activos).map((id) => ({ id, lote: o.lote ?? "lote-1" })),
      leerActivo: async (id: string) => ({
        filas: activos[id],
        ficheros: activos[id].flatMap((f): [string, string][] => [[`antes/${f.id}.json.gz`, f.id], [`despues/${f.id}.json.gz`, f.id]]),
      }),
      leerFichero: async (ruta: string) => new TextEncoder().encode(ruta),
      r2: { put: async (clave: string) => { orden.push(`r2 ${clave}`); } },
      subidos: { tiene: (k: string) => subidos.has(k), anotar: async (k: string) => { subidos.add(k); } },
      db: d1PorApi(orden),
      apunte: { leer: async () => apunte.valor, guardar: async (a: ApunteSubida) => { apunte.valor = structuredClone(a); orden.push("apunte"); } },
      ahora: () => ahora,
      presupuesto,
      avisar: () => {},
      porSentencia: 100,
    };
  }

  it("R2 entero antes que D1; para al llegar al presupuesto; al día siguiente sigue donde se quedó y termina con la reserva", async () => {
    const apunte = { valor: apunteNuevo() };
    const subidos = new Set<string>();
    const orden: string[] = [];
    // 900 setups × 5 = 4.500 escrituras estimadas; con 1.000 al día caben 2 sentencias de 100 el primer día
    const dia1 = await subirCatalogo(dependencias(apunte, subidos, new Date("2026-12-01T10:00:00Z"), 1_000, orden));
    expect(dia1.estado).toBe("presupuesto");
    expect(subidos.size).toBe(1800);
    const primeraD1 = orden.indexOf("d1");
    expect(primeraD1).toBeGreaterThan(0);
    expect(orden.slice(0, primeraD1).filter((o) => o.startsWith("r2 "))).toHaveLength(1800);   // todos los ficheros antes
    expect(orden.slice(primeraD1).some((o) => o.startsWith("r2 "))).toBe(false);
    expect(apunte.valor).toMatchObject({ destino: "c/b/setups-entrenamiento", lotes: { sub01: "lote-1", sub02: "lote-1" }, hechas: { sub01: 2 } });
    expect(apunte.valor.escritas).toBeLessThanOrEqual(1_000);
    const contar = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM setups WHERE activo IN ('sub01', 'sub02')").first<{ n: number }>())!.n;
    expect(await contar()).toBe(200);

    // el mismo día no hace nada más
    orden.length = 0;
    expect((await subirCatalogo(dependencias(apunte, subidos, new Date("2026-12-01T23:59:00Z"), 1_000, orden))).estado).toBe("presupuesto");
    expect(orden.filter((o) => o !== "apunte")).toEqual([]);
    expect(await contar()).toBe(200);

    // con presupuesto de sobra, termina: el resto de filas, la reserva del reto diario (por la API, sin lote atómico) y el recuento
    const fin = await subirCatalogo(dependencias(apunte, subidos, new Date("2026-12-02T00:15:00Z"), 1_000_000, orden));
    expect(fin.estado).toBe("completa");
    expect(await contar()).toBe(900);
    expect(apunte.valor).toMatchObject({ completa: true, reserva: true, hechas: { sub01: 5, sub02: 5 } });
    const enCola = await env.DB.prepare("SELECT COUNT(*) AS n FROM reserva_diario WHERE activo IN ('sub01', 'sub02')").first<{ n: number }>();
    expect(enCola!.n).toBeGreaterThan(0);
    if (fin.estado === "completa") expect(fin.reservados.size).toBeGreaterThanOrEqual(enCola!.n);

    // antes de publicar se mira la base, no el apunte: cada activo con lo de la fábrica (y los 50 de la primera prueba)
    expect(await problemasCatalogoRemoto(d1PorApi([]), { sub01: 450, sub02: 450, xauusd: 50 })).toEqual([]);
    expect(await problemasCatalogoRemoto(d1PorApi([]), { sub01: 451, sub02: 450 })).toEqual([
      "sub01: 450 setups en producción y 451 en la salida de la fábrica",
      "xauusd: está en producción y no en la salida de la fábrica",
    ]);

    // otra vez: nada que hacer
    orden.length = 0;
    expect((await subirCatalogo(dependencias(apunte, subidos, new Date("2026-12-03T10:00:00Z"), 1_000_000, orden))).estado).toBe("completa");
    expect(orden).toEqual([]);

    // con la subida completa, lo que falte en R2 (lo que encuentra --verificar) se sube igual
    subidos.delete(`antes/${activos.sub02[7].id}.json.gz`);
    await subirCatalogo(dependencias(apunte, subidos, new Date("2026-12-03T11:00:00Z"), 1_000_000, orden));
    expect(orden).toEqual([`r2 antes/${activos.sub02[7].id}.json.gz`]);
  });

  it("con la base de producción recién creada (sin tablas), la comprobación lo dice en vez de caerse", async () => {
    const vacia = {
      prepare: (sql: string) => ({ first: async () => (sql.includes("sqlite_master") ? null : { n: 0 }), all: async () => { throw new Error("no such table: setups"); } }),
    } as unknown as Parameters<typeof problemasCatalogoRemoto>[0];
    expect(await problemasCatalogoRemoto(vacia, { sub01: 450 })).toEqual(["La base de producción está sin migrar ni cargar: aún no se ha hecho ninguna subida"]);
  });

  it("se niega si lo apuntado es de otra base, otro bucket u otro catálogo de la fábrica", async () => {
    const apunte = { valor: { ...apunteNuevo(), destino: "c/b/setups-entrenamiento", lotes: { sub01: "lote-1", sub02: "lote-1" }, completa: true } };
    const subidos = new Set(todasLasClaves());
    for (const cambio of [{ destino: "c/otra-base/setups-entrenamiento" }, { lote: "lote-2" }]) {
      await expect(subirCatalogo(dependencias(apunte, subidos, new Date("2026-12-04T10:00:00Z"), 90_000, [], cambio)))
        .rejects.toThrow(/borra la carpeta api\/\.subida/);
    }
  });

  it("sin margen para la reserva en el día, la deja para el siguiente", async () => {
    const apunte = { valor: { ...apunteNuevo(), dia: "2026-12-05", escritas: 50_000, hechas: { sub01: 5, sub02: 5 } } };
    const r = await subirCatalogo(dependencias(apunte, new Set(todasLasClaves()), new Date("2026-12-05T12:00:00Z"), 90_000, []));
    expect(r.estado).toBe("presupuesto");
    expect(apunte.valor.reserva).toBe(false);
  });
});
