/** Reparte las velas del «después» para que la animación dure lo mismo (unos 3 s) sean pocas o muchas. */
export function pasosAnimacion(total: number, duracionMs = 3000, intervaloMinimo = 16): { porPaso: number; pasos: number; intervalo: number } {
  if (total <= 0) return { porPaso: 0, pasos: 0, intervalo: 0 };
  const maxPasos = Math.max(1, Math.floor(duracionMs / intervaloMinimo));
  const porPaso = Math.ceil(total / maxPasos);
  const pasos = Math.ceil(total / porPaso);
  return { porPaso, pasos, intervalo: duracionMs / pasos };
}
