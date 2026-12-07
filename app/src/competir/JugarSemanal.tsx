import { CalendarX, Flag, WifiOff } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ErrorApi } from "../api/cliente";
import type { EstadoSemanal } from "../api/tipos";
import { Boton, BotonEnlace } from "../componentes/Boton";
import { Cargando, Vacio } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { DialogoApodo } from "../rangos/DialogoApodo";
import { T } from "../textos";
import { JugarOculto } from "./JugarOculto";
import { ultimoMinuto } from "./formato";

type Fase = "cargando" | "aviso" | "jugar" | "fin" | "bloqueo" | "sin_torneo" | "error";

/**
 * Jugar el torneo semanal (spec del hito 9, §7.1): antes del primero, el aviso de que te comprometes a los 20; luego,
 * los setups sin ver nada del resultado; al acabar, que los resultados salen el lunes.
 */
export function JugarSemanal() {
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const [fase, setFase] = useState<Fase>("cargando");
  const [estado, setEstado] = useState<EstadoSemanal | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setFase("cargando");
    cliente.semanal().then((e) => {
      if (!vivo) return;
      setEstado(e);
      const hechos = e.tuyo?.contestados ?? 0;
      setFase(e.bloqueo ? "bloqueo" : hechos === 0 ? "aviso" : "jugar");
    }).catch((e) => vivo && setFase(e instanceof ErrorApi && e.codigo === "sin_semanal" ? "sin_torneo" : "error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  const cargar = useCallback(() => cliente.empezarSemanal(), [cliente]);
  const acabar = useCallback(() => setFase("fin"), []);

  const titulo = <h1 className="font-titular text-4xl">{T.semanal.titulo}</h1>;
  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado motivo={T.candados.competir} texto={T.competir.invitado} /></section>;
  if (fase === "cargando") return <Cargando etiqueta={T.semanal.cargando} />;
  if (fase === "error") {
    return <Vacio icono={WifiOff} titulo={T.semanal.titulo} texto={T.semanal.error}
      accion={<Boton variante="tinta" onClick={() => setIntento((i) => i + 1)}>{T.comun.reintentar}</Boton>} />;
  }
  if (fase === "sin_torneo") return <Vacio icono={CalendarX} titulo={T.semanal.titulo} texto={T.semanal.sinTorneo} />;
  if (fase === "bloqueo") {
    if (estado?.bloqueo === "oculto") {
      return <Vacio icono={Flag} titulo={T.semanal.titulo} texto={T.semanal.oculto}
        accion={<BotonEnlace to="/ajustes" variante="tinta">{T.semanal.irAjustes}</BotonEnlace>} />;
    }
    // sin apodo, se elige aquí mismo (arreglo 7); al guardarlo, el torneo se pide otra vez: sin otro bloqueo, sigue al aviso
    return <Vacio icono={Flag} titulo={T.semanal.titulo} texto={T.semanal.sinApodo}
      accion={<DialogoApodo titulo={T.apodo.elige} onGuardado={() => setIntento((i) => i + 1)}
        disparador={<Boton variante="tinta">{T.apodo.elige}</Boton>} />} />;
  }
  if (fase === "fin") {
    return <Vacio icono={Flag} titulo={T.semanal.titulo} texto={T.semanal.terminado}
      accion={<BotonEnlace to="/competir" variante="tinta">{T.semanal.volver}</BotonEnlace>} />;
  }
  if (fase === "aviso") {
    return (
      <section className="pagina flex flex-col gap-4 py-6">
        {titulo}
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-linea bg-papel p-5">
          <h2 className="font-titular text-2xl leading-none">{T.semanal.avisoTitulo}</h2>
          <p className="text-sm text-tinta-2">{T.semanal.aviso(estado ? ultimoMinuto(estado.cierra) : "")}</p>
          <Boton variante="principal" onClick={() => setFase("jugar")}>{T.semanal.empezarTorneo}</Boton>
        </div>
      </section>
    );
  }
  return <JugarOculto titulo={T.semanal.titulo} cabecera={T.semanal.cabecera} cargar={cargar} alAcabar={acabar} salir="/competir" />;
}
