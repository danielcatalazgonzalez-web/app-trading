import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { T } from "../textos";
import { Boton } from "./Boton";

const bloque = "animate-pulse rounded-lg bg-hundido";

/** Siluetas grises con la forma del contenido mientras carga (una lista, con el ancho de la pantalla que va a llegar). */
export function Cargando({ etiqueta, forma = "lista" }: { etiqueta: string; forma?: "lista" | "ejercicio" }) {
  return (
    <div role="status" aria-label={etiqueta} className={`flex flex-col gap-3 py-4 ${forma === "lista" ? "pagina" : ""}`}>
      <div className={`${bloque} h-5 w-1/2`} />
      <div className={`${bloque} h-3 w-3/4`} />
      {forma === "ejercicio" ? (
        <>
          <div className={`${bloque} h-72`} />
          <div className="grid grid-cols-2 gap-3"><div className={`${bloque} h-40`} /><div className={`${bloque} h-40`} /></div>
        </>
      ) : (
        <><div className={`${bloque} h-16`} /><div className={`${bloque} h-16`} /><div className={`${bloque} h-16`} /></>
      )}
    </div>
  );
}

/** Estado vacío: una invitación a hacer algo, no una disculpa. */
export function Vacio({ icono: Icono, titulo, texto, accion }: { icono: LucideIcon; titulo: string; texto: string; accion?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <Icono size={28} className="text-gris" aria-hidden="true" />
      <h2 className="font-titular text-2xl">{titulo}</h2>
      <p className="max-w-sm text-sm text-tinta-2">{texto}</p>
      {accion}
    </div>
  );
}

export function ErrorVista({ titulo, mensaje, onReintentar }: { titulo?: string; mensaje: string; onReintentar: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
      {titulo && <h2 className="font-titular text-2xl">{titulo}</h2>}
      <p className="max-w-sm text-sm text-tinta-2">{mensaje}</p>
      <Boton variante="tinta" onClick={onReintentar}>{T.comun.reintentar}</Boton>
    </div>
  );
}
