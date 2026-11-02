import { Medal } from "lucide-react";
import { useEffect, useState } from "react";
import type { MedallaVista, RangoYo } from "../api/tipos";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { Insignias } from "../rangos/Insignias";
import { nombreTemporada } from "../rangos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { nombreSemana } from "./formato";

const TONO: Record<1 | 2 | 3, string> = { 1: "text-aviso", 2: "text-gris", 3: "text-tinta-2" };

/** «1 oro · 2 bronces» (sin los que no hay); sin ninguna, cadena vacía. */
export function resumenMedallas(medallas: MedallaVista[]): string {
  const cuenta = (p: 1 | 2 | 3) => medallas.filter((m) => m.puesto === p).length;
  return ([1, 2, 3] as const).filter((p) => cuenta(p) > 0).map((p) => T.competir.cuantas(p, cuenta(p))).join(" · ");
}

/** De dónde sale una medalla: «Torneo semanal · semana del 26 oct · 1.º de 37». */
const origen = (m: MedallaVista) => m.tipo === "semanal"
  ? T.competir.deSemanal(nombreSemana(m.periodo), m.puesto, m.participantes)
  : T.competir.deCompetitivo(nombreTemporada(m.periodo), m.puesto, m.participantes);

/** La lista de medallas de alguien (spec del hito 9, §10), de la más reciente a la más antigua. Sin ninguna, nada. */
export function Medallas({ medallas, etiqueta }: { medallas: MedallaVista[]; etiqueta: string }) {
  if (medallas.length === 0) return null;
  const id = `medallas-${etiqueta.replace(/\s+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="etiqueta">{etiqueta}</h2>
      <ol aria-labelledby={id} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
        {medallas.map((m) => (
          <li key={`${m.tipo}-${m.periodo}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <Medal aria-hidden size={16} strokeWidth={1.75} className={cn("shrink-0", TONO[m.puesto])} />
            <span className="font-bold">{T.competir.medallas[m.puesto]}</span>
            <span className="text-tinta-2">{origen(m)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Tu rango, cargado una vez para tus medallas y tus temporadas (Perfil y Competir). */
function useRango(): RangoYo | null {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const [rango, setRango] = useState<RangoYo | null>(null);
  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.rango().then((r) => vivo && setRango(r)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo]);
  return cuenta.anonimo ? null : rango;
}

/** En tu perfil: tus medallas y las insignias de tus temporadas. */
export function MisMedallas() {
  const rango = useRango();
  if (!rango) return null;
  return (
    <>
      <Medallas medallas={rango.medallas} etiqueta={T.competir.tusMedallas} />
      <Insignias insignias={rango.insignias} />
    </>
  );
}

/** En Competir: cuántas medallas tienes de cada, o cómo se ganan. */
export function TarjetaMedallas() {
  const rango = useRango();
  if (!rango) return null;
  const resumen = resumenMedallas(rango.medallas);
  return (
    <section aria-labelledby="tarjeta-medallas" className="flex gap-4 rounded-2xl border border-linea bg-papel p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <Medal aria-hidden strokeWidth={1.5} className="size-5 text-tinta" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="tarjeta-medallas" className="font-titular text-2xl leading-none">{T.competir.medallasTitulo}</h2>
        <p className={cn("text-sm", resumen ? "font-bold" : "text-tinta-2")}>{resumen || T.competir.sinMedallas}</p>
      </div>
    </section>
  );
}
