import type { IndicadorGrafico } from "@app/nucleo";
import { useState } from "react";
import { Candado, IconoCandado } from "../componentes/Candado";
import { Chip, Etiqueta } from "../componentes/Chip";
import { PanelDesplegable } from "../componentes/PanelDesplegable";
import { T } from "../textos";
import { claveIndicador, nombreIndicador } from "./datos";

/** Los básicos del hito 3, con sus parámetros habituales (el editor completo llega en el hito 4). */
export const INDICADORES_BASICOS: IndicadorGrafico[] = [
  { tipo: "sma", periodo: 20 },
  { tipo: "ema", periodo: 20 },
  { tipo: "bollinger", periodo: 20, desviaciones: 2 },
  { tipo: "rsi", periodo: 14 },
  { tipo: "macd", rapida: 12, lenta: 26, senal: 9 },
  { tipo: "atr", periodo: 14 },
  { tipo: "volumen" },
];

/** `bloqueado` (invitado): se ven los indicadores de la estrategia, pero «+ Indicador» lleva candado. */
export function MenuIndicadores({ activos, onQuitar, onAnadir, bloqueado = false }: {
  activos: IndicadorGrafico[]; onQuitar: (i: IndicadorGrafico) => void; onAnadir: (i: IndicadorGrafico) => void; bloqueado?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const claves = new Set(activos.map(claveIndicador));
  return (
    <div role="group" aria-label={T.graficos.indicadores} className="flex flex-wrap items-center gap-2">
      {activos.map((i) => (
        <Etiqueta key={claveIndicador(i)} onQuitar={() => onQuitar(i)} textoQuitar={T.graficos.quitar(nombreIndicador(i))}>
          {nombreIndicador(i)}
        </Etiqueta>
      ))}
      {bloqueado ? (
        <Candado motivo={T.candados.anadirIndicador}>
          <button type="button" className="flex items-center gap-1 rounded-full border border-dashed border-acento px-3 py-1 text-xs font-bold text-acento-texto">
            {T.graficos.anadirIndicador}<IconoCandado />
          </button>
        </Candado>
      ) : (
      <PanelDesplegable titulo={T.graficos.indicadores} abierto={abierto} onCambiar={setAbierto}
        disparador={<button type="button" className="rounded-full border border-dashed border-acento px-3 py-1 text-xs font-bold text-acento-texto">{T.graficos.anadirIndicador}</button>}>
        <div className="flex flex-wrap gap-2">
          {INDICADORES_BASICOS.map((i) => {
            const activo = claves.has(claveIndicador(i));
            return (
              <Chip key={claveIndicador(i)} activo={activo} onClick={() => (activo ? onQuitar(i) : onAnadir(i))}>
                {nombreIndicador(i)}
              </Chip>
            );
          })}
        </div>
      </PanelDesplegable>
      )}
    </div>
  );
}
