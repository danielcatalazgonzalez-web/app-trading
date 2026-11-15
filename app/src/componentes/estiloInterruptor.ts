/**
 * El interruptor de Radix con el aspecto del sistema (DESIGN.md): carril con borde de control (línea fuerte) que se
 * rellena de tinta, y la pieza de papel con la sombra Pulgar. Lo comparten Ajustes, los avisos del diario y la privacidad.
 */
export const INTERRUPTOR = "relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-linea-fuerte bg-hundido transition-colors duration-160 ease-salida disabled:cursor-default disabled:opacity-50 data-[state=checked]:border-tinta data-[state=checked]:bg-tinta";
export const BOLITA = "block h-5 w-5 translate-x-px rounded-full bg-papel shadow-pulgar transition-transform duration-160 ease-salida data-[state=checked]:translate-x-[1.25rem]";
