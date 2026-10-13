import type { IndicadorGrafico } from "@app/nucleo";
import { useId, useState } from "react";
import { Chip, Etiqueta } from "../componentes/Chip";
import { PanelDesplegable } from "../componentes/PanelDesplegable";
import { useRegistro } from "../cuenta/registro-contexto";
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

/**
 * `invitado`: ve un indicador, el de la estrategia o el que elija (quien lo usa sustituye lo que hubiera al elegir
 * otro); el menú lo explica y ofrece crear la cuenta.
 */
export function MenuIndicadores({ activos, onQuitar, onAnadir, invitado = false, sinVolumen = false }: {
  activos: IndicadorGrafico[]; onQuitar: (i: IndicadorGrafico) => void; onAnadir: (i: IndicadorGrafico) => void; invitado?: boolean;
  sinVolumen?: boolean;   // el activo no trae datos de volumen: «Volumen» no se puede elegir
}) {
  const idSinVolumen = useId();
  const [abierto, setAbierto] = useState(false);
  const { abrir } = useRegistro();
  const claves = new Set(activos.map(claveIndicador));
  return (
    // «+ Indicador» primero: en el móvil la fila no se parte (se desliza) y así nunca queda fuera de la vista
    <div role="group" aria-label={T.graficos.indicadores}
      className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&>*]:shrink-0">
      <PanelDesplegable titulo={T.graficos.indicadores} abierto={abierto} onCambiar={setAbierto}
        disparador={<button type="button" className="rounded-full border border-dashed border-acento px-3 py-1 text-xs font-bold text-acento-texto">{T.graficos.anadirIndicador}</button>}>
        {invitado && (
          <div className="mb-3 flex flex-col items-start gap-2 rounded-lg bg-hundido p-3 text-sm text-tinta-2">
            <p>{T.graficos.unoInvitado}</p>
            <button type="button" className="font-bold text-acento-texto underline" onClick={() => {
              setAbierto(false);
              abrir("crear", T.candados.anadirIndicador);
            }}>
              {T.invitado.crearCuenta}
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {INDICADORES_BASICOS.map((i) => {
            const activo = claves.has(claveIndicador(i));
            const desactivado = sinVolumen && i.tipo === "volumen";
            return (
              <Chip key={claveIndicador(i)} activo={activo} disabled={desactivado} aria-describedby={desactivado ? idSinVolumen : undefined}
                onClick={() => (activo ? onQuitar(i) : onAnadir(i))}>
                {nombreIndicador(i)}
              </Chip>
            );
          })}
        </div>
        {sinVolumen && <p id={idSinVolumen} className="mt-3 text-xs text-gris">{T.graficos.sinVolumen}</p>}
      </PanelDesplegable>
      {activos.map((i) => (
        <Etiqueta key={claveIndicador(i)} suave onQuitar={() => onQuitar(i)} textoQuitar={T.graficos.quitar(nombreIndicador(i))}>
          {nombreIndicador(i)}
        </Etiqueta>
      ))}
    </div>
  );
}
