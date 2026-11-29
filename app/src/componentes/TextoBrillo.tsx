/**
 * Adaptado de «Shimmer Text» de Kokonut UI (MIT, © Dorian Baffier, https://kokonutui.com): un brillo recorre el texto
 * mientras se espera. Usa los colores de la app y se queda quieto con «reducir movimiento». Con CSS y no con motion: es lo
 * primero que se pinta («Preparando tu cuenta…») y motion no debe ir en el paquete inicial.
 */
import { cn } from "../utilidades/cn";

export function TextoBrillo({ texto, className }: { texto: string; className?: string }) {
  return (
    <p className={cn("texto-brillo bg-[length:200%_100%] bg-linear-to-r from-tinta via-gris to-tinta bg-clip-text font-bold text-transparent", className)}>
      {texto}
    </p>
  );
}
