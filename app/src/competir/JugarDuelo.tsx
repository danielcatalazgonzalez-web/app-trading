import { useCallback } from "react";
import { useNavigate, useParams } from "react-router";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";
import { JugarOculto } from "./JugarOculto";

/** Jugar un duelo (spec del hito 9, §8): sus 10 setups sin ver nada; quien llega sin aceptarlo, lo acepta al empezar. */
export function JugarDuelo() {
  const { codigo = "" } = useParams();
  const cliente = useCliente();
  const navegar = useNavigate();
  const cargar = useCallback(async () => {
    const v = await cliente.duelo(codigo);
    return v.tuSesion ?? (await cliente.aceptarDuelo(codigo)).tuSesion!;
  }, [cliente, codigo]);
  const acabar = useCallback(() => navegar(`/duelo/${codigo}`, { replace: true }), [navegar, codigo]);
  return <JugarOculto titulo={T.duelo.tituloUno} cabecera={T.duelo.cabecera} cargar={cargar} alAcabar={acabar} salir={`/duelo/${codigo}`} />;
}
