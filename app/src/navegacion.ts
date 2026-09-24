/**
 * Adónde lleva la flecha «Volver» de la cabecera. `-1` es la pantalla anterior (Ajustes se abre desde cualquier sitio
 * con el engranaje, también a mitad de un ejercicio); `null`, sin flecha: Inicio no tiene adónde volver, y el Resumen ya
 * tiene sus botones (volver en la historia llevaría al ejercicio ya terminado). Lo demás vuelve a Inicio: destinos fijos,
 * para que la flecha nunca dé vueltas entre pantallas.
 */
export function destinoVolver(ruta: string, hayHistoria: boolean): string | -1 | null {
  const r = ruta.replace(/\/+$/, "") || "/";
  if (r === "/" || r === "/sesion/resumen") return null;
  if (r === "/ajustes") return hayHistoria ? -1 : "/";
  return "/";
}
