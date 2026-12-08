import { type JWTVerifyGetKey, createRemoteJWKSet, errors, jwtVerify } from "jose";
import type { Env } from "./env";
import { apuntarEvento } from "./eventos";
import { ErrorHttp } from "./http";
import { limitar } from "./limites";

/** Alta del usuario tras pasar Turnstile; si ya existía no escribe nada (D1 cobra por fila escrita). */
export const SQL_ALTA = "INSERT INTO usuarios (id, anonimo, creado) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING";

/** Claves públicas con las que Google firma los tokens de Firebase Auth. */
export const URL_CLAVES = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
export const clavesGoogle = createRemoteJWKSet(new URL(URL_CLAVES));

export interface Usuario {
  id: string;
  anonimo: boolean;
  /** Cuándo se identificó por última vez (auth_time del pase, en segundos): borrar la cuenta lo exige reciente. */
  autenticadoEn?: number;
}

export async function verificarToken(token: string, proyecto: string, claves: JWTVerifyGetKey): Promise<Usuario> {
  const { payload } = await jwtVerify(token, claves, {
    issuer: `https://securetoken.google.com/${proyecto}`,
    audience: proyecto,
    algorithms: ["RS256"],
  });
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new errors.JWTClaimValidationFailed("sub no válido", payload, "sub", "check_failed");
  }
  const firebase = payload.firebase as { sign_in_provider?: string; identities?: Record<string, unknown> } | undefined;
  // Tras vincular Google o un email, el pase puede seguir diciendo «anonymous» hasta renovarse; las identidades
  // vinculadas ya aparecen, y una cuenta anónima no tiene ninguna.
  const identidades = firebase?.identities ?? {};
  const autenticadoEn = typeof payload.auth_time === "number" ? payload.auth_time : undefined;
  const sinIdentidades = firebase?.sign_in_provider === "anonymous" && Object.keys(identidades).length === 0;
  // Firebase no deja activar el enlace por email sin activar también la contraseña, así que cualquiera puede crear
  // una cuenta con email y contraseña llamando a Firebase a mano. Esa cuenta trae el email sin verificar; las del
  // enlace (y las de Google) lo traen verificado. Sin Google y sin email verificado, la cuenta cuenta como invitada.
  const conGoogle = firebase?.sign_in_provider === "google.com" || "google.com" in identidades;
  const sinVerificar = !conGoogle && payload.email_verified !== true;
  return { id: payload.sub, anonimo: sinIdentidades || sinVerificar, autenticadoEn };
}

/**
 * Usuario del token de la petición, con su límite de ritmo. Salvo en el alta, exige que ya esté dado de alta
 * (lo que pasa tras Turnstile): así no se pueden fabricar cuentas sin límite para saltarse los límites.
 */
export async function autenticar(request: Request, env: Env, claves: JWTVerifyGetKey,
                                 { exigirAlta = true }: { exigirAlta?: boolean } = {}): Promise<Usuario> {
  const [tipo, token] = (request.headers.get("Authorization") ?? "").split(" ");
  if (tipo !== "Bearer" || !token) throw new ErrorHttp(401, "token", "Falta el token de sesión");
  let usuario: Usuario;
  try {
    usuario = await verificarToken(token, env.FIREBASE_PROYECTO, claves);
  } catch (error) {
    // Sin claves de Google no es culpa del usuario: 503 para que la app no le cierre la sesión.
    if (sinClaves(error)) {
      console.error(error);
      throw new ErrorHttp(503, "acceso_caido", "El servicio de acceso no responde; inténtalo en un momento");
    }
    // un pase caducado es uso normal (la app lo renueva y repite): con su propio código, el registro no apunta su IP
    // (auditoría del 2026-11-04, §3.1.2); uno falso o de otro proyecto, sí
    if (error instanceof errors.JWTExpired) throw new ErrorHttp(401, "token_caducado", "El pase ha caducado");
    throw new ErrorHttp(401, "token", "Token no válido");
  }
  await limitar(env.LIMITE_USUARIO, `usuario:${usuario.id}`);
  if (!exigirAlta) return usuario;
  const fila = await env.DB.prepare("SELECT anonimo FROM usuarios WHERE id = ?").bind(usuario.id).first<{ anonimo: number }>();
  if (!fila) throw new ErrorHttp(403, "sin_alta", "Falta dar de alta la cuenta");
  // Solo de invitado a registrada, nunca al revés: un pase viejo de invitado (de antes de vincular Google o el email;
  // vale una hora) que llegue después de los nuevos no devuelve la fila a invitada, que la limpieza de los 90 días
  // borraría y los duelos enseñarían como invitada. La petición se atiende igualmente como dice su pase.
  if (fila.anonimo === 1 && !usuario.anonimo) {
    const r = await env.DB.prepare("UPDATE usuarios SET anonimo = 0 WHERE id = ? AND anonimo = 1").bind(usuario.id).run();
    // el registro de la medición (spec del hito 11, §7.1), solo quien hace el cambio; aparte, para que un fallo al
    // apuntarlo no rompa la petición
    if (r.meta.changes === 1) await apuntarEvento(env.DB, usuario.id, "registro", Date.now());
  }
  return usuario;
}

/**
 * Fallos al obtener las claves de Google (red, tiempo agotado, respuesta que no es 200 o no es un JWKS válido),
 * que no son culpa del token. jose solo lanza el JOSEError genérico al descargar las claves.
 */
function sinClaves(error: unknown): boolean {
  return !(error instanceof errors.JOSEError) || error instanceof errors.JWKSTimeout
    || error instanceof errors.JWKSInvalid || error.code === "ERR_JOSE_GENERIC";
}
