import { ChevronRight, Flame } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { Boton } from "../componentes/Boton";
import { Candado, IconoCandado } from "../componentes/Candado";
import { BorrarCuenta } from "../cuenta/BorrarCuenta";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { hoyLocal } from "../diario/fecha";
import { quedanInvitado } from "../cuenta/invitado";
import { useRegistro } from "../cuenta/registro-contexto";
import { ApodoPerfil } from "../rangos/ApodoPerfil";
import { TarjetaRango } from "../rangos/TarjetaRango";
import { MisMedallas } from "../competir/Medallas";
import { T } from "../textos";

function Fila({ a, children, candado }: { a: string; children: ReactNode; candado?: string }) {
  const enlace = (
    <Link to={a} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-hundido">
      <span className="flex items-center gap-2">{children}{candado && <IconoCandado />}</span>
      <ChevronRight size={18} aria-hidden="true" className="text-gris" />
    </Link>
  );
  return <li>{candado ? <Candado motivo={candado}>{enlace}</Candado> : enlace}</li>;
}

/** Tu cuenta (o el aviso de invitado), progreso, historiales (con la racha del reto diario), ajustes, legal y salir. */
export function Perfil() {
  const { estado, cerrarSesion } = useCuenta();
  const { abrir } = useRegistro();
  const cliente = useCliente();
  const invitado = estado.anonimo;
  const [racha, setRacha] = useState(0);
  useEffect(() => {   // la racha del reto diario, en su fila (si no llega, la fila sale sin ella)
    let vivo = true;
    cliente.diario(hoyLocal()).then((e) => vivo && setRacha(e.racha)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente]);

  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <h1 className="font-titular text-4xl">{T.perfil.titulo}</h1>
      <div className="flex flex-col gap-3 rounded-2xl border border-linea bg-papel p-5">
        <p className="etiqueta">{invitado ? T.perfil.invitado : T.perfil.tuCuenta}</p>
        {invitado ? (
          <>
            <p className="text-tinta-2">{T.invitado.quedan(quedanInvitado(estado.respondidos))}</p>
            <Boton variante="principal" className="self-start" onClick={() => abrir("crear")}>{T.invitado.crearCuenta}</Boton>
          </>
        ) : (
          <>
            <p className="text-lg font-bold wrap-anywhere">{estado.email ?? estado.nombre}</p>   {/* un dato, no un titular: en Archivo (Title pequeño) */}
            <ApodoPerfil />
          </>
        )}
      </div>
      <TarjetaRango />
      <MisMedallas />
      <ul className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
        <Fila a="/progreso" candado={invitado ? T.perfil.motivoProgreso : undefined}>{T.perfil.progreso}</Fila>
        <Fila a="/examenes" candado={invitado ? T.perfil.motivoHistorial : undefined}>{T.perfil.historial}</Fila>
        <Fila a="/fondeos" candado={invitado ? T.perfil.motivoRetos : undefined}>{T.perfil.retos}</Fila>
        <Fila a="/diarios">
          {T.diario.historialTitulo}
          {racha > 0 && (
            <span className="flex items-center gap-1 text-sm text-tinta-2">
              <Flame aria-hidden size={16} className="text-aviso" /><span>{T.diario.racha(racha)}</span>
            </span>
          )}
        </Fila>
        <Fila a="/ajustes">{T.comun.ajustes}</Fila>
        <Fila a="/legal">{T.comun.legal}</Fila>
      </ul>
      <div className="flex flex-wrap gap-2">
        {!invitado && <Boton variante="secundario" onClick={() => void cerrarSesion()}>{T.perfil.cerrarSesion}</Boton>}
        {/* el invitado que borrara empezaría otra cuenta con 20 setups de prueba: solo para quien tiene cuenta */}
        {!invitado && <BorrarCuenta />}
      </div>
    </section>
  );
}
