/**
 * Adaptado de «Shimmer Text» de Kokonut UI (MIT, © Dorian Baffier, https://kokonutui.com): un brillo recorre el texto
 * mientras se espera. Usa los colores de la app y se queda quieto con «reducir movimiento».
 */
import { motion, useReducedMotion } from "motion/react";
import { cn } from "../utilidades/cn";

export function TextoBrillo({ texto, className }: { texto: string; className?: string }) {
  const reducir = useReducedMotion();
  return (
    <motion.p
      className={cn("bg-[length:200%_100%] bg-linear-to-r from-tinta via-gris to-tinta bg-clip-text font-bold text-transparent", className)}
      animate={reducir ? undefined : { backgroundPosition: ["200% center", "-200% center"] }}
      transition={{ duration: 2.5, ease: "linear", repeat: Number.POSITIVE_INFINITY }}>
      {texto}
    </motion.p>
  );
}
