import type { Veredicto as DatosVeredicto } from "@app/nucleo";
import { formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

const PUNTO: Record<string, string> = { verde: "bg-sube", amarillo: "bg-aviso", rojo: "bg-baja" };

/** «+0,21 R por operación frente al azar · si fuera azar, saldría algo así 8 de cada 100 veces» (spec de fase 1, §4.11). */
export function fraseVeredicto(v: DatosVeredicto): string | null {
  if (v.ventaja === null || v.p === null) return null;
  const veces = Math.round(v.p * 100);
  return T.veredicto.frase(formatearR(v.ventaja), veces === 0 ? T.veredicto.menosDeUno : T.veredicto.deCadaCien(veces));
}

/** Semáforo con su frase. `tamano`: «grande» en la revisión, «pequeño» en el mapa de tu ojo. */
export function Veredicto({ veredicto, tamano = "grande" }: { veredicto: DatosVeredicto; tamano?: "grande" | "pequeno" }) {
  const frase = fraseVeredicto(veredicto);
  return (
    <div className="flex flex-col gap-1">
      <p className={cn("flex items-center gap-2 font-titular leading-none", tamano === "grande" ? "text-4xl" : "text-xl")}>
        {PUNTO[veredicto.estado] && <span aria-hidden="true" className={cn("inline-block shrink-0 rounded-full", PUNTO[veredicto.estado], tamano === "grande" ? "size-4" : "size-2.5")} />}
        {T.veredicto.estados[veredicto.estado]}
      </p>
      {frase && <p className={cn("text-tinta-2", tamano === "grande" ? "text-base" : "text-xs")}>{frase}</p>}
    </div>
  );
}
