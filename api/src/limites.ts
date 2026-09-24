import { ErrorHttp } from "./http";

/** Límite aproximado con el limitador de Cloudflare: gratis y sin tocar la base de datos. */
export async function limitar(limitador: RateLimit, clave: string): Promise<void> {
  const { success } = await limitador.limit({ key: clave });
  if (!success) throw new ErrorHttp(429, "limite_ritmo", "Demasiadas peticiones; espera un minuto", { "Retry-After": "60" });
}
