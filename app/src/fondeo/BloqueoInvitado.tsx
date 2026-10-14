import { Boton } from "../componentes/Boton";
import { IconoCandado } from "../componentes/Candado";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";

/**
 * Lo que es solo para registrados (el reto; también el historial de exámenes y el progreso): el invitado ve el
 * candado y el registro en vez de la pantalla, la misma tarjeta en todas. Por defecto, con los textos del reto.
 */
export function BloqueoInvitado({ texto = T.fondeo.tarjetaTexto, motivo = T.candados.fondeo }: { texto?: string; motivo?: string }) {
  const { abrir } = useRegistro();
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-linea bg-papel p-5">
      <p className="flex items-center gap-2 font-bold"><IconoCandado />{T.invitado.desbloquear}</p>
      <p className="text-sm text-tinta-2">{texto}</p>
      <Boton variante="principal" onClick={() => abrir("crear", motivo)}>{T.invitado.crearCuenta}</Boton>
    </div>
  );
}
