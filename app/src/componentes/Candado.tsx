import { Lock } from "lucide-react";
import { type MouseEvent, type ReactElement, cloneElement, useId } from "react";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";

/**
 * Control bloqueado para el invitado: se ve, pero pulsarlo abre el registro en vez de hacer lo suyo. Lleva la
 * descripción «Regístrate gratis para desbloquear» (lectores de pantalla) y el motivo va al panel de registro.
 */
export function Candado({ motivo, activo = true, children }: { motivo: string; activo?: boolean; children: ReactElement<Record<string, unknown>> }) {
  const { abrir } = useRegistro();
  const id = useId();
  if (!activo) return children;
  return (
    <>
      {cloneElement(children, {
        "aria-describedby": id,
        "data-bloqueado": "",
        onClickCapture: (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          abrir("crear", motivo);
        },
      })}
      <span id={id} className="sr-only">{T.invitado.desbloquear}</span>
    </>
  );
}

export const IconoCandado = () => <Lock size={14} aria-hidden="true" className="shrink-0 text-gris" />;
