import { CALIBRACION, CORTES, rangoDe } from "@app/nucleo";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { DetalleTorneo, FilaRanking, Privacidad, RangoYo, Ranking, TipoRanking, TuFila } from "../api/tipos";
import { BarraProgreso } from "../componentes/BarraProgreso";
import { Boton } from "../componentes/Boton";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { clasifica, formatearCaida, formatearPuntosCompetitivo, progresoCompetitivo, textoNoClasificado } from "../fondeo/competitivo";
import { formatearPct } from "../fondeo/formato";
import { UNIDAD, formatearNumero } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { CampoApodo } from "./CampoApodo";
import { fechaCierre, formatearPuntuacion, nombreDivision } from "./formato";
import { InsigniaRango } from "./InsigniaRango";

const OFRECIDO = "apodo-ofrecido";

const TIPOS: TipoRanking[] = ["puntuacion", "torneo", "aciertos"];
const PERIODO: Record<TipoRanking, keyof typeof T.rankings.periodos> = { puntuacion: "temporada", torneo: "temporada", aciertos: "mes" };

/** La cifra de cada ranking: la puntuación, los puntos del competitivo (con signo) y el % de aciertos. */
export function formatearCifra(tipo: TipoRanking, cifra: number): string {
  if (tipo === "puntuacion") return formatearPuntuacion(cifra);
  if (tipo === "torneo") return `${formatearPuntosCompetitivo(cifra)}${UNIDAD}pts`;
  return `${formatearNumero(cifra, 2, false)}${UNIDAD}%`;
}

/** De dónde salen los puntos del competitivo: «+12,00 % · caída 2,00 % · 7/10 días · 34/50 setups». */
const detalleCompetitivo = (d: DetalleTorneo) =>
  `${formatearPct(d.pct)} · ${T.rankings.caida(formatearCaida(d.caida))} · ${progresoCompetitivo(d.dias, d.setups)}`;

function textoTuFila(tu: TuFila): string {
  if (tu.motivo === "no_clasificado") return textoNoClasificado(tu.dias ?? 0, tu.setups ?? 0);
  if (tu.motivo === null) return T.rankings.eres(tu.puesto!, tu.total);
  if (tu.motivo === "sin_apodo" || tu.motivo === "oculto") return T.rankings.estarias(tu.puesto!);
  if (tu.motivo === "calibrando" && tu.falta === CALIBRACION) return T.rankings.sinExamen;   // aún sin ningún examen
  const motivo = T.rankings.motivos[tu.motivo];
  return typeof motivo === "function" ? motivo(tu.falta ?? 0) : motivo;
}

/** Lo que va de la división actual a la siguiente (cada división ocupa un tercio del ancho entre cortes), de 0 a 1. */
function haciaSiguiente(r: RangoYo): { valor: number; falta: number; nombre: string } | null {
  if (r.calibrando !== null || r.leyenda || r.siguiente === null) return null;
  const ancho = (CORTES.a - CORTES.b) / 3;
  const siguiente = rangoDe(r.siguiente);
  return { valor: 1 - (r.siguiente - r.puntuacion) / ancho, falta: r.siguiente - r.puntuacion, nombre: nombreDivision(siguiente.rango, siguiente.division) };
}

/**
 * Rankings (spec del hito 8, §5 y §9): tres pestañas (el reto diario no tiene ranking, spec del 2026-10-29, §4.5), el
 * periodo actual y el anterior, los 100 primeros y tu fila fija abajo. El invitado solo ve el candado. La primera vez
 * sin apodo, ofrece elegirlo.
 */
export function Rankings() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const [tipo, setTipo] = useState<TipoRanking>("puntuacion");
  const [periodo, setPeriodo] = useState<"actual" | "anterior">("actual");
  const [datos, setDatos] = useState<Ranking | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const [privacidad, setPrivacidad] = useState<Privacidad | null>(null);
  const [ofrecer, setOfrecer] = useState(false);
  const [rango, setRango] = useState<RangoYo | null>(null);   // para la barra de «Tu fila» hacia el siguiente rango

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setDatos("cargando");
    cliente.ranking(tipo, periodo).then((r) => vivo && setDatos(r)).catch(() => vivo && setDatos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, tipo, periodo, intento]);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.rango().then((r) => vivo && setRango(r)).catch(() => {});   // sin él, «Tu fila» va sin barra
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  // sin apodo, se ofrece aunque aún no cumpla los requisitos de la pestaña (spec del hito 8, §9)
  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.privacidad().then((p) => {
      if (!vivo) return;
      setPrivacidad(p);
      if (p.apodo !== null) return;
      try {
        if (sessionStorage.getItem(OFRECIDO)) return;
        sessionStorage.setItem(OFRECIDO, "1");
      } catch {
        // sin almacenamiento: se ofrece igual, una vez por visita a la pantalla
      }
      setOfrecer(true);
    }).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo]);

  const titulo = <h1 className="font-titular text-4xl">{T.rankings.titulo}</h1>;
  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado motivo={T.candados.rankings} texto={T.rangos.frase} /></section>;

  return (
    <section className="pagina flex flex-col gap-5 py-6">
      {titulo}
      <ControlSegmentado etiqueta={T.rankings.titulo} id="tipo-ranking" valor={tipo} onCambiar={setTipo}
        opciones={TIPOS.map((t) => ({ valor: t, etiqueta: T.rankings.pestanas[t] }))} />
      <ControlSegmentado etiqueta={T.rankings.periodo} id="periodo-ranking" valor={periodo} onCambiar={setPeriodo}
        opciones={[{ valor: "actual", etiqueta: T.rankings.periodos[PERIODO[tipo]][0] }, { valor: "anterior", etiqueta: T.rankings.periodos[PERIODO[tipo]][1] }]} />
      {(tipo === "aciertos" || tipo === "torneo") && (
        <details className="text-sm text-tinta-2">
          <summary className="cursor-pointer font-bold text-tinta">{T.rankings.queEs}</summary>
          <p className="mt-1">{tipo === "torneo" ? T.rankings.ayudaTorneo : T.rankings.ayudaAciertos}</p>
        </details>
      )}
      {datos === "cargando" && <Cargando etiqueta={T.rankings.cargando} />}
      {datos === "error" && <ErrorVista mensaje={T.rankings.error} onReintentar={() => setIntento((i) => i + 1)} />}
      {datos !== "cargando" && datos !== "error" && (
        <Lista tipo={tipo} datos={datos} sinApodo={privacidad ? privacidad.apodo === null : datos.tu.motivo === "sin_apodo"}
          progreso={tipo === "puntuacion" && periodo === "actual" && rango ? haciaSiguiente(rango) : null} />
      )}
      <Dialog.Root open={ofrecer && privacidad !== null} onOpenChange={(abierto) => !abierto && setOfrecer(false)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
          <Dialog.Content className="fixed inset-x-4 top-1/4 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
            <Dialog.Title className="font-titular text-2xl leading-none">{T.apodo.dialogoTitulo}</Dialog.Title>
            <Dialog.Description className="text-sm text-tinta-2">{T.apodo.dialogoTexto}</Dialog.Description>
            {privacidad && <CampoApodo privacidad={privacidad} onGuardado={(p) => { setPrivacidad(p); setOfrecer(false); setIntento((i) => i + 1); }} />}
            <Link to="/legal/privacidad#apodos" onClick={() => setOfrecer(false)} className="self-start text-xs text-gris underline underline-offset-2 hover:text-tinta">{T.legal.apodos}</Link>
            <Dialog.Close asChild><Boton variante="fantasma" className="self-start">{T.apodo.ahoraNo}</Boton></Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

function Lista({ tipo, datos, sinApodo, progreso }: {
  tipo: TipoRanking; datos: Ranking; sinApodo: boolean; progreso: ReturnType<typeof haciaSiguiente>;
}) {
  const barra = useRef<HTMLDivElement>(null);
  const cerrado = datos.cierra !== null && Date.parse(datos.cierra) <= Date.now();
  return (
    <>
      {datos.cierra && (
        <p className="text-sm text-gris">{(cerrado ? T.rankings.cerro : T.rankings.cierra)(fechaCierre(datos.cierra))}</p>
      )}
      {datos.filas.length === 0 ? <p className="text-tinta-2">{T.rankings.vacio}</p> : (
        <ol aria-label={T.rankings.pestanas[tipo]} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {datos.filas.map((f) => <Fila key={`${f.puesto}-${f.apodo}`} tipo={tipo} f={f} />)}
        </ol>
      )}
      <div ref={barra} aria-label={T.rankings.tuFila} role="status"
        className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-tinta bg-papel px-4 py-3 text-sm shadow-flotante md:bottom-4">
        <span className="font-bold">{textoTuFila(datos.tu)}</span>
        {datos.tu.cifra !== null && <span className="cifras">{formatearCifra(tipo, datos.tu.cifra)}</span>}
        {/* en la temporada en curso: lo que lleva para clasificar al cerrarla */}
        {tipo === "torneo" && !cerrado && datos.tu.dias !== undefined && datos.tu.motivo !== "perdida" && (
          <span className="cifras w-full text-xs text-tinta-2">
            {clasifica(datos.tu.dias, datos.tu.setups ?? 0) ? T.torneo.clasifica
              : `${T.torneo.paraClasificar} ${progresoCompetitivo(datos.tu.dias, datos.tu.setups ?? 0)}`}
          </span>
        )}
        {progreso && (
          <span className="flex w-full flex-col gap-1.5 pt-1">
            <BarraProgreso valor={progreso.valor} etiqueta={T.rangos.haciaSiguiente(progreso.nombre)} />
            <span className="cifras text-xs text-tinta-2">{T.rangos.falta(progreso.falta, progreso.nombre)}</span>
          </span>
        )}
        {sinApodo && <Link to="/ajustes" className="w-full text-sm underline">{T.rankings.eligeApodo}</Link>}
      </div>
    </>
  );
}

function Fila({ tipo, f }: { tipo: TipoRanking; f: FilaRanking }) {
  const { pct, caida, dias, setups } = f;
  const detalle = tipo === "torneo" && pct !== undefined && caida !== undefined && dias !== undefined && setups !== undefined
    ? detalleCompetitivo({ pct, caida, dias, setups }) : null;
  const contenido = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <span className="cifras w-8 shrink-0 text-right text-gris">{f.puesto}</span>
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2">
            <span className={cn("font-bold", f.apodo === null && "font-normal italic text-gris")}>{f.apodo ?? T.rankings.cuentaBorrada}</span>
            {f.leyenda && <InsigniaRango leyenda />}
          </span>
          {detalle && <span className="cifras text-xs text-gris">{detalle}</span>}
        </span>
      </span>
      <span className="cifras shrink-0 font-bold">{formatearCifra(tipo, f.cifra)}</span>
    </>
  );
  const clase = "flex items-center justify-between gap-3 px-4 py-3 text-sm";
  return (
    <li>
      {f.apodo === null ? <div className={clase}>{contenido}</div>
        : <Link to={`/jugador/${encodeURIComponent(f.apodo)}`} className={cn(clase, "hover:bg-hundido")}>{contenido}</Link>}
    </li>
  );
}
