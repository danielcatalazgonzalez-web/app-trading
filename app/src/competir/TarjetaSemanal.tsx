import { Flag } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { EstadoSemanal } from "../api/tipos";
import { BotonEnlace } from "../componentes/Boton";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { alGuardarApodo } from "../rangos/apodoGuardado";
import { DialogoApodo } from "../rangos/DialogoApodo";
import { T } from "../textos";
import { formatearQueda } from "./formato";

const SETUPS = 20;

/**
 * El torneo semanal en Competir y en Inicio (spec del hito 9, §11): cuánto falta para el cierre, cuántos juegan, tu
 * progreso y «Empezar» o «Seguir»; con la semana anterior jugada, tu puesto. Solo registrados; mientras carga o si
 * falla, no ocupa sitio.
 */
export function TarjetaSemanal() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const [estado, setEstado] = useState<EstadoSemanal | "sin_torneo" | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.semanal().then((e) => vivo && setEstado(e))
      .catch((e) => vivo && e instanceof ErrorApi && e.codigo === "sin_semanal" && setEstado("sin_torneo"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  // el apodo guardado en otra tarjeta de la pantalla (los duelos, en Competir): el torneo se pide otra vez, como al
  // guardarlo aquí, y sale «Empezar» sin tocar el aviso (revisión final)
  useEffect(() => alGuardarApodo(() => setIntento((i) => i + 1)), []);

  if (cuenta.anonimo || !estado) return null;
  return (
    <section aria-labelledby="tarjeta-semanal" className="flex gap-4 rounded-2xl border border-linea bg-papel p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <Flag aria-hidden className="size-5 text-tinta" />
      </span>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <h2 id="tarjeta-semanal" className="font-titular text-2xl leading-none">{T.semanal.titulo}</h2>
        {estado === "sin_torneo" ? <p className="text-sm text-tinta-2">{T.semanal.sinTorneo}</p>
          : <Contenido e={estado} onApodo={() => setIntento((i) => i + 1)} />}
      </div>
    </section>
  );
}

function Contenido({ e, onApodo }: { e: EstadoSemanal; onApodo: () => void }) {
  const hechos = e.tuyo?.contestados ?? 0;
  return (
    <>
      <p className="text-sm text-tinta-2">{T.semanal.cierra(formatearQueda(e.cierra))}</p>
      <p className="text-sm text-tinta-2">{T.semanal.juegan(e.participantes, e.terminados)}</p>
      {/* el apodo, aquí mismo: al guardarlo, el torneo se pide otra vez y queda listo para empezar (arreglo 7) */}
      {e.bloqueo === "sin_apodo" && (
        <DialogoApodo titulo={T.semanal.sinApodo} onGuardado={onApodo}
          disparador={<button type="button" className="text-left text-sm underline">{T.semanal.sinApodo}</button>} />
      )}
      {e.bloqueo === "oculto" && <p className="text-sm text-tinta-2">{T.semanal.oculto}</p>}
      {!e.bloqueo && (hechos >= SETUPS ? <p className="text-sm font-bold">{T.semanal.terminado}</p> : (
        <>
          {hechos > 0 && <p className="text-sm font-bold">{T.semanal.progreso(hechos, SETUPS)}</p>}
          <BotonEnlace to="/competir/semanal" variante="principal" className="mt-2">{hechos > 0 ? T.semanal.seguir : T.semanal.empezar}</BotonEnlace>
        </>
      ))}
      {e.anterior && (
        <Link to={`/competir/semanal/${e.anterior.semana}`} className="mt-1 text-sm underline">
          {e.anterior.puesto !== null ? T.semanal.semanaPasada(e.anterior.puesto, e.anterior.total) : T.semanal.semanaPasadaSinPuesto}
        </Link>
      )}
    </>
  );
}
