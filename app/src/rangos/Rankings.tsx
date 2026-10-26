import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { FilaRanking, Ranking, TipoRanking, TuFila } from "../api/tipos";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { UNIDAD, formatearNumero, formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { fechaCierre, formatearPuntuacion } from "./formato";

const TIPOS: TipoRanking[] = ["puntuacion", "torneo", "aciertos", "diario"];
const PERIODO: Record<Exclude<TipoRanking, "puntuacion">, keyof typeof T.rankings.periodos> = { torneo: "temporada", aciertos: "mes", diario: "semana" };

/** La cifra de cada ranking: la puntuación, el % del torneo (con signo), el % de aciertos y la R del reto diario. */
export function formatearCifra(tipo: TipoRanking, cifra: number): string {
  if (tipo === "puntuacion") return formatearPuntuacion(cifra);
  if (tipo === "torneo") return `${formatearNumero(cifra, 2)}${UNIDAD}%`;
  if (tipo === "aciertos") return `${formatearNumero(cifra, 2, false)}${UNIDAD}%`;
  return formatearR(cifra);
}

function textoTuFila(tu: TuFila): string {
  if (tu.motivo === null) return T.rankings.eres(tu.puesto!, tu.total);
  if (tu.motivo === "sin_apodo" || tu.motivo === "oculto") return T.rankings.estarias(tu.puesto!);
  const motivo = T.rankings.motivos[tu.motivo];
  return typeof motivo === "function" ? motivo(tu.falta ?? 0) : motivo;
}

/**
 * Rankings (spec del hito 8, §5 y §9): cuatro pestañas, el periodo actual y el anterior, los 100 primeros y tu fila
 * fija abajo. El invitado solo ve el candado.
 */
export function Rankings({ alSinApodo }: { alSinApodo?: () => void } = {}) {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const [tipo, setTipo] = useState<TipoRanking>("puntuacion");
  const [periodo, setPeriodo] = useState<"actual" | "anterior">("actual");
  const [datos, setDatos] = useState<Ranking | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setDatos("cargando");
    cliente.ranking(tipo, tipo === "puntuacion" ? "actual" : periodo).then((r) => vivo && setDatos(r)).catch(() => vivo && setDatos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, tipo, periodo, intento]);

  useEffect(() => {
    if (datos !== "cargando" && datos !== "error" && datos.tu.motivo === "sin_apodo") alSinApodo?.();
  }, [datos, alSinApodo]);

  const titulo = <h1 className="font-titular text-4xl">{T.rankings.titulo}</h1>;
  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado motivo={T.candados.rankings} texto={T.rangos.frase} /></section>;

  return (
    <section className="pagina flex flex-col gap-5 py-6">
      {titulo}
      <ControlSegmentado etiqueta={T.rankings.titulo} id="tipo-ranking" valor={tipo} onCambiar={setTipo}
        opciones={TIPOS.map((t) => ({ valor: t, etiqueta: T.rankings.pestanas[t] }))} />
      {tipo !== "puntuacion" && (
        <ControlSegmentado etiqueta={T.rankings.periodo} id="periodo-ranking" valor={periodo} onCambiar={setPeriodo}
          opciones={[{ valor: "actual", etiqueta: T.rankings.periodos[PERIODO[tipo]][0] }, { valor: "anterior", etiqueta: T.rankings.periodos[PERIODO[tipo]][1] }]} />
      )}
      {tipo === "aciertos" && (
        <details className="text-sm text-tinta-2">
          <summary className="cursor-pointer font-bold text-tinta">{T.rankings.queEs}</summary>
          <p className="mt-1">{T.rankings.ayudaAciertos}</p>
        </details>
      )}
      {datos === "cargando" && <Cargando etiqueta={T.rankings.cargando} />}
      {datos === "error" && <ErrorVista mensaje={T.rankings.error} onReintentar={() => setIntento((i) => i + 1)} />}
      {datos !== "cargando" && datos !== "error" && <Lista tipo={tipo} datos={datos} />}
    </section>
  );
}

function Lista({ tipo, datos }: { tipo: TipoRanking; datos: Ranking }) {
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
      <div aria-label={T.rankings.tuFila} role="status"
        className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-tinta bg-papel px-4 py-3 text-sm md:bottom-4">
        <span className="font-bold">{textoTuFila(datos.tu)}</span>
        {datos.tu.cifra !== null && <span className="cifras">{formatearCifra(tipo, datos.tu.cifra)}</span>}
        {datos.tu.motivo === "sin_apodo" && <Link to="/ajustes" className="w-full text-sm underline">{T.rankings.eligeApodo}</Link>}
      </div>
    </>
  );
}

function Fila({ tipo, f }: { tipo: TipoRanking; f: FilaRanking }) {
  const contenido = (
    <>
      <span className="flex items-center gap-3">
        <span className="cifras w-8 text-right text-gris">{f.puesto}</span>
        <span className={cn("font-bold", f.apodo === null && "font-normal italic text-gris")}>{f.apodo ?? T.rankings.cuentaBorrada}</span>
        {f.leyenda && <span className="rounded-full bg-acento-suave px-2 py-0.5 text-[11px] font-bold text-acento-texto">{T.rangos.leyenda}</span>}
      </span>
      <span className="flex items-center gap-3">
        {f.dias !== undefined && <span className="cifras text-xs text-gris">{T.rankings.dias(f.dias)}</span>}
        <span className="cifras font-bold">{formatearCifra(tipo, f.cifra)}</span>
      </span>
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
