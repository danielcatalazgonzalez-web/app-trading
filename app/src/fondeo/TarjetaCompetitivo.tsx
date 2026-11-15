import { Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { MiFila } from "../api/tipos";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { fechaCierre, nombreTemporada } from "../rangos/formato";
import { T } from "../textos";
import { clasifica, formatearCaida, formatearPuntosCompetitivo, progresoCompetitivo } from "./competitivo";
import { formatearPct } from "./formato";

/** El día en que empieza la temporada siguiente (las temporadas van en UTC): «1 nov». */
const fechaInicio = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso)).replace(".", "");

/**
 * El competitivo en Inicio, junto al reto de fondeo (spec del hito 8, §17): inscrito, su puesto, sus puntos (de dónde
 * salen) y lo que le falta para clasificar; sin cuenta, la invitación; con la cuenta perdida, cuándo vuelve a poder.
 * Solo registrados; mientras carga o si falla, no ocupa sitio.
 */
export function TarjetaCompetitivo() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const [fila, setFila] = useState<MiFila | null>(null);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.miFila("torneo").then((f) => vivo && setFila(f)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo]);

  if (cuenta.anonimo || !fila) return null;
  const { tu, periodo, cierra } = fila;
  const sinCuenta = tu.motivo === "sin_participar";
  const perdida = tu.motivo === "perdida";
  const destino = sinCuenta ? "/fondeo?modo=competitivo" : perdida ? "/rankings" : "/fondeo/competitivo";

  return (
    <Link to={destino} className="flex w-full gap-4 rounded-2xl border border-linea bg-papel p-5 text-left transition-colors duration-160 hover:bg-hundido">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <Trophy aria-hidden className="size-5 text-tinta" />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-titular text-2xl leading-none">{T.torneo.distintivo}</span>
          {periodo && <span className="text-xs text-gris">{T.torneo.temporada(nombreTemporada(periodo))}</span>}
        </span>
        {sinCuenta && <span className="text-sm text-tinta-2">{T.torneo.invitarTexto}</span>}
        {perdida && cierra && <span className="text-sm text-tinta-2">{T.torneo.perdidaTexto(fechaInicio(cierra))}</span>}
        {!sinCuenta && !perdida && tu.puesto !== null && (
          <>
            <span className="cifras font-bold">
              {tu.motivo === null ? T.torneo.puesto(tu.puesto, tu.total) : T.torneo.estarias(tu.puesto, tu.total)}
            </span>
            <span className="cifras text-sm text-tinta-2">
              {T.torneo.puntos(formatearPuntosCompetitivo(tu.cifra ?? 0))} · {formatearPct(tu.pct ?? 0)} · {T.rankings.caida(formatearCaida(tu.caida ?? 0))}
            </span>
            <span className="cifras text-xs text-gris">
              {clasifica(tu.dias ?? 0, tu.setups ?? 0) ? T.torneo.clasifica
                : `${T.torneo.paraClasificar} ${progresoCompetitivo(tu.dias ?? 0, tu.setups ?? 0)}`}
              {cierra && <> · {T.torneo.cierra(fechaCierre(cierra))}</>}
            </span>
          </>
        )}
      </span>
    </Link>
  );
}
