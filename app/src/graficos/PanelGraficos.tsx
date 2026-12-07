import type { IndicadorGrafico, SetupAntes, Temporalidad, Vela } from "@app/nucleo";
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Direccion, ResultadoSetup } from "../api/tipos";
import { useEsMovil, useModoOscuro, usePreferencias } from "../contexto/Preferencias";
import type { TresGraficos } from "../preferencias";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { esDePanel, recortarAlToque, tieneVolumen, tonosIndicadores, unirVelas, velasDe } from "./datos";
import { Grafico, type ToqueResultado } from "./Grafico";
import { coloresGrafico } from "./temas";
import { desfaseMinutos } from "./tiempo";

const TEMPORALIDADES: Temporalidad[] = ["M1", "M5", "M15", "M30", "H1", "H4", "D1"];

const MARCO = 48;   // pestañas, márgenes y borde de la tarjeta del gráfico
const AIRE = 16;    // hueco entre el gráfico y la barra de abajo

/** Lo que dejan libre lo de arriba y la barra fija de abajo, quitando el marco de pestañas y el aire. */
const libre = (ventana: number, arriba: number, barra: number) => ventana - arriba - MARCO - barra - AIRE;

/** En el móvil, el gráfico se queda lo que dejan libre lo de arriba y la barra fija de abajo; entre 260 y 440 px. */
export function altoGraficoMovil(ventana: number, arriba: number, barra: number): number {
  return Math.round(Math.min(440, Math.max(260, libre(ventana, arriba, barra))));
}

/**
 * En pantallas anchas, el grande, igual; entre 260 y 420 px (el alto fijo de antes: en pantallas altas no cambia). Con
 * 420 fijos, en un portátil de 1280×800 la barra de decisión tapaba su último cuarto, con el stop o el objetivo (arreglo 5).
 */
export function altoGraficoAncho(ventana: number, arriba: number, barra: number): number {
  return Math.round(Math.min(420, Math.max(260, libre(ventana, arriba, barra))));
}

/**
 * Mide dónde empieza el gráfico grande y lo que ocupa la barra fija de abajo (`data-barra-abajo`: la de decisión o la
 * de riesgo, que en cada pantalla tienen su alto): así cabe sin bajar en el ejercicio, en el nivel 2 y en el fondeo,
 * también en pantallas anchas. La barra solo cuenta si va fija: en el fondeo, desde 1024 px de ancho, la de riesgo va
 * en la columna de la derecha, al lado del gráfico, y no lo tapa.
 */
function useAltoGrafico(caja: RefObject<HTMLElement | null>, movil: boolean, medirDeNuevo: unknown): number {
  const [alto, setAlto] = useState(300);
  useLayoutEffect(() => {
    const medir = () => {
      if (!caja.current) return;
      const arriba = caja.current.getBoundingClientRect().top + window.scrollY;
      const barra = document.querySelector<HTMLElement>("[data-barra-abajo]");
      const altoBarra = barra && getComputedStyle(barra).position === "fixed" ? barra.offsetHeight : 0;
      setAlto((movil ? altoGraficoMovil : altoGraficoAncho)(window.innerHeight, arriba, altoBarra));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [caja, movil, medirDeNuevo]);
  return alto;
}

/**
 * Los tres gráficos del setup (el grande arriba, con el alto que deja libre la pantalla, y dos debajo), con sus pestañas
 * de temporalidad. En el móvil, solo el grande: se cambia de temporalidad con las pestañas y cabe todo sin bajar.
 */
export function PanelGraficos({ antes, nivel, resultado, lado, animar, saltar, indicadores, tonos, alTerminarAnimacion, alTocar }: {
  antes: SetupAntes; nivel: 1 | 2; resultado: ResultadoSetup | null; lado: Direccion | null; animar: boolean; saltar: number;
  indicadores: IndicadorGrafico[];
  tonos?: Record<string, number[]>;   // los de los chips; si no, por el orden de `indicadores`
  alTerminarAnimacion?: () => void;
  alTocar?: () => void;               // el gráfico grande, al animar: el precio acaba de tocar el stop o el objetivo
}) {
  const { preferencias, cambiar } = usePreferencias();
  const oscuro = useModoOscuro();
  const movil = useEsMovil();
  const caja = useRef<HTMLElement>(null);
  const alto = useAltoGrafico(caja, movil, antes.id);
  const colores = useMemo(() => coloresGrafico(preferencias.aMano, oscuro, preferencias.daltonico), [preferencias.aMano, oscuro, preferencias.daltonico]);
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
  // cada indicador, del mismo color en los tres gráficos (aunque el pequeño no lleve los de panel)
  const porOrden = useMemo(() => tonosIndicadores(indicadores), [indicadores]);
  const toque = useMemo<ToqueResultado | null>(() => {
    if (!resultado || !lado) return null;
    const r = resultado[lado];
    return r.toca === "tiempo" ? null : { minutos: r.minutos, lado: r.toca };
  }, [resultado, lado]);

  // el «después» de cada temporalidad, cortado en la vela del toque (una lista estable por temporalidad: si cambiara en
  // cada render, el gráfico se volvería a crear)
  const recortados = useMemo(() => {
    const porTf: Partial<Record<Temporalidad, Vela[]>> = {};
    if (resultado) for (const tf of TEMPORALIDADES) porTf[tf] = recortarAlToque(resultado.velas[tf] ?? [], tf, toque?.minutos ?? null);
    return porTf;
  }, [resultado, toque]);
  const despuesDe = (tf: Temporalidad) => (resultado ? recortados[tf] ?? [] : null);
  // las D1 de los niveles del día, con su «después» si ya llegó (también estable)
  const velasD1 = useMemo(() => unirVelas(velasDe(antes, "D1"), recortados.D1 ?? []), [antes, recortados]);

  function cambiarTemporalidad(i: 0 | 1 | 2, tf: Temporalidad) {
    const nuevas = [...tfs] as TresGraficos;
    nuevas[i] = tf;
    cambiar({ graficos: { ...preferencias.graficos, [antes.estilo]: nuevas } });
  }

  const grafico = (i: 0 | 1 | 2, alto: number) => (
    <figure ref={i === 0 ? caja : undefined} className="m-0 flex min-w-0 flex-col gap-1 rounded-xl border border-linea bg-papel p-2">
      <div className="flex items-center gap-2 px-1">
        <div role="group" aria-label={T.graficos.temporalidad(i + 1)} className="flex min-w-0 gap-0.5 overflow-x-auto sm:gap-1">
          {TEMPORALIDADES.map((tf) => (
            <button key={tf} type="button" aria-pressed={tf === tfs[i]} onClick={() => cambiarTemporalidad(i, tf)}
              className={cn("cifras rounded-md px-2 py-1 text-xs", tf === tfs[i] ? "bg-tinta text-suelo" : "text-gris hover:bg-hundido")}>
              {tf}
            </button>
          ))}
        </div>
        <span className="ml-auto shrink-0 text-[11px] text-gris">{antes.unidad}</span>
      </div>
      <Grafico key={`${antes.id}-${i}-${tfs[i]}`} antes={antes} temporalidad={tfs[i]}
        despues={despuesDe(tfs[i])}
        animar={i === 0 && animar} saltar={saltar} alTerminarAnimacion={i === 0 ? alTerminarAnimacion : undefined}
        alTocar={i === 0 ? alTocar : undefined}
        toque={toque} nivel={nivel} colores={colores} cuadricula={preferencias.cuadricula} indicadores={i === 0 ? grande : pequenos} tonos={tonos ?? porOrden} desfase={desfase} alto={alto} velasD1={velasD1}
        titulos={!movil}
        etiqueta={T.graficos.descripcion(antes.nombre, tfs[i])} />
    </figure>
  );

  if (movil) return grafico(0, alto);
  return (
    <div className="flex flex-col gap-3">
      {grafico(0, alto)}
      <div className="grid grid-cols-2 gap-3">
        {grafico(1, 240)}
        {grafico(2, 240)}
      </div>
    </div>
  );
}
