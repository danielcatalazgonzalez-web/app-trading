import { useEffect } from "react";
import { Link } from "react-router";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";
import { useCuenta } from "./Cuenta";
import { MAX_INVITADO, quedanInvitado } from "./invitado";

/**
 * Contador del invitado en la cabecera («14 de 20», que lleva a Perfil). Se pone al día cada vez que llega el
 * resultado de un setup (el servidor es quien cuenta).
 */
export function ContadorInvitado() {
  const { motor } = useMotor();
  const { estado, refrescar } = useCuenta();
  useEffect(() => {
    if (!estado.anonimo) return;
    // en el ejercicio no se monta (no hay barra): al volver puede haber respuestas nuevas que no ha oído
    void refrescar().catch(() => {});
    return motor.alLlegar(() => void refrescar().catch(() => {}));
  }, [motor, estado.anonimo, refrescar]);
  if (!estado.anonimo) return null;
  const quedan = quedanInvitado(estado.respondidos);
  return (
    <Link to="/perfil" aria-label={T.invitado.quedan(quedan)} className="cifras rounded-full bg-hundido px-2.5 py-1 text-xs text-tinta-2">
      {quedan} de {MAX_INVITADO}
    </Link>
  );
}
