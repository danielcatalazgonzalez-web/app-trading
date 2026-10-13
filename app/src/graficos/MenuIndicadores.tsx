import type { IndicadorGrafico } from "@app/nucleo";
import { useId, useMemo, useState } from "react";
import { Chip, Etiqueta } from "../componentes/Chip";
import { PanelDesplegable } from "../componentes/PanelDesplegable";
import { useModoOscuro, usePreferencias } from "../contexto/Preferencias";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";
import { agruparIndicadores, claveIndicador, nombreIndicador, tonosIndicadores } from "./datos";
import { coloresGrafico } from "./temas";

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
 * `invitado`: ve un indicador en cada setup, el de su estrategia o el que elija para ese setup (quien lo usa sustituye
 * lo que hubiera al elegir otro); el menú lo explica y ofrece crear la cuenta. `conjunto`: los de la estrategia, que van en un chip
 * («EMA 21 · 50 · 200») y se quitan juntos. Cada chip lleva un punto del color de cada línea que dibuja.
 */
export function MenuIndicadores({ activos, conjunto = [], tonos, onQuitar, onAnadir, invitado = false, sinVolumen = false }: {
  activos: IndicadorGrafico[]; conjunto?: readonly IndicadorGrafico[];
  tonos?: Record<string, number[]>;   // los mismos que los gráficos; si no, por el orden de `activos`
  onQuitar: (lista: IndicadorGrafico[]) => void; onAnadir: (i: IndicadorGrafico) => void; invitado?: boolean;
  sinVolumen?: boolean;   // el activo no trae datos de volumen: «Volumen» no se puede elegir
}) {
  const idSinVolumen = useId();
  const [abierto, setAbierto] = useState(false);
  const { abrir } = useRegistro();
  const { preferencias } = usePreferencias();
  const oscuro = useModoOscuro();
  const paleta = useMemo(() => coloresGrafico(preferencias.aMano, oscuro).lineas, [preferencias.aMano, oscuro]);
  const porColor = tonos ?? tonosIndicadores(activos);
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
                onClick={() => (activo ? onQuitar([i]) : onAnadir(i))}>
                {nombreIndicador(i)}
              </Chip>
            );
          })}
        </div>
        {sinVolumen && <p id={idSinVolumen} className="mt-3 text-xs text-gris">{T.graficos.sinVolumen}</p>}
      </PanelDesplegable>
      {agruparIndicadores(activos, conjunto).map((g) => (
        <Etiqueta key={g.clave} suave onQuitar={() => onQuitar(g.indicadores)} textoQuitar={T.graficos.quitar(g.nombre)}
          colores={g.indicadores.flatMap((i) => (porColor[claveIndicador(i)] ?? []).map((t) => paleta[t % paleta.length]))}>
          {g.nombre}
        </Etiqueta>
      ))}
    </div>
  );
}
