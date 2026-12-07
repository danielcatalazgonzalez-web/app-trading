import { ESTRATEGIAS, type IdEstrategia, type RevisionExamen, type SetupAntes, rDe } from "@app/nucleo";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import type { Decision, Nivel, ResultadoSetup } from "../api/tipos";
import { BotonEnlace } from "../componentes/Boton";
import { DatosSetup } from "../componentes/DatosSetup";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { usePreferencias, useSinAnimarResultado } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { explicar } from "../explicacion";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { etiquetaRiesgo } from "../fondeo/formato";
import { aResultadoSetup, dolaresPorR } from "../fondeo/resultado";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { eurosDeDistancia } from "../lotes";
import { costeSpreadR, ladoDelResultado, vistaResultado } from "../resultado";
import { T } from "../textos";

type Fila = RevisionExamen["setups"][number] & { riesgo?: number | null; cambio?: number };
interface Datos { nivel: Nivel; setups: Fila[]; antes: SetupAntes; resultado: ResultadoSetup }

/**
 * Un setup del examen, del reto de fondeo o del reto diario, en modo lectura y con la misma cara que al jugarlo: la tarjeta del setup,
 * sus gráficos con el «después» animado, el resultado y la explicación; debajo, el anterior y el siguiente. El examen,
 * en euros con 1 lote como el ejercicio; el reto, como al jugarlo: el setup y el resultado en los $ de su riesgo (sin
 * entrar, en R), con el «después» recortado y solo con el lado de la estrategia (nivel 1). El reto diario, como el
 * ejercicio en euros con 1 lote; su «después», recortado como el del fondeo (`id` es la fecha del reto).
 */
export function Repaso({ de = "examen" }: { de?: "examen" | "fondeo" | "diario" | "semanal" | "duelo" }) {
  const { id = "", setup = "" } = useParams();
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const { preferencias } = usePreferencias();
  const bloqueado = de === "fondeo" && cuenta.anonimo;   // el reto es solo para registrados
  const sinAnimar = useSinAnimarResultado();
  const [datos, setDatos] = useState<Datos | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (bloqueado) return;
    let vivo = true;
    setDatos("cargando");
    const cargar: Promise<Datos> = de === "fondeo"
      ? Promise.all([cliente.finalReto(id), cliente.antes(id, setup), cliente.resultadoReto(id, setup)])
        .then(([final, antes, resultado]) => ({ nivel: 1, setups: final.revision.setups, antes, resultado: aResultadoSetup(resultado) }))
      : de === "semanal"   // `id` es la semana: la sesión sale de tu fila de la clasificación
      ? cliente.clasificacionSemanal(id).then(async (c): Promise<Datos> => {
          if (!c.tu) throw new Error("No jugaste este torneo");
          const [antes, resultado] = await Promise.all([cliente.antes(c.tu.sesion, setup), cliente.resultado(c.tu.sesion, setup)]);
          const setups = c.tu.decisiones.filter((d) => d.decision !== null).map((d) => ({ setup: d.setup, decision: d.decision!, r: d.r, acierto: d.acierto }));
          return { nivel: 2, setups, antes, resultado };
        })
      : de === "duelo"   // `id` es el código del duelo: tu sesión y tus decisiones salen de su resultado
      ? cliente.duelo(id).then(async (v): Promise<Datos> => {
          if (!v.tuSesion || !v.resultado) throw new Error("El duelo aún no ha terminado");
          const [antes, resultado] = await Promise.all([cliente.antes(v.tuSesion.sesion, setup), cliente.resultado(v.tuSesion.sesion, setup)]);
          // sin los que no enseñan su R: aún los tienes por jugar en otro sitio (auditoría del 2026-11-04, §3.2.2)
          const setups = v.resultado.setups.flatMap((s) => s.tu !== null && s.rCompra !== null && s.rVenta !== null
            ? [{ setup: s.setup, decision: s.tu, r: rDe(s.tu, s.rCompra, s.rVenta), acierto: null }] : []);
          return { nivel: 2, setups, antes, resultado };
        })
      : de === "diario"
      ? cliente.resultadoDiario(id).then(async (r): Promise<Datos> => {
          const [antes, resultado] = await Promise.all([cliente.antes(r.sesion, setup), cliente.resultadoReto(r.sesion, setup)]);
          const setups = r.setups.map((f) => ({ setup: f.setup, decision: f.decision, r: f.r, acierto: f.casilla === "duda" ? null : f.casilla === "acierto" }));
          return { nivel: 1, setups, antes, resultado: aResultadoSetup(resultado) };
        })
      : Promise.all([cliente.revision(id), cliente.antes(id, setup), cliente.resultado(id, setup)])
        .then(([rev, antes, resultado]) => ({ nivel: rev.nivel, setups: rev.setups, antes, resultado }));
    cargar.then((d) => vivo && setDatos(d)).catch(() => vivo && setDatos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, bloqueado, de, id, setup, intento]);

  if (bloqueado) return <section className="pagina flex flex-col gap-6 py-6"><BloqueoInvitado /></section>;

  if (datos === "cargando") return <Cargando forma="ejercicio" etiqueta={T.repaso.cargando} />;
  if (datos === "error") return <ErrorVista mensaje={T.repaso.error} onReintentar={() => setIntento((i) => i + 1)} />;
  const { nivel, setups, antes, resultado } = datos;
  const indice = setups.findIndex((s) => s.setup === setup);
  const fila = setups[indice];
  const decision = (fila?.decision ?? "dudo") as Decision;
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia];
  const euros = de !== "fondeo";   // el examen y el reto diario, como el ejercicio: en euros con 1 lote
  // en el reto, 1 R en $ sale del cambio del saldo (con r = 0 no se sabe: la tarjeta del setup, en R)
  const dolares = !euros && fila?.riesgo != null && fila.r ? dolaresPorR(fila.cambio ?? 0, fila.r) : null;
  const dineroPorR = euros ? eurosDeDistancia(antes.activo, antes.stop) : fila?.riesgo != null ? dolares ?? 0 : null;
  // ya resuelto, el spread exacto: la tarjeta del setup cuadra con el que incluye el resultado (null: la estimación)
  const spreadR = costeSpreadR(antes, resultado);
  const vista = vistaResultado(nivel, decision, resultado, dineroPorR, spreadR);
  const base = de === "examen" ? `/examenes/${id}` : de === "fondeo" ? `/fondeo/${id}` : de === "semanal" ? `/competir/semanal/${id}`
    : de === "duelo" ? `/duelo/${id}` : `/diario/${id}`;
  const anterior = indice > 0 ? setups[indice - 1] : null;
  const siguiente = indice >= 0 && indice < setups.length - 1 ? setups[indice + 1] : null;
  return (
    <section className="flex flex-col gap-4 py-4">
      <p className="text-sm text-gris">
        {indice >= 0 && <>{T.revision.setup(indice + 1)} · </>}{T.decisiones[decision] ?? decision}
        {fila?.riesgo != null && <> · {etiquetaRiesgo(fila.riesgo)}</>}
      </p>
      <DatosSetup antes={antes} nivel={nivel} zona={preferencias.zonaHoraria} euros={euros} dolaresPorR={dolares} spreadR={spreadR} />
      <PanelGraficos antes={antes} nivel={nivel} resultado={resultado} lado={ladoDelResultado(nivel, decision, resultado)}
        animar={!sinAnimar} saltar={0} indicadores={estrategia?.grafico ?? []} />
      <TarjetaResultado vista={vista} explicacion={explicar(antes, resultado.direccion)} moneda={euros ? "€" : "$"} puntos={resultado.puntos ?? null} />
      {(anterior || siguiente) && (
        <nav aria-label={T.repaso.otros} className="flex flex-wrap justify-between gap-2">
          {anterior ? <BotonEnlace to={`${base}/${anterior.setup}`} variante="secundario">{T.repaso.anterior}</BotonEnlace> : <span />}
          {siguiente && <BotonEnlace to={`${base}/${siguiente.setup}`} variante="secundario">{T.repaso.siguiente}</BotonEnlace>}
        </nav>
      )}
    </section>
  );
}
