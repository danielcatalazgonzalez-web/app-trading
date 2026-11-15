import { UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { PerfilPublico as Perfil } from "../api/tipos";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { useCliente } from "../cuenta/Cuenta";
import { textoMotivo } from "../fondeo/competitivo";
import { formatearDolares } from "../fondeo/formato";
import { UNIDAD, formatearNumero, formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { MIN_DECISIONES_ACIERTOS } from "@app/nucleo";
import { Medallas } from "../competir/Medallas";
import { GraficaPuntuacion } from "./GraficaPuntuacion";
import { Insignias } from "./Insignias";
import { formatearCifra } from "./Rankings";
import { formatearPuntuacion, nombreRango } from "./formato";
import { InsigniaRango } from "./InsigniaRango";

const pct = (v: number) => `${formatearNumero(v, 2)}${UNIDAD}%`;

/**
 * El perfil público (spec del hito 8, §7.2) en `/jugador/:apodo`: apodo, rango y la cifra de cada ranking en el que sale;
 * si la cuenta es pública, además su gráfica, sus aciertos del mes, sus retos de fondeo y su reto diario.
 */
export function PerfilPublico() {
  const { apodo = "" } = useParams();
  const cliente = useCliente();
  const [perfil, setPerfil] = useState<Perfil | "cargando" | "no_disponible" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setPerfil("cargando");
    cliente.perfil(apodo).then((p) => vivo && setPerfil(p))
      .catch((e) => vivo && setPerfil(e instanceof ErrorApi && e.estado === 404 ? "no_disponible" : "error"));
    return () => {
      vivo = false;
    };
  }, [cliente, apodo, intento]);

  if (perfil === "cargando") return <Cargando etiqueta={T.perfilPublico.cargando} />;
  if (perfil === "error") return <ErrorVista mensaje={T.perfilPublico.error} onReintentar={() => setIntento((i) => i + 1)} />;
  if (perfil === "no_disponible") {
    return <section className="pagina py-6"><Vacio icono={UserX} titulo={T.perfilPublico.noDisponible} texto={T.perfilPublico.noDisponibleTexto} /></section>;
  }
  const { publico } = perfil;
  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-titular text-4xl wrap-anywhere">{perfil.apodo}</h1>
        {perfil.rango.calibrando === null ? (
          <p className="flex flex-wrap items-center gap-2 text-lg">
            <InsigniaRango rango={perfil.rango.rango} division={perfil.rango.division} leyenda={perfil.rango.leyenda} />
            <span className="cifras text-tinta-2">{formatearPuntuacion(perfil.rango.puntuacion)}</span>
          </p>
        ) : <p className="text-lg">{nombreRango(perfil.rango)}</p>}
      </header>
      <section aria-labelledby="sus-rankings" className="flex flex-col gap-2">
        <h2 id="sus-rankings" className="etiqueta">{T.perfilPublico.rankings}</h2>
        {perfil.rankings.length === 0 ? <p className="text-sm text-tinta-2">{T.perfilPublico.sinRankings}</p> : (
          <ul aria-labelledby="sus-rankings" className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
            {perfil.rankings.map((r) => (
              <li key={r.tipo} className="flex justify-between gap-3 px-4 py-3 text-sm">
                <span className="font-bold">{T.rankings.pestanas[r.tipo]}</span>
                <span className="cifras">{T.perfilPublico.puesto(r.puesto, r.total)} · {formatearCifra(r.tipo, r.cifra)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Medallas medallas={perfil.medallas} etiqueta={T.perfilPublico.medallas} />
      <Insignias insignias={perfil.insignias} etiqueta={T.perfilPublico.insignias} />
      {publico && (
        <>
          <GraficaPuntuacion puntos={publico.grafica} titulo={T.perfilPublico.grafica} />
          {(publico.aciertosMes.pct !== null || publico.aciertosMes.decisiones > 0) && (
            <p className="text-sm"><span className="font-bold">{T.perfilPublico.aciertosMes}:</span>{" "}
              {publico.aciertosMes.pct !== null ? <span className="cifras">{formatearCifra("aciertos", publico.aciertosMes.pct)}</span>
                : <span className="text-tinta-2">{T.perfilPublico.decisiones(publico.aciertosMes.decisiones, MIN_DECISIONES_ACIERTOS)}</span>}</p>
          )}
          <section aria-labelledby="sus-fondeos" className="flex flex-col gap-2">
            <h2 id="sus-fondeos" className="etiqueta">{T.perfilPublico.fondeos}</h2>
            <ul aria-labelledby="sus-fondeos" className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
              {publico.fondeos.map((f, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                  <span className="font-bold">{f.modo === "torneo" ? T.torneo.distintivo : T.torneo.libre} · {formatearDolares(f.capital)}</span>
                  <span className={cn("cifras", (f.pct ?? 0) > 0 ? "text-sube" : (f.pct ?? 0) < 0 ? "text-baja" : "text-tinta")}>
                    {f.pct === null ? T.perfilPublico.abierto : `${formatearDolares(f.saldo)} · ${pct(f.pct)}`}
                    {f.motivo && <span className="ml-2 text-gris">{textoMotivo(f.modo, f.motivo)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="sus-diarios" className="flex flex-col gap-2">
            <h2 id="sus-diarios" className="etiqueta">{T.perfilPublico.diarios}</h2>
            <p className="text-sm text-tinta-2">{T.perfilPublico.racha(publico.racha.actual, publico.racha.maxima)}</p>
            <ul aria-labelledby="sus-diarios" className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
              {publico.diarios.map((d) => (
                <li key={d.fecha} className="flex justify-between gap-3 px-4 py-3 text-sm">
                  <span>{T.diario.filaHistorial(d.numero, d.fecha)}</span>
                  <span className="cifras">{formatearR(d.rTotal)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
