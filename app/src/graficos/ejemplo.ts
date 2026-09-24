import type { SetupAntes, Vela } from "@app/nucleo";

/**
 * Setup INVENTADO solo para la vista previa de colores de Ajustes. Nunca se usa en un ejercicio:
 * los ejercicios siempre son con datos reales (principio 2 del diseño).
 */
export function setupDeEjemplo(): SetupAntes {
  let semilla = 7;
  const azar = () => {
    semilla = (semilla * 9301 + 49297) % 233280;
    return semilla / 233280;
  };
  const velas: Vela[] = [];
  let precio = 0;
  for (let i = 0; i < 80; i++) {
    const apertura = precio;
    precio += (azar() - 0.47) * 3;
    velas.push([(i - 80) * 300, apertura, Math.max(apertura, precio) + azar() * 1.2, Math.min(apertura, precio) - azar() * 1.2, precio, 0]);
  }
  const ultimo = precio;
  return {
    v: 1, id: "ejemplo", activo: "ejemplo", nombre: "Vista previa", familia: "metales", estilo: "intradia",
    estrategia: "cruce_medias", direccion: "compra", unidad: "$", decimales: 2, stop: 4, objetivo: 6, ratio: 1.5,
    dia_semana: 2, hora_utc: "15:45",
    etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["EMA"] },
    velas: { M5: velas.map(([s, a, h, l, c, v]) => [s, a - ultimo, h - ultimo, l - ultimo, c - ultimo, v] as Vela) },
  };
}
