import { z } from "zod";
import { contarRespondidas, exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { apuntarEvento } from "./eventos";
import { ErrorHttp, json, leerJson } from "./http";

/**
 * Quién eres: tipo de acceso, respuestas dadas (el contador del invitado) y si confirmaste la edad. La app lo pide
 * siempre al abrirse, así que aquí se apunta la visita del día (spec del hito 11, §7.1).
 */
export async function datosYo(env: Env, usuario: Usuario): Promise<Response> {
  const [respondidos, fila] = await Promise.all([
    contarRespondidas(env.DB, usuario.id),
    env.DB.prepare("SELECT mayor_edad FROM usuarios WHERE id = ?").bind(usuario.id).first<{ mayor_edad: string | null }>(),
    apuntarEvento(env.DB, usuario.id, "visita", Date.now()),
  ]);
  return json({ id: usuario.id, anonimo: usuario.anonimo, respondidos, mayorEdad: fila?.mayor_edad != null });
}

const PeticionYo = z.strictObject({ mayorEdad: z.literal(true) });

/**
 * Anota la fecha en que el usuario confirmó tener 18 años o más: la cuenta, al registrarse; el invitado, antes de jugar
 * por primera vez. Solo la primera fecha cuenta; al fusionar, la del invitado pasa a la cuenta si esta no tenía.
 */
export async function confirmarEdad(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  if (!PeticionYo.safeParse(await leerJson(request)).success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  await env.DB.prepare("UPDATE usuarios SET mayor_edad = ? WHERE id = ? AND mayor_edad IS NULL")
    .bind(new Date().toISOString(), usuario.id).run();
  return new Response(null, { status: 204 });
}

export const MAX_PREFERENCIAS = 8192;
const PeticionPreferencias = z.strictObject({ preferencias: z.string().max(MAX_PREFERENCIAS) });

export async function leerPreferenciasCuenta(env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const fila = await env.DB.prepare("SELECT preferencias FROM usuarios WHERE id = ?").bind(usuario.id).first<{ preferencias: string | null }>();
  return json({ preferencias: fila?.preferencias ?? null });
}

/**
 * Guarda las preferencias tal cual (hasta 8 KB, un objeto JSON); la app las valida al leerlas. Si son las mismas que ya
 * tiene, no escribe: cada escritura cuenta para la cuota diaria de D1 (simulación de carga del 2026-12-07).
 */
export async function guardarPreferenciasCuenta(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  const datos = PeticionPreferencias.safeParse(await leerJson(request));
  if (!datos.success || !esObjetoJson(datos.data.preferencias)) throw new ErrorHttp(400, "peticion", "Preferencias no válidas");
  await env.DB.prepare("UPDATE usuarios SET preferencias = ?1 WHERE id = ?2 AND preferencias IS NOT ?1")
    .bind(datos.data.preferencias, usuario.id).run();
  return new Response(null, { status: 204 });
}

function esObjetoJson(texto: string): boolean {
  try {
    const valor: unknown = JSON.parse(texto);
    return typeof valor === "object" && valor !== null && !Array.isArray(valor);
  } catch {
    return false;
  }
}
