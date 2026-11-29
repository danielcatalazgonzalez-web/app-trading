/**
 * Los huecos de los textos legales (spec del hito 11, §8.2): todo lo que falta por saber antes de publicar, en un solo
 * sitio. Rellenarlos es cambiar solo este fichero. Mientras un valor siga entre corchetes, la página lo pinta resaltado
 * y `npm run huecos-legales -w @app/app` lo lista (en el 3b, la publicación se niega si queda alguno).
 */
export const HUECOS = {
  titular: "[TITULAR]",
  nif: "[NIF]",
  domicilio: "[DOMICILIO]",
  email: "[EMAIL]",
  nombreApp: "[NOMBRE DE LA APP]",
  dominio: "[DOMINIO]",
  actualizada: "[FECHA DE ACTUALIZACIÓN]",
  ubicacionDatos: "[DÓNDE GUARDA CLOUDFLARE LA BASE DE DATOS]",
  transferencias: "[TRANSFERENCIAS FUERA DE LA UE Y SUS GARANTÍAS]",
  tribunal: "[TRIBUNAL]",
  // la vuelta atrás de D1 guarda 7 días con el plan gratuito y 30 con el de pago (auditoría del 2026-11-04, §3.5);
  // se publica con el gratuito (decisión del autor, 2026-11-29): si se pasa al de pago, aquí va "30"
  diasCopias: "7",
} as const satisfies Record<string, string>;

export type ClaveHueco = keyof typeof HUECOS;

export const pendiente = (valor: string): boolean => /^\[.*\]$/.test(valor);

/** Los huecos que siguen sin rellenar. */
export function huecosPendientes(): ClaveHueco[] {
  return (Object.keys(HUECOS) as ClaveHueco[]).filter((k) => pendiente(HUECOS[k]));
}
