import { CORTES, rangoDe } from "@app/nucleo";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { RangoYo } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { usePreferencias } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { GraficaPuntuacion } from "./GraficaPuntuacion";
import { Insignias } from "./Insignias";
import { formatearPuntuacion, nombreDivision, nombreRango, nombreTemporada } from "./formato";
import { PuntoRango } from "./InsigniaRango";

const W = CORTES.a - CORTES.b;
const DIA_MS = 86_400_000;
/** La escalera: dónde empieza cada rango (Principiante, por debajo de Intermedio). */
const ESCALERA = [
  { nombre: T.rangos.leyenda, rango: null, desde: null },
  { nombre: T.rangos.nombres.maestro, rango: "maestro", desde: CORTES.a + 2 * W },
  { nombre: T.rangos.nombres.experto, rango: "experto", desde: CORTES.a + W },
  { nombre: T.rangos.nombres.avanzado, rango: "avanzado", desde: CORTES.a },
  { nombre: T.rangos.nombres.intermedio, rango: "intermedio", desde: CORTES.b },
  { nombre: T.rangos.nombres.principiante, rango: "principiante", desde: null },
] as const;

/**
 * «Tu rango» (spec del hito 8, §9): el rango, lo que falta para el siguiente corte, la gráfica, la escalera y la frase.
 * Sin ningún examen, que el rango sale de ellos y el botón que empieza uno (spec del 2026-10-29, §4.2).
 */
export function TuRango() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const { cambiar } = usePreferencias();
  const navegar = useNavigate();
  const [rango, setRango] = useState<RangoYo | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setRango("cargando");
    cliente.rango().then((r) => vivo && setRango(r)).catch(() => vivo && setRango("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  const titulo = <h1 className="font-titular text-4xl">{T.rangos.tuRango}</h1>;
  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado motivo={T.candados.rankings} texto={T.rangos.frase} /></section>;
  if (rango === "cargando") return <Cargando etiqueta={T.rangos.cargando} />;
  if (rango === "error") return <ErrorVista mensaje={T.rangos.error} onReintentar={() => setIntento((i) => i + 1)} />;

  const siguiente = rango.siguiente === null ? null : rangoDe(rango.siguiente);
  const quedan = Math.ceil((Date.parse(rango.temporada.cierra) - Date.now()) / DIA_MS);
  return (
    <section className="pagina flex flex-col gap-6 py-6">
      {titulo}
      <div className="flex flex-col gap-1">
        <p className="etiqueta">{T.rangos.temporada(nombreTemporada(rango.temporada.clave), quedan)}</p>
        <p className="font-titular text-5xl leading-none">{nombreRango(rango)}</p>
        {rango.calibrando === null ? (
          <>
            <p className="cifras text-lg text-tinta-2">{formatearPuntuacion(rango.puntuacion)}</p>
            <p className="text-sm text-tinta-2">
              {siguiente && rango.siguiente !== null
                ? T.rangos.falta(rango.siguiente - rango.puntuacion, nombreDivision(siguiente.rango, siguiente.division))
                : T.rangos.cima}
            </p>
          </>
        ) : rango.calibrando === 0 ? (
          <div className="mt-2 flex flex-col items-start gap-3">
            <p className="text-sm text-tinta-2">{T.rangos.sinExamen}</p>
            <Boton variante="principal" onClick={() => { cambiar({ modoSesion: "examen" }); navegar("/entrenar"); }}>{T.historial.hacer}</Boton>
          </div>
        ) : <p className="text-sm text-tinta-2">{T.rangos.calibrandoNota}</p>}
      </div>
      {rango.mejor && <p className="text-sm text-tinta-2">{T.rangos.mejor(nombreDivision(rango.mejor.rango, rango.mejor.division))}</p>}
      <GraficaPuntuacion puntos={rango.grafica} />
      <section aria-labelledby="escalera" className="flex flex-col gap-2">
        <h2 id="escalera" className="etiqueta">{T.rangos.escalera}</h2>
        <ol aria-labelledby="escalera" className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {ESCALERA.map((e) => {
            const actual = rango.calibrando === null && (rango.leyenda ? e.nombre === T.rangos.leyenda : e.nombre === T.rangos.nombres[rango.rango]);
            return (
              <li key={e.nombre} aria-current={actual ? "true" : undefined}
                className={cn("flex justify-between px-4 py-2.5 text-sm", actual && "bg-hundido font-bold")}>
                <span className="flex items-center gap-2.5">
                  {e.rango ? <PuntoRango rango={e.rango} /> : <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-tinta" />}
                  {e.nombre}
                </span>
                <span className="cifras text-gris">{e.desde === null ? "" : formatearPuntuacion(Math.ceil(e.desde))}</span>
              </li>
            );
          })}
        </ol>
      </section>
      <Insignias insignias={rango.insignias} />
      <p className="border-l-2 border-tinta pl-3 text-sm text-tinta-2">{T.rangos.frase}</p>
    </section>
  );
}
