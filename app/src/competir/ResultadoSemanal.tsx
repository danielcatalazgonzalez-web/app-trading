import { CalendarClock } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { ClasificacionSemanal } from "../api/tipos";
import { BotonEnlace } from "../componentes/Boton";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { CambioPuntos } from "../rangos/CambioPuntos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { type FilaConAzar, TablaConAzar } from "./TablaConAzar";
import { formatearDiferenciaR, formatearRCompeticion, nombreSemana, porcentaje } from "./formato";

/**
 * El resultado de un torneo semanal ya cerrado (spec del hito 9, §7.2): tu puesto, tus R, tus aciertos y los puntos de
 * rango que te dio; la clasificación con el azar y las medallas; y la revisión de los 20 con lo que hizo la gente.
 */
export function ResultadoSemanal() {
  const { semana = "" } = useParams();
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const [datos, setDatos] = useState<ClasificacionSemanal | "cargando" | "abierto" | "sin_torneo" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setDatos("cargando");
    cliente.clasificacionSemanal(semana).then((d) => vivo && setDatos(d))
      .catch((e) => vivo && setDatos(e instanceof ErrorApi && e.estado === 404 ? (e.codigo === "sin_semanal" ? "sin_torneo" : "abierto") : "error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, semana, intento]);

  const encabezado = <p className="etiqueta">{T.semanal.titulo} · {nombreSemana(semana)}</p>;
  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{encabezado}<BloqueoInvitado motivo={T.candados.competir} texto={T.candados.competir} /></section>;
  if (datos === "cargando") return <Cargando etiqueta={T.semanal.cargando} />;
  if (datos === "error") return <ErrorVista mensaje={T.semanal.error} onReintentar={() => setIntento((i) => i + 1)} />;
  if (datos === "abierto") return <Vacio icono={CalendarClock} titulo={T.semanal.titulo} texto={T.semanal.sinCerrar} />;
  if (datos === "sin_torneo") return <Vacio icono={CalendarClock} titulo={T.semanal.titulo} texto={T.semanal.sinSemana} />;

  const { tu, azar, total } = datos;
  const filas: FilaConAzar[] = datos.filas.map((f) => ({
    puesto: f.puesto, nombre: f.apodo ?? T.rankings.cuentaBorrada, perfil: f.apodo, apagado: f.apodo === null, cifra: f.cifra, medalla: f.medalla,
    tu: tu !== null && tu.puesto === f.puesto,
  }));
  const gente = new Map(datos.setups.map((s) => [s.setup, s]));
  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <header className="flex flex-col gap-1">
        {encabezado}
        {tu ? (
          <>
            <h1 className="font-titular text-5xl leading-none">{tu.puesto !== null ? T.semanal.puesto(tu.puesto, total) : T.semanal.sinPuesto}</h1>
            <p className="cifras text-lg">{formatearRCompeticion(tu.cifra)} · {T.semanal.aciertos(tu.buenas, tu.decisiones.length)}</p>
            {tu.puntos !== null && <p className="flex items-center gap-2 text-sm text-tinta-2">{T.semanal.puntosRango} <CambioPuntos puntos={tu.puntos} /></p>}
            <p className="text-sm text-tinta-2">{tu.cifra > azar ? T.semanal.leGanaste(formatearDiferenciaR(tu.cifra - azar)) : T.semanal.noLeGanaste}</p>
          </>
        ) : <h1 className="font-titular text-4xl">{T.semanal.noJugaste}</h1>}
      </header>
      <section aria-labelledby="clasificacion-semanal" className="flex flex-col gap-2">
        <h2 id="clasificacion-semanal" className="etiqueta">{T.semanal.clasificacion}</h2>
        {filas.length === 0 ? <p className="text-tinta-2">{T.semanal.vacia}</p> : <TablaConAzar filas={filas} azar={azar} etiqueta={T.semanal.clasificacion} />}
      </section>
      {tu && (
        <section aria-labelledby="revision-semanal" className="flex flex-col gap-2">
          <h2 id="revision-semanal" className="etiqueta">{T.semanal.revision}</h2>
          <ol aria-label={T.semanal.revision} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
            {tu.decisiones.map((d, i) => {
              const g = gente.get(d.setup);
              const total = g ? g.compras + g.ventas + g.noOperar : 0;
              const contenido = (
                <>
                  <span className="flex flex-col gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-gris">{T.revision.setup(i + 1)}</span>
                      <span className={cn("font-bold", d.decision === null && "font-normal italic text-gris")}>
                        {d.decision === null ? T.semanal.sinContestar : T.decisiones[d.decision] ?? d.decision}
                      </span>
                    </span>
                    {total > 0 && g && (
                      <span className="cifras text-xs text-gris">
                        {T.semanal.gente(porcentaje(g.compras, total), porcentaje(g.ventas, total), porcentaje(g.noOperar, total))}
                      </span>
                    )}
                  </span>
                  <span className={cn("cifras shrink-0 font-bold", d.r > 0 ? "text-sube" : d.r < 0 ? "text-baja" : "text-gris")}>{formatearRCompeticion(d.r)}</span>
                </>
              );
              const clase = "flex items-center justify-between gap-3 px-4 py-3 text-sm";
              return (
                <li key={d.setup}>
                  {d.decision === null ? <div className={clase}>{contenido}</div>
                    : <Link to={`/competir/semanal/${semana}/${d.setup}`} className={cn(clase, "hover:bg-hundido")}>{contenido}</Link>}
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {datos.anterior && <BotonEnlace to={`/competir/semanal/${datos.anterior}`} variante="secundario" className="self-start">{T.semanal.anterior}</BotonEnlace>}
    </section>
  );
}
