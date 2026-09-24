import { z } from "zod";
import type { Dependencias } from "./app";
import { SQL_ALTA, autenticar } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ipDe, json, leerJson } from "./http";

const PeticionAlta = z.strictObject({ turnstile: z.string().min(1).max(2048) });

/** Da de alta la cuenta (anónima) si pasa Turnstile. Es la única ruta que no exige alta previa. */
export async function darDeAlta(request: Request, env: Env, dependencias: Dependencias): Promise<Response> {
  const usuario = await autenticar(request, env, dependencias.claves, { exigirAlta: false });
  const datos = PeticionAlta.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "peticion", "Petición no válida");
  if (!(await dependencias.verificarTurnstile(datos.data.turnstile, ipDe(request), env))) {
    throw new ErrorHttp(403, "turnstile", "No se ha podido comprobar que no eres un robot");
  }
  const r = await env.DB.prepare(SQL_ALTA).bind(usuario.id, usuario.anonimo ? 1 : 0, new Date().toISOString()).run();
  return json({ id: usuario.id, anonimo: usuario.anonimo }, r.meta.changes === 1 ? 201 : 200);
}
