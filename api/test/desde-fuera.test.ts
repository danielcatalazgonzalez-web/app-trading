import { describe, expect, it } from "vitest";
import cabecerasReales from "../../app/public/_headers?raw";
import { cabecerasEsperadas, comprobarDesdeFuera } from "../scripts/publicar/desde-fuera.ts";

const ORIGEN = "https://app.daniel.workers.dev";
const R2 = "https://cuenta.eu.r2.cloudflarestorage.com/setups-entrenamiento/antes/abc.json.gz";
const API = { cuenta: "cuenta", token: "token-secreto", bucket: "setups-entrenamiento" };
const ESPERADAS = cabecerasEsperadas(cabecerasReales);
const HTML = '<!doctype html><html><body><div id="root"></div></body></html>';

type Respuestas = Record<string, () => Response>;

/** Un Cloudflare de mentira que responde como la app bien publicada; `cambios` estropea alguna respuesta. */
function nube(cambios: Respuestas = {}) {
  const pedidas: { url: string; init?: RequestInit }[] = [];
  const bien: Respuestas = {
    [`GET ${ORIGEN}/`]: () => new Response(HTML, { headers: { "Content-Type": "text/html", ...ESPERADAS } }),
    [`POST ${ORIGEN}/api/dev/token`]: () => Response.json({ codigo: "no_encontrado" }, { status: 404 }),
    [`GET ${ORIGEN}/api/yo`]: () => Response.json({ codigo: "token" }, { status: 401 }),
    [`GET ${ORIGEN}/robots.txt`]: () => new Response("User-agent: *\nDisallow: /api/\n", { headers: { "Content-Type": "text/plain" } }),
    [`GET ${ORIGEN}/antes/`]: () => new Response(HTML, { headers: { "Content-Type": "text/html" } }),
    [`GET ${ORIGEN}/assets/`]: () => new Response(HTML, { headers: { "Content-Type": "text/html" } }),
    [`GET ${ORIGEN}/api/push/clave`]: () => Response.json({ clave: "BPUB" }),
    [`GET ${R2}`]: () => new Response("<Error><Code>Unauthorized</Code></Error>", { status: 401 }),
    [`GET https://api.cloudflare.com/client/v4/accounts/cuenta/r2/buckets/setups-entrenamiento/domains/managed`]:
      () => Response.json({ success: true, result: { enabled: false, domain: "pub-x.r2.dev" } }),
  };
  const respuestas = { ...bien, ...cambios };
  const falso = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    pedidas.push({ url, init });
    const r = respuestas[`${init?.method ?? "GET"} ${url}`];
    return r ? r() : new Response("no está en la prueba", { status: 599 });
  }) as typeof fetch;
  return { fetch: falso, pedidas };
}

const fallidas = async (cambios: Respuestas = {}) =>
  (await comprobarDesdeFuera(ORIGEN, { fetch: nube(cambios).fetch, cabeceras: ESPERADAS, urlR2: R2, api: API, vapidPublica: "BPUB" }))
    .filter((r) => !r.bien).map((r) => r.que);

describe("comprobaciones desde fuera (spec del hito 3, §13.4)", () => {
  it("las cabeceras esperadas salen del bloque /* de _headers, con su valor", () => {
    expect(Object.keys(ESPERADAS)).toEqual(expect.arrayContaining([
      "Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options",
      "Referrer-Policy", "Permissions-Policy", "Cross-Origin-Opener-Policy",
    ]));
    expect(ESPERADAS["X-Frame-Options"]).toBe("DENY");
    expect(Object.keys(ESPERADAS)).not.toContain("Cache-Control");   // es de /assets/*, no de todas
  });

  it("la app bien publicada pasa todas", async () => {
    const { fetch, pedidas } = nube();
    const resultados = await comprobarDesdeFuera(ORIGEN, { fetch, cabeceras: ESPERADAS, urlR2: R2, api: API, vapidPublica: "BPUB" });
    expect(resultados.filter((r) => !r.bien)).toEqual([]);
    expect(resultados.length).toBeGreaterThanOrEqual(7);
    // el token solo va a la API de Cloudflare, y con la jurisdicción del bucket
    const conToken = pedidas.filter((p) => JSON.stringify(p.init?.headers ?? {}).includes("token-secreto"));
    expect(conToken.map((p) => new URL(p.url).host)).toEqual(["api.cloudflare.com"]);
    expect(JSON.stringify(conToken[0].init?.headers)).toContain("eu");
  });

  it("una cabecera que falta o cambia de valor", async () => {
    const { "Content-Security-Policy": _csp, ...sinCsp } = ESPERADAS;
    expect(await fallidas({ [`GET ${ORIGEN}/`]: () => new Response(HTML, { headers: sinCsp }) })).toEqual(["Cabeceras de seguridad de la app"]);
    expect(await fallidas({
      [`GET ${ORIGEN}/`]: () => new Response(HTML, { headers: { ...ESPERADAS, "X-Frame-Options": "SAMEORIGIN" } }),
    })).toEqual(["Cabeceras de seguridad de la app"]);
  });

  it("el acceso de mentira, la API sin pase y robots.txt", async () => {
    expect(await fallidas({ [`POST ${ORIGEN}/api/dev/token`]: () => Response.json({ token: "x" }) })).toEqual(["/api/dev/token no existe"]);
    expect(await fallidas({ [`GET ${ORIGEN}/api/yo`]: () => Response.json({}) })).toEqual(["La API pide pase"]);
    expect(await fallidas({ [`GET ${ORIGEN}/robots.txt`]: () => new Response(HTML, { headers: { "Content-Type": "text/html" } }) }))
      .toEqual(["robots.txt"]);
  });

  it("los secretos llegaron: el Worker da la clave de los avisos que se le mandó", async () => {
    expect(await fallidas({ [`GET ${ORIGEN}/api/push/clave`]: () => Response.json({ codigo: "sin_avisos" }, { status: 503 }) }))
      .toEqual(["Los secretos del Worker han llegado"]);
    expect(await fallidas({ [`GET ${ORIGEN}/api/push/clave`]: () => Response.json({ clave: "OTRA" }) }))
      .toEqual(["Los secretos del Worker han llegado"]);
  });

  it("R2: ni un objeto sin firma ni la dirección pública r2.dev", async () => {
    expect(await fallidas({ [`GET ${R2}`]: () => new Response(new Uint8Array([31, 139])) })).toEqual(["R2 no entrega objetos sin firma"]);
    // un 404 no prueba nada: diría que la dirección o el bucket no son los buenos
    expect(await fallidas({ [`GET ${R2}`]: () => new Response("<Error><Code>NoSuchBucket</Code></Error>", { status: 404 }) }))
      .toEqual(["R2 no entrega objetos sin firma"]);
    expect(await fallidas({
      [`GET https://api.cloudflare.com/client/v4/accounts/cuenta/r2/buckets/setups-entrenamiento/domains/managed`]:
        () => Response.json({ success: true, result: { enabled: true } }),
    })).toEqual(["R2 sin dirección pública (r2.dev)"]);
  });

  it("sin listados de carpetas: /antes/ y /assets/ devuelven la app, no una lista", async () => {
    expect(await fallidas({
      [`GET ${ORIGEN}/assets/`]: () => new Response("<html><title>Index of /assets/</title><a href=\"x.js\">x.js</a></html>",
                                                     { headers: { "Content-Type": "text/html" } }),
    })).toEqual(["Sin listados de carpetas"]);
  });

  it("si la red falla, la comprobación falla con el motivo y sigue con las demás", async () => {
    const resultados = await comprobarDesdeFuera(ORIGEN, {
      fetch: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch, cabeceras: ESPERADAS, urlR2: R2, api: API, vapidPublica: "BPUB",
    });
    expect(resultados.every((r) => !r.bien)).toBe(true);
    expect(resultados[0].detalle).toContain("fetch failed");
    expect(JSON.stringify(resultados)).not.toContain("token-secreto");
  });
});
