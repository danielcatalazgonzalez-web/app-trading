import { Check, CircleHelp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import type { CambioPuntuacion, RevisionConPosicion } from "../api/tipos";
import { CambioPuntos } from "../rangos/CambioPuntos";
import { useAvisoRango } from "../rangos/avisoRango";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Descargo } from "../componentes/Descargo";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { PuntosFuertes } from "../componentes/PuntosFuertes";
import { Veredicto } from "../componentes/Veredicto";
import { useCliente } from "../cuenta/Cuenta";
import { formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { idFila, useVolverAlSetup } from "./rutaAnterior";

const titulo = "etiqueta";

/** Revisión de un examen (spec del hito 5, §6): veredicto, números, posición, puntos fuertes y repaso. */
export function Revision() {
  const { id = "" } = useParams();
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const [estado, setEstado] = useState<{ fase: "cargando" } | { fase: "error" } | { fase: "lista"; rev: RevisionConPosicion }>({ fase: "cargando" });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setEstado({ fase: "cargando" });
    cliente.revision(id).then((rev) => vivo && setEstado({ fase: "lista", rev })).catch(() => vivo && setEstado({ fase: "error" }));
    return () => {
      vivo = false;
    };
  }, [cliente, id, intento]);
  useVolverAlSetup(`/examenes/${id}`, estado.fase === "lista");
  // al llegar del cierre, el cambio de rango que trajo (spec del hito 8, §4.6)
  const puntuacion = (useLocation().state as { puntuacion?: CambioPuntuacion | null } | null)?.puntuacion;
  useAvisoRango(`examen-${id}`, puntuacion, estado.fase === "lista");

  if (estado.fase === "cargando") return <Cargando etiqueta={T.revision.cargando} />;
  if (estado.fase === "error") return <ErrorVista mensaje={T.revision.error} onReintentar={() => setIntento((i) => i + 1)} />;
  const { rev } = estado;
  const nombres = catalogo.estado === "listo" ? Object.fromEntries(catalogo.resumen.activos.map((a) => [a.id, a.nombre])) : {};
  // los puntos de las respondidas más lo que restaron las que faltaban: es lo que cambia de verdad la puntuación
  // (auditoría del 2026-11-04, §6.3: antes salía solo lo primero, −150 de un cambio de −455)
  const puntos = rev.puntos ?? {};
  const deRespondidas = Object.values(puntos).reduce((a, b) => a + b, 0);
  const faltaban = rev.puntosSinRespuesta && rev.puntosSinRespuesta.setups > 0 ? rev.puntosSinRespuesta : null;
  const totalPuntos = Object.keys(puntos).length > 0 || faltaban ? deRespondidas + (faltaban?.puntos ?? 0) : null;

  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <h1 className="font-titular text-4xl">{T.revision.titulo}</h1>
      <Veredicto veredicto={rev.veredicto} />
      {!rev.completa && <p className="text-sm text-gris">{T.revision.incompleto(rev.respondidas, rev.tamano)}</p>}
      {totalPuntos !== null && (
        <p className="text-sm">
          {T.rangos.totalExamen}: <CambioPuntos puntos={totalPuntos} />
          {faltaban && <span className="text-tinta-2"> ({T.revision.desglosePuntos(deRespondidas, faltaban.puntos, faltaban.setups)})</span>}
        </p>
      )}

      <section aria-labelledby="numeros" className="flex flex-col gap-2">
        <h2 id="numeros" className={titulo}>{T.revision.numeros}</h2>
        <p className="text-sm text-tinta-2">
          {T.revision.decisiones(rev.veredicto.n)} · {T.revision.operaciones(rev.veredicto.operaciones)}
          {rev.rMedia !== null && <> · {T.revision.rMedia(formatearR(rev.rMedia))}</>}
        </p>
        {/* lo que sacó el azar con esos mismos setups: la R media menos la ventaja, exacto en los dos niveles
            (la ventaja es tu media menos la del azar sobre lo mismo; spec de nucleo/src/estadistica.ts) */}
        {rev.rMedia !== null && rev.veredicto.ventaja !== null && (
          <p className="text-sm text-tinta-2">{T.revision.azar(formatearR(rev.rMedia - rev.veredicto.ventaja))}</p>
        )}
        {rev.dudas && rev.dudas.total > 0 && <p className="text-sm text-tinta-2">{T.revision.dudas(rev.dudas.total, rev.dudas.ganaron, rev.dudas.perdieron)}</p>}
      </section>

      <section aria-labelledby="posicion" className="flex flex-col gap-2">
        <h2 id="posicion" className={titulo}>{T.revision.posicionTitulo}</h2>
        <p className="text-sm">{rev.posicion.percentil === null ? T.revision.sinPosicion : T.revision.posicion(rev.posicion.percentil, rev.tamano, rev.nivel)}</p>
      </section>

      <PuntosFuertes fuerte={rev.fuerte} debil={rev.debil} nombres={nombres} />

      <section aria-labelledby="repaso" className="flex flex-col gap-2">
        <h2 id="repaso" className={titulo}>{T.revision.repaso}</h2>
        <ul aria-label={T.revision.repaso} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {rev.setups.map((s, i) => {
            const Icono = s.acierto === null ? CircleHelp : s.acierto ? Check : X;
            return (
              <li key={s.setup} id={idFila(s.setup)}>
                <Link to={`/examenes/${rev.id}/${s.setup}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-hundido">
                  <span className="flex items-center gap-2">
                    <Icono size={16} aria-label={s.acierto === null ? T.revision.duda : s.acierto ? T.revision.acierto : T.revision.fallo}
                      className={cn(s.acierto === null ? "text-gris" : s.acierto ? "text-sube" : "text-baja")} />
                    {T.revision.setup(i + 1)} · {T.decisiones[s.decision] ?? s.decision}
                  </span>
                  <span className="flex items-center gap-3">
                    {puntos[s.setup] !== undefined && <CambioPuntos puntos={puntos[s.setup]} conUnidad className="text-xs" />}
                    <span className={cn("cifras", (s.r ?? 0) > 0 ? "text-sube" : (s.r ?? 0) < 0 ? "text-baja" : "text-gris")}>{s.r === null ? "—" : formatearR(s.r)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <Descargo />
    </section>
  );
}
