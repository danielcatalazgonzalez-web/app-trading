import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Privacidad } from "../api/tipos";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";
import { DialogoApodo } from "./DialogoApodo";

/** En Perfil: tu apodo (que abre tu perfil público) o «Elige tu apodo», que abre la ventanita para elegirlo aquí mismo. */
export function ApodoPerfil() {
  const cliente = useCliente();
  const [privacidad, setPrivacidad] = useState<Privacidad | null>(null);

  useEffect(() => {
    let vivo = true;
    cliente.privacidad().then((p) => vivo && setPrivacidad(p)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente]);

  if (!privacidad) return null;
  return privacidad.apodo === null
    ? <DialogoApodo titulo={T.apodo.elige} privacidad={privacidad} onGuardado={setPrivacidad}
        disparador={<button type="button" className="self-start text-left text-sm font-bold underline">{T.apodo.elige}</button>} />
    : <Link to={`/jugador/${encodeURIComponent(privacidad.apodo)}`} className="self-start text-sm text-tinta-2 underline">@{privacidad.apodo}</Link>;
}
