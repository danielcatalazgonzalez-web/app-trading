import { Check, CircleHelp, SearchX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { FinalReto as DatosFinal } from "../api/tipos";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { BotonEnlace } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { PuntosFuertes } from "../componentes/PuntosFuertes";
import { Veredicto } from "../componentes/Veredicto";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { formatearR } from "../graficos/formato";
import { nombreTemporada } from "../rangos/formato";
import { T } from "../textos";
import { idFila, useVolverAlSetup } from "../pantallas/rutaAnterior";
import { cn } from "../utilidades/cn";
import { BloqueoInvitado } from "./BloqueoInvitado";
import { CurvaSaldo } from "./CurvaSaldo";
import { formatearCaida, formatearPuntosCompetitivo, progresoCompetitivo, textoMotivo, textoNoClasificado } from "./competitivo";
import { etiquetaRiesgo, formatearDolares, formatearPct } from "./formato";
import { textoMes } from "./mes";

type Estado = { fase: "cargando" } | { fase: "error" } | { fase: "no_existe" } | { fase: "abierto"; ruta: string } | { fase: "lista"; final: DatosFinal };

/**
 * El final del reto (spec del hito 7, §9): superado o no y por qué, el mes revelado, lo que habrías ganado o perdido,
 * la curva del saldo y la revisión como la del examen, con el riesgo y los $ de cada setup. En el competitivo (spec del
 * hito 8, §17), en vez del mes y de lo que habrías ganado: los puntos, de dónde salen y el puesto (o por qué no clasificó).
 */
export function FinalReto() {
  const { id = "" } = useParams();
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const [estado, setEstado] = useState<Estado>({ fase: "cargando" });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setEstado({ fase: "cargando" });
    cliente.finalReto(id).then((final) => vivo && setEstado({ fase: "lista", final })).catch(async (e) => {
      if (!(e instanceof ErrorApi && e.estado === 404)) return vivo && setEstado({ fase: "error" });
      // 404: o sigue abierto (se juega, en su modo) o no es suyo / no existe
      const [libre, torneo] = await Promise.all([cliente.retoActual().catch(() => null), cliente.retoActual("torneo").catch(() => null)]);
      if (!vivo) return;
      if (libre?.id === id) setEstado({ fase: "abierto", ruta: "/fondeo/jugar" });
      else if (torneo?.id === id) setEstado({ fase: "abierto", ruta: "/fondeo/competitivo" });
      else setEstado({ fase: "no_existe" });
    });
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, id, intento]);
  useVolverAlSetup(`/fondeo/${id}`, estado.fase === "lista");

  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6"><BloqueoInvitado /></section>;
  if (estado.fase === "cargando") return <Cargando etiqueta={T.fondeo.cargando} />;
  if (estado.fase === "abierto") return <Navigate to={estado.ruta} replace />;
  if (estado.fase === "error") return <ErrorVista mensaje={T.fondeo.errorFinal} onReintentar={() => setIntento((i) => i + 1)} />;
  if (estado.fase === "no_existe") {
    return <Vacio icono={SearchX} titulo={T.fondeo.noExiste} texto={T.fondeo.noExisteTexto}
      accion={<BotonEnlace to="/fondeos" variante="secundario">{T.fondeo.historialTitulo}</BotonEnlace>} />;
  }
  const f = estado.final;
  const rev = f.revision;
  const nombres = catalogo.estado === "listo" ? Object.fromEntries(catalogo.resumen.activos.map((a) => [a.id, a.nombre])) : {};
  const cambio = f.saldo - f.capital;
  const t = f.modo === "torneo" ? f.torneo : undefined;

  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <header className="flex flex-col gap-2">
        {f.modo === "torneo" && f.temporada && (
          <p className="flex items-center gap-2 text-sm text-gris">
            <span className="rounded-full bg-tinta px-2 py-0.5 text-xs font-bold text-papel">{T.torneo.distintivo}</span>
            {T.torneo.temporada(nombreTemporada(f.temporada))}
          </p>
        )}
        <h1 className="font-titular text-5xl leading-none">
          {f.modo === "torneo" ? (f.estadoTorneo === "perdida" ? T.torneo.perdida
            : t ? T.torneo.puntos(formatearPuntosCompetitivo(t.puntos)) : formatearPct(f.pct))
            : f.motivo === "superado" ? T.fondeo.superado : T.fondeo.noSuperado}
        </h1>
        <p className="text-tinta-2">{textoMotivo(f.modo, f.motivo)}</p>
      </header>
      {t ? (
        <div className="flex flex-col gap-1">
          <p className="cifras text-lg">{T.torneo.rentabilidad(formatearPct(t.pct))} · {T.torneo.caida(formatearCaida(t.caida))}</p>
          <p className="cifras text-sm text-tinta-2">{progresoCompetitivo(t.dias, t.setups)}</p>
          {t.motivo === "no_clasificado" ? <p className="font-bold">{textoNoClasificado(t.dias, t.setups)}</p>
            : t.motivo !== "perdida" && t.puesto !== null && <p className="cifras font-bold">{T.torneo.puesto(t.puesto, t.total)}</p>}
        </div>
      ) : (
        <>
          {catalogo.estado !== "cargando" && <p className="font-bold">{textoMes(f.desde, f.hasta, f.activos.map((a) => nombres[a] ?? a))}</p>}
          <p className="cifras text-lg">{T.fondeo.habrias(cambio, formatearDolares(Math.abs(cambio)), formatearPct(f.pct))}</p>
        </>
      )}
      <CurvaSaldo capital={f.capital} curva={f.curva} objetivo={f.modo !== "torneo"} />

      <Veredicto veredicto={rev.veredicto} />
      <section aria-labelledby="numeros" className="flex flex-col gap-2">
        <h2 id="numeros" className="etiqueta">{T.revision.numeros}</h2>
        <p className="cifras text-sm text-tinta-2">
          {T.revision.decisiones(rev.veredicto.n)} · {T.revision.operaciones(rev.veredicto.operaciones)}
          {rev.rMedia !== null && <> · {T.revision.rMedia(formatearR(rev.rMedia))}</>}
        </p>
      </section>
      <PuntosFuertes fuerte={rev.fuerte} debil={rev.debil} nombres={nombres} />

      <section aria-labelledby="repaso" className="flex flex-col gap-2">
        <h2 id="repaso" className="etiqueta">{T.revision.repaso}</h2>
        <ul aria-label={T.revision.repaso} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {rev.setups.map((s, i) => {
            const Icono = s.acierto === null ? CircleHelp : s.acierto ? Check : X;
            return (
              <li key={s.setup} id={idFila(s.setup)}>
                <Link to={`/fondeo/${f.id}/${s.setup}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-hundido">
                  <span className="flex items-center gap-2">
                    <Icono size={16} aria-label={s.acierto === null ? T.revision.duda : s.acierto ? T.revision.acierto : T.revision.fallo}
                      className={cn(s.acierto === null ? "text-gris" : s.acierto ? "text-sube" : "text-baja")} />
                    {T.revision.setup(i + 1)} · {T.decisiones[s.decision] ?? s.decision}
                    {s.riesgo !== null && <span className="cifras text-gris">· {etiquetaRiesgo(s.riesgo)}</span>}
                  </span>
                  <span className="cifras flex gap-3">
                    <span className={cn((s.r ?? 0) > 0 ? "text-sube" : (s.r ?? 0) < 0 ? "text-baja" : "text-gris")}>{s.r === null ? "—" : formatearR(s.r)}</span>
                    <span className={cn(s.cambio > 0 ? "text-sube" : s.cambio < 0 ? "text-baja" : "text-gris")}>{formatearDolares(s.cambio, true)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="text-sm text-gris">{T.fondeo.aviso}</p>
      <Descargo />
    </section>
  );
}
