/**
 * Las comprobaciones desde fuera tras publicar (spec del hito 3, §13.4; auditoría del 2026-11-04, §3.6). Sin imports de
 * Node y con `fetch` inyectado: las pruebas de la API las hacen contra un Cloudflare de mentira. Ningún resultado lleva
 * el token de la API.
 */

export interface Resultado { que: string; bien: boolean; detalle?: string }

export interface OpcionesDesdeFuera {
  fetch: typeof fetch;
  /** Las cabeceras que tiene que llevar la app (las del bloque /* de app/public/_headers), con su valor. */
  cabeceras: Record<string, string>;
  /** Un objeto de R2 por la API S3, sin firmar: tiene que negarse. */
  urlR2: string;
  /** Para preguntar a Cloudflare si el bucket tiene la dirección pública r2.dev activada. */
  api: { cuenta: string; token: string; bucket: string };
  /** La clave pública de los avisos que se mandó como secreto: si el Worker la da, los secretos llegaron. */
  vapidPublica: string;
}

/** Las cabeceras del bloque «/*» de un fichero _headers de Cloudflare. */
export function cabecerasEsperadas(texto: string): Record<string, string> {
  const cabeceras: Record<string, string> = {};
  let enTodas = false;
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim()) continue;
    if (!/^\s/.test(linea)) {
      enTodas = linea.trim() === "/*";
      continue;
    }
    const m = /^\s+([A-Za-z-]+):\s*(.*)$/.exec(linea);
    if (enTodas && m) cabeceras[m[1]] = m[2].trim();
  }
  return cabeceras;
}

const ES_APP = (cuerpo: string) => cuerpo.includes('id="root"') && !/Index of|Directory listing/i.test(cuerpo);

export async function comprobarDesdeFuera(origen: string, o: OpcionesDesdeFuera): Promise<Resultado[]> {
  const resultados: Resultado[] = [];
  async function comprobar(que: string, prueba: () => Promise<string | null>) {
    try {
      const fallo = await prueba();
      resultados.push(fallo === null ? { que, bien: true } : { que, bien: false, detalle: fallo });
    } catch (error) {
      resultados.push({ que, bien: false, detalle: error instanceof Error ? error.message : String(error) });
    }
  }
  const pedir = (ruta: string, init?: RequestInit) => o.fetch(`${origen}${ruta}`, { redirect: "manual", ...init });

  await comprobar("Cabeceras de seguridad de la app", async () => {
    const r = await pedir("/");
    if (r.status !== 200) return `la app responde ${r.status}`;
    const malas = Object.entries(o.cabeceras).filter(([nombre, valor]) => r.headers.get(nombre) !== valor).map(([n]) => n);
    return malas.length ? `faltan o no coinciden: ${malas.join(", ")}` : null;
  });
  await comprobar("/api/dev/token no existe", async () => {
    const r = await pedir("/api/dev/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"sub":"x"}' });
    return r.status === 404 ? null : `responde ${r.status}`;
  });
  await comprobar("La API pide pase", async () => {
    const r = await pedir("/api/yo");
    return r.status === 401 ? null : `responde ${r.status} sin pase`;
  });
  await comprobar("robots.txt", async () => {
    const r = await pedir("/robots.txt");
    const texto = await r.text();
    return r.status === 200 && texto.includes("Disallow: /api/") ? null : `responde ${r.status} sin «Disallow: /api/»`;
  });
  await comprobar("Sin listados de carpetas", async () => {
    for (const ruta of ["/antes/", "/assets/"]) {
      const r = await pedir(ruta);
      const cuerpo = await r.text();
      if (r.status !== 404 && !ES_APP(cuerpo)) return `${ruta} responde ${r.status} con algo que no es la app`;
    }
    return null;
  });
  await comprobar("Los secretos del Worker han llegado", async () => {
    const r = await pedir("/api/push/clave");
    const { clave } = (await r.json().catch(() => ({}))) as { clave?: string };
    return r.status === 200 && clave === o.vapidPublica ? null : `/api/push/clave responde ${r.status} sin la clave mandada`;
  });
  await comprobar("R2 no entrega objetos sin firma", async () => {
    // 400/401/403: rechazada por no ir firmada; un 404 diría que la dirección o el bucket no son los buenos
    const r = await o.fetch(o.urlR2);
    return [400, 401, 403].includes(r.status) ? null : `responde ${r.status} sin firma`;
  });
  await comprobar("R2 sin dirección pública (r2.dev)", async () => {
    const { cuenta, bucket, token } = o.api;
    const r = await o.fetch(`https://api.cloudflare.com/client/v4/accounts/${cuenta}/r2/buckets/${bucket}/domains/managed`, {
      headers: { Authorization: `Bearer ${token}`, "cf-r2-jurisdiction": "eu" },
    });
    const datos = (await r.json()) as { success?: boolean; result?: { enabled?: boolean } };
    if (!datos.success) return `Cloudflare responde ${r.status}`;
    return datos.result?.enabled === false ? null : "la dirección r2.dev está activada";
  });
  return resultados;
}
