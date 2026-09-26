import { z } from "zod";
import { contarRespondidas, exigirRegistrado } from "./acceso";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";

/** Quién eres: tipo de acceso, respuestas dadas (el contador del invitado) y si confirmaste la edad. */
export async function datosYo(env: Env, usuario: Usuario): Promise<Response> {
  const [respondidos, fila] = await Promise.all([
    contarRespondidas(env.DB, usuario.id),
    env.DB.prepare("SELECT mayor_edad FROM usuarios WHERE id = ?").bind(usuario.id).first<{ mayor_edad: string | null }>(),
  ]);
  return json({ id: usuario.id, anonimo: usuario.anonimo, respondidos, mayorEdad: fila?.mayor_edad != null });
}

const PeticionYo = z.strictObject({ mayorEdad: z.literal(true) });

/** Anota la fecha en que el usuario confirmó tener 18 años o más (al registrarse). */
export async function confirmarEdad(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  exigirRegistrado(usuario);
  if (!PeticionYo.safeParse(await leerJson(request)).success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  await env.DB.prepare("UPDATE usuarios SET mayor_edad = ? WHERE id = ? AND mayor_edad IS NULL")
    .bind(new Date().toISOString(), usuario.id).run();
  return new Response(null, { status: 204 });
}
