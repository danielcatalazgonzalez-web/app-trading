/**
 * Adónde lleva la flecha «Volver» de la cabecera. Sin flecha (`null`) en las pantallas de la barra de navegación
 * (Inicio, Entrenar y Perfil), en la bienvenida y en el Resumen, que ya tiene sus botones. Las de Perfil (Ajustes,
 * Legal, Progreso y los historiales de exámenes y de retos) vuelven a la pantalla anterior (`-1`) o, abiertas
 * directamente, a Perfil. La revisión del examen vuelve a su historial y el final del reto, al suyo; el repaso de un
 * setup, a su revisión o a su final. Lo demás, a Inicio: destinos fijos, para que la flecha nunca dé vueltas entre
 * pantallas.
 */
export function destinoVolver(ruta: string, hayHistoria: boolean): string | -1 | null {
  const r = ruta.replace(/\/+$/, "") || "/";
  if (["/", "/entrenar", "/competir", "/perfil", "/bienvenida", "/sesion/resumen"].includes(r)) return null;
  // el torneo semanal: jugar y su resultado vuelven a Competir; el repaso de un setup, a su resultado
  const semanal = /^\/competir\/semanal(?:\/([^/]+)(\/[^/]+)?)?$/.exec(r);
  if (semanal) return semanal[2] ? `/competir/semanal/${semanal[1]}` : "/competir";
  // un duelo: su página vuelve atrás (o a Competir, si llegó por el enlace); jugarlo y el repaso, a su página
  const duelo = /^\/duelo\/([^/]+)(\/[^/]+)?$/.exec(r);
  if (duelo) return duelo[2] ? `/duelo/${duelo[1]}` : hayHistoria ? -1 : "/competir";
  if (["/ajustes", "/legal", "/progreso", "/examenes", "/fondeos", "/diarios"].includes(r)) return hayHistoria ? -1 : "/perfil";
  const examen = /^\/examenes\/([^/]+)(\/[^/]+)?$/.exec(r);
  if (examen) return examen[2] ? `/examenes/${examen[1]}` : "/examenes";
  const reto = /^\/fondeo\/([0-9a-f-]{36})(\/[^/]+)?$/.exec(r);   // «/fondeo/jugar» no es un reto: va a Inicio
  if (reto) return reto[2] ? `/fondeo/${reto[1]}` : "/fondeos";
  // el reto diario: el resultado vuelve a donde se abrió (Inicio o el historial); el repaso de un setup, al resultado
  const diario = /^\/diario\/(\d{4}-\d{2}-\d{2})(\/[^/]+)?$/.exec(r);
  if (diario) return diario[2] ? `/diario/${diario[1]}` : hayHistoria ? -1 : "/";
  return "/";
}

/**
 * Las pantallas de juego: un ejercicio, el reto de fondeo, el reto diario, el torneo semanal y un duelo. Tienen su
 * propia barra abajo, así que no llevan la de navegación (en el móvil la taparía) ni el aviso de cookies.
 */
export function esPantallaDeJuego(ruta: string): boolean {
  const limpia = ruta.replace(/\/+$/, "");
  return ["/sesion", "/fondeo/jugar", "/fondeo/competitivo", "/diario", "/competir/semanal"].includes(limpia) || /^\/duelo\/[^/]+\/jugar$/.test(limpia);
}
