import { Boton } from "../componentes/Boton";
import { IconoCandado } from "../componentes/Candado";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";

/** El reto es solo para registrados: el invitado ve el candado y el registro en vez de la pantalla. */
export function BloqueoInvitado() {
  const { abrir } = useRegistro();
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-linea bg-papel p-5">
      <p className="flex items-center gap-2 font-bold"><IconoCandado />{T.invitado.desbloquear}</p>
      <p className="text-sm text-tinta-2">{T.fondeo.tarjetaTexto}</p>
      <Boton variante="principal" onClick={() => abrir("crear", T.candados.fondeo)}>{T.invitado.crearCuenta}</Boton>
    </div>
  );
}
