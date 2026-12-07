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
  // el subdominio gratuito de Cloudflare (cuentas del 2026-12-01); si un día se compra un dominio propio, va aquí
  dominio: "app.dcgmanagements.workers.dev",
  // al rellenar los datos del titular, o al cambiar cualquier texto legal, se pone la fecha de ese día
  actualizada: "7 de diciembre de 2026",
  // la base D1 de producción se creó con jurisdicción UE (2026-12-02); el bucket R2 de los setups, también
  ubicacionDatos: "guardada en la Unión Europea",
  transferencias:
    "Lo que guarda nuestra base de datos (tu apodo, tus preferencias y tu actividad en la app) se queda en la Unión Europea: la base de datos de Cloudflare está fijada a la UE. Aun así, dos proveedores son empresas de Estados Unidos y pueden tratar algunos datos fuera de la UE: Google, con Firebase (tu email y, si entras con Google, tu nombre y tu foto), y Cloudflare, cuya red sirve la app, hace la comprobación contra robots y guarda unos días el registro técnico de las peticiones rechazadas. Las dos están adheridas al Marco de Privacidad de Datos UE-EE. UU., que la Comisión Europea reconoce como garantía suficiente, y sus condiciones de tratamiento de datos incluyen además las cláusulas contractuales tipo aprobadas por la Comisión. Si activas los avisos, el servicio de avisos de tu navegador puede estar fuera de la UE, pero solo recibe el aviso cifrado, que no puede leer.",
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
