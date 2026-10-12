import type { IndicadorGrafico, SetupAntes, Temporalidad } from "@app/nucleo";
import { useEffect, useMemo, useState } from "react";
import type { Direccion, ResultadoSetup } from "../api/tipos";
import { useEsMovil, useModoOscuro, usePreferencias } from "../contexto/Preferencias";
import type { TresGraficos } from "../preferencias";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { esDePanel, tieneVolumen } from "./datos";
import { Grafico, type ToqueResultado } from "./Grafico";
import { coloresGrafico } from "./temas";
import { desfaseMinutos } from "./tiempo";

const TEMPORALIDADES: Temporalidad[] = ["M1", "M5", "M15", "M30", "H1", "H4", "D1"];

/** En el móvil, lo que ocupan la cabecera, la tarjeta del setup, los indicadores y la barra de decisión: el gráfico se queda el resto. */
export const RESTO_MOVIL = 440;
const altoMovil = () => Math.round(Math.min(440, Math.max(260, window.innerHeight - RESTO_MOVIL)));

function useAltoMovil(): number {
  const [alto, setAlto] = useState(altoMovil);
  useEffect(() => {
    const alCambiar = () => setAlto(altoMovil());
    window.addEventListener("resize", alCambiar);
    return () => window.removeEventListener("resize", alCambiar);
  }, []);
  return alto;
}

/**
 * Los tres gráficos del setup (el grande arriba y dos debajo), con sus pestañas de temporalidad. En el móvil, solo
 * el grande, con el alto que deja libre la pantalla: se cambia de temporalidad con las pestañas y cabe todo sin bajar.
 */
export function PanelGraficos({ antes, nivel, resultado, lado, animar, saltar, indicadores, alTerminarAnimacion }: {
  antes: SetupAntes; nivel: 1 | 2; resultado: ResultadoSetup | null; lado: Direccion | null; animar: boolean; saltar: number;
  indicadores: IndicadorGrafico[]; alTerminarAnimacion?: () => void;
}) {
  const { preferencias, cambiar } = usePreferencias();
  const oscuro = useModoOscuro();
  const movil = useEsMovil();
  const alto = useAltoMovil();
  const colores = useMemo(() => coloresGrafico(preferencias.aMano, oscuro), [preferencias.aMano, oscuro]);
  const desfase = useMemo(() => desfaseMinutos(preferencias.zonaHoraria), [preferencias.zonaHoraria]);
  const tfs = preferencias.graficos[antes.estilo];

  const conVolumen = useMemo(() => Object.values(antes.velas).some((v) => v && tieneVolumen(v)), [antes]);
  const grande = useMemo(() => {
    let lista = indicadores.filter((i) => i.tipo !== "volumen" || conVolumen);
    const paneles = lista.filter(esDePanel);
    if (movil && paneles.length > 1) lista = lista.filter((i) => !esDePanel(i) || i === paneles.at(-1));
    return lista;
  }, [indicadores, conVolumen, movil]);
  const pequenos = useMemo(() => grande.filter((i) => !esDePanel(i)), [grande]);
  const toque = useMemo<ToqueResultado | null>(() => {
    if (!resultado || !lado) return null;
    const r = resultado[lado];
    return r.toca === "tiempo" ? null : { minutos: r.minutos, lado: r.toca };
  }, [resultado, lado]);

  function cambiarTemporalidad(i: 0 | 1 | 2, tf: Temporalidad) {
    const nuevas = [...tfs] as TresGraficos;
    nuevas[i] = tf;
    cambiar({ graficos: { ...preferencias.graficos, [antes.estilo]: nuevas } });
  }

  const grafico = (i: 0 | 1 | 2, alto: number) => (
    <figure className="m-0 flex min-w-0 flex-col gap-1 rounded-xl border border-linea bg-papel p-2">
      <div className="flex items-center gap-2 px-1">
        <div role="group" aria-label={T.graficos.temporalidad(i + 1)} className="flex min-w-0 gap-0.5 overflow-x-auto sm:gap-1">
          {TEMPORALIDADES.map((tf) => (
            <button key={tf} type="button" aria-pressed={tf === tfs[i]} onClick={() => cambiarTemporalidad(i, tf)}
              className={cn("cifras rounded-md px-2 py-1 text-xs", tf === tfs[i] ? "bg-tinta text-suelo" : "text-gris hover:bg-hundido")}>
              {tf}
            </button>
          ))}
        </div>
        <span className="cifras ml-auto shrink-0 text-[11px] text-gris">{antes.unidad}</span>
      </div>
      <Grafico key={`${antes.id}-${i}-${tfs[i]}`} antes={antes} temporalidad={tfs[i]}
        despues={resultado ? resultado.velas[tfs[i]] ?? [] : null}
        animar={i === 0 && animar} saltar={saltar} alTerminarAnimacion={i === 0 ? alTerminarAnimacion : undefined}
        toque={toque} nivel={nivel} colores={colores} cuadricula={preferencias.cuadricula} indicadores={i === 0 ? grande : pequenos} desfase={desfase} alto={alto}
        titulos={!movil}
        etiqueta={T.graficos.descripcion(antes.nombre, tfs[i])} />
    </figure>
  );

  if (movil) return grafico(0, alto);
  return (
    <div className="flex flex-col gap-3">
      {grafico(0, 420)}
      <div className="grid grid-cols-2 gap-3">
        {grafico(1, 240)}
        {grafico(2, 240)}
      </div>
    </div>
  );
}
