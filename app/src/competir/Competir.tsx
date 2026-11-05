import { Link } from "react-router";
import { useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { TarjetaCompetitivo } from "../fondeo/TarjetaCompetitivo";
import { TarjetaRango } from "../rangos/TarjetaRango";
import { T } from "../textos";
import { TarjetaMedallas } from "./Medallas";
import { TarjetaDuelos } from "./TarjetaDuelos";
import { TarjetaSemanal } from "./TarjetaSemanal";

/**
 * La pestaña Competir (spec del hito 9, §11): una tarjeta por cosa, cada una con lo suyo (el torneo semanal, tu rango,
 * el Competitivo y los duelos). El invitado ve el candado de siempre (a un duelo llega por su enlace).
 */
export function Competir() {
  const { estado: cuenta } = useCuenta();
  const titulo = <h1 className="font-titular text-4xl">{T.competir.titulo}</h1>;
  if (cuenta.anonimo) {
    return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado motivo={T.candados.competir} texto={T.competir.invitado} /></section>;
  }
  return (
    <section className="pagina flex flex-col gap-4 py-6">
      {titulo}
      <TarjetaSemanal />
      <TarjetaRango />
      <TarjetaCompetitivo />
      <TarjetaDuelos />
      <TarjetaMedallas />
      <Link to="/legal/competiciones" className="self-start text-sm font-bold text-gris underline underline-offset-2 hover:text-tinta">{T.legal.bases}</Link>
    </section>
  );
}
