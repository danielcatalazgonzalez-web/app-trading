/**
 * Adónde lleva la flecha «Volver» de la cabecera. Sin flecha (`null`) en las pantallas de la barra de navegación
 * (Inicio, Entrenar y Perfil), en la bienvenida y en el Resumen, que ya tiene sus botones. Las de Perfil (Ajustes,
 * Legal, Progreso e Historial) vuelven a la pantalla anterior (`-1`) o, abiertas directamente, a Perfil. La revisión
 * vuelve al historial y el repaso a su revisión. Lo demás, a Inicio: destinos fijos, para que la flecha nunca dé
 * vueltas entre pantallas.
 */
export function destinoVolver(ruta: string, hayHistoria: boolean): string | -1 | null {
  const r = ruta.replace(/\/+$/, "") || "/";
  if (["/", "/entrenar", "/perfil", "/bienvenida", "/sesion/resumen"].includes(r)) return null;
  if (["/ajustes", "/legal", "/progreso", "/examenes"].includes(r)) return hayHistoria ? -1 : "/perfil";
  const examen = /^\/examenes\/([^/]+)(\/[^/]+)?$/.exec(r);
  if (examen) return examen[2] ? `/examenes/${examen[1]}` : "/examenes";
  return "/";
}
