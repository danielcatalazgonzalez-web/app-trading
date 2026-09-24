import type { Explicacion } from "../explicacion";
import { formatearR } from "../graficos/formato";
import type { VistaResultado } from "../resultado";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

export function TarjetaResultado({ vista, explicacion }: { vista: VistaResultado; explicacion: Explicacion }) {
  const filas: [string, string][] = [
    [T.resultado.porQue, explicacion.porQue], [T.resultado.contexto, explicacion.contexto],
    [T.resultado.indicadores, explicacion.indicadores], [T.resultado.dificultad, explicacion.dificultad],
  ];
  return (
    <section aria-live="polite" className="flex flex-col gap-3 rounded-xl border border-linea bg-papel p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-gris">{vista.titular}</p>
        <p className={cn("font-titular text-2xl font-bold", vista.r > 0 ? "text-sube" : vista.r < 0 ? "text-baja" : "text-tinta")}>{formatearR(vista.r)}</p>
      </div>
      {vista.frase && <p className="text-sm font-semibold">{vista.frase}</p>}
      <dl className="grid gap-2 text-sm text-tinta-2">
        {filas.map(([titulo, texto]) => (
          <div key={titulo}>
            <dt className="font-bold text-tinta">{titulo}</dt>
            <dd className="m-0">{texto}</dd>
          </div>
        ))}
      </dl>
      <p className="border-l-2 border-oro pl-3 text-xs text-gris">{T.resultado.aviso}</p>
    </section>
  );
}
