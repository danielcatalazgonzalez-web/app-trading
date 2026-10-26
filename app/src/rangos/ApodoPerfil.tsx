import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";

/** En Perfil: tu apodo (que abre tu perfil público) o «Elige tu apodo», que lleva a Ajustes. */
export function ApodoPerfil() {
  const cliente = useCliente();
  const [apodo, setApodo] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    cliente.privacidad().then((p) => vivo && setApodo(p.apodo)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente]);

  if (apodo === undefined) return null;
  return apodo === null
    ? <Link to="/ajustes" className="self-start text-sm font-bold underline">{T.apodo.elige}</Link>
    : <Link to={`/jugador/${encodeURIComponent(apodo)}`} className="self-start text-sm text-tinta-2 underline">@{apodo}</Link>;
}
