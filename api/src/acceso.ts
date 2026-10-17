/** Invitado frente a registrado (spec del hito 5, §4): el tipo sale del pase; los límites los impone el servidor. */
import type { Usuario } from "./auth";
import { ErrorHttp } from "./http";
import type { Filtros } from "./sesiones";

export const MAX_INVITADO = 20;
export const TAMANO_INVITADO = 10;   // el invitado juega en sesiones de 10 como mucho: dos tandas

/** Las respuestas que cuentan para el límite del invitado: las del reto diario no (spec del hito 6, §6). */
export async function contarRespondidas(db: D1Database, usuarioId: string): Promise<number> {
  const fila = await db.prepare(
    "SELECT COUNT(*) AS n FROM respuestas r JOIN sesiones s ON s.id = r.sesion WHERE r.usuario = ? AND s.tipo <> 'diario'",
  ).bind(usuarioId).first<{ n: number }>();
  return fila?.n ?? 0;
}

export function exigirRegistrado(usuario: Usuario): void {
  if (usuario.anonimo) throw new ErrorHttp(403, "solo_registrados", "Regístrate gratis para usar esto");
}

const soloRegistrados = (que: string) => new ErrorHttp(403, "solo_registrados", `Regístrate gratis para ${que}`);

/** Tamaño de sesión permitido: el pedido para un registrado; para un invitado, 10 como mucho y lo que le quede. */
export function tamanoPermitido(peticion: { tipo: string; nivel: number; tamano: number; filtros: Filtros },
                                usuario: Usuario, respondidas: number): number {
  if (!usuario.anonimo) return peticion.tamano;
  const f = peticion.filtros;
  if (peticion.tipo !== "entrenamiento") throw soloRegistrados("hacer exámenes");
  if (peticion.nivel !== 1) throw soloRegistrados("usar el nivel 2");
  if (f.estrategias?.length || f.tendencias?.length || f.volatilidades?.length || f.sesiones?.length) {
    throw soloRegistrados("usar los filtros avanzados");
  }
  if ((f.activos?.length ?? 0) > 1 || (f.estilos?.length ?? 0) > 1 || (f.dificultades?.length ?? 0) > 1) {
    throw soloRegistrados("elegir varias opciones en un filtro");
  }
  if (f.dificultades?.includes("dificil")) throw soloRegistrados("usar la dificultad «Difícil»");
  const quedan = MAX_INVITADO - respondidas;
  if (quedan <= 0) throw new ErrorHttp(403, "limite_invitado", `Has usado tus ${MAX_INVITADO} setups de prueba`);
  return Math.min(peticion.tamano, TAMANO_INVITADO, quedan);
}

/** El invitado no pasa de 20 respuestas aunque abriera varias sesiones antes de llegar al límite. */
export async function comprobarLimiteInvitado(db: D1Database, usuario: Usuario): Promise<void> {
  if (!usuario.anonimo) return;
  if (await contarRespondidas(db, usuario.id) >= MAX_INVITADO) {
    throw new ErrorHttp(403, "limite_invitado", `Has usado tus ${MAX_INVITADO} setups de prueba`);
  }
}
