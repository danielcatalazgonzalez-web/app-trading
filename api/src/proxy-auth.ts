/**
 * Reenvío de /__/auth/* al dominio de acceso de Firebase (spec del hito 5, §13): así el acceso con Google usa la
 * propia dirección de la app, que es lo que recomienda Firebase para Safari e iPhone. Nunca se copian cookies ni
 * pases del usuario, solo las cabeceras que el acceso necesita.
 */
import type { Env } from "./env";

const CABECERAS_PERMITIDAS = ["Accept", "Accept-Language", "Content-Type", "User-Agent"];

export async function reenviarAuth(request: Request, env: Env, fetchExterno: typeof fetch): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  const url = new URL(request.url);
  const cabeceras = new Headers();
  for (const nombre of CABECERAS_PERMITIDAS) {
    const valor = request.headers.get(nombre);
    if (valor) cabeceras.set(nombre, valor);
  }
  return fetchExterno(new Request(`https://${env.FIREBASE_PROYECTO}.firebaseapp.com${url.pathname}${url.search}`, {
    method: request.method, headers: cabeceras, redirect: "manual",
    body: request.method === "POST" ? await request.arrayBuffer() : undefined,
  }));
}
