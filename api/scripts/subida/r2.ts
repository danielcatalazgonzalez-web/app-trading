/**
 * Subir y listar los ficheros de los setups en R2 por su API compatible con S3 (plan del hito 3b, T3), con las claves de
 * un token de R2 solo para el bucket. Firma con aws4fetch (la librería que recomienda Cloudflare). Sin imports de Node.
 * No gasta peticiones del Worker: solo operaciones de R2 (1 millón al mes gratis; el catálogo son ~264.000).
 */
import { AwsClient } from "aws4fetch";

export interface OpcionesR2 {
  fetch: typeof fetch;
  cuenta: string;
  bucket: string;
  claveId: string;
  claveSecreta: string;
  /** El bucket se crea en la UE (`--jurisdiction eu`), y su dirección S3 lo lleva. */
  jurisdiccion?: "eu" | null;
  esperar?: (ms: number) => Promise<void>;
  intentos?: number;
}

export interface R2S3 {
  url(clave: string): string;
  put(clave: string, contenido: Uint8Array): Promise<void>;
  /** Todas las claves del bucket (o las que empiezan por `prefijo`). */
  listar(prefijo?: string): Promise<string[]>;
}

const DESESCAPAR: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const desescapar = (t: string) => t.replace(/&(amp|lt|gt|quot|apos);/g, (m) => DESESCAPAR[m]);

export function r2S3(o: OpcionesR2): R2S3 {
  const aws = new AwsClient({ accessKeyId: o.claveId, secretAccessKey: o.claveSecreta, service: "s3", region: "auto" });
  const esperar = o.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const intentos = o.intentos ?? 6;
  const jurisdiccion = o.jurisdiccion === undefined ? "eu" : o.jurisdiccion;
  const base = `https://${o.cuenta}.${jurisdiccion ? `${jurisdiccion}.` : ""}r2.cloudflarestorage.com/${o.bucket}`;
  const url = (clave: string) => `${base}/${clave.split("/").map(encodeURIComponent).join("/")}`;

  async function pedir(direccion: string, init: RequestInit): Promise<Response> {
    for (let i = 1; ; i++) {
      try {
        const firmada = await aws.sign(direccion, init);
        const r = await o.fetch(firmada);
        if ((r.status === 429 || r.status >= 500) && i < intentos) {
          await r.body?.cancel();
        } else if (!r.ok) {
          throw new Error(`R2 responde ${r.status} a ${init.method ?? "GET"} ${new URL(direccion).pathname}: ${(await r.text()).slice(0, 200)}`);
        } else {
          return r;
        }
      } catch (error) {
        if (!(error instanceof TypeError) || i >= intentos) throw error;   // TypeError: fallo de red
      }
      await esperar(Math.min(1000 * 2 ** (i - 1), 30_000));
    }
  }

  return {
    url,
    async put(clave, contenido) {
      // el resumen del contenido va firmado: R2 rechaza el fichero si llega cambiado (sin él, aws4fetch firma sin contenido)
      const resumen = [...new Uint8Array(await crypto.subtle.digest("SHA-256", contenido))]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
      const r = await pedir(url(clave), { method: "PUT", body: contenido, headers: { "X-Amz-Content-Sha256": resumen } });
      await r.body?.cancel();
    },
    async listar(prefijo = "") {
      const claves: string[] = [];
      let siguiente: string | null = null;
      do {
        const q = new URLSearchParams({ "list-type": "2", "max-keys": "1000" });
        if (prefijo) q.set("prefix", prefijo);
        if (siguiente) q.set("continuation-token", siguiente);
        const xml = await (await pedir(`${base}?${q}`, { method: "GET" })).text();
        for (const m of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) claves.push(desescapar(m[1]));
        siguiente = /<IsTruncated>true<\/IsTruncated>/.test(xml)
          ? desescapar(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "") || null
          : null;
      } while (siguiente);
      return claves;
    },
  };
}
