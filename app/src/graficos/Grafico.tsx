import type { IndicadorGrafico, SetupAntes, Temporalidad, Vela } from "@app/nucleo";
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, type ISeriesApi, LineSeries, LineStyle, type Time,
  createChart, createSeriesMarkers,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { T } from "../textos";
import { pasosAnimacion } from "./animacion";
import { esDePanel, lineasPrecio, seriesIndicador, unirVelas, velaDelToque, velasDe, velasGrafico } from "./datos";
import { formatearDistancia } from "./formato";
import { MarcoSetup, ZonaDespues } from "./marco";
import type { ColoresGrafico } from "./temas";
import { marcaEje, momentoSetup, textoHora, tiempoVela } from "./tiempo";

export interface ToqueResultado { minutos: number; lado: "objetivo" | "stop" }

export interface PropsGrafico {
  antes: SetupAntes;
  temporalidad: Temporalidad;
  despues: Vela[] | null;          // «después» de esta temporalidad; null mientras no se ha respondido
  animar: boolean;                 // añadir el «después» poco a poco (el gráfico grande, al revelar)
  saltar: number;                  // cada vez que cambia, la animación se completa al instante
  alTerminarAnimacion?: () => void;
  toque: ToqueResultado | null;
  nivel: 1 | 2;
  colores: ColoresGrafico;
  cuadricula: boolean;
  indicadores: IndicadorGrafico[];
  desfase: number;                 // minutos que se suman a UTC (zona del usuario)
  alto: number;
  etiqueta: string;
}

/** Gráfico de velas del setup. Se vuelve a crear cuando cambian sus datos: es barato y evita estados a medias. */
export function Grafico(p: PropsGrafico) {
  const caja = useRef<HTMLDivElement>(null);
  const serieVelas = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const alTerminar = useRef(p.alTerminarAnimacion);
  alTerminar.current = p.alTerminarAnimacion;
  const [animado, setAnimado] = useState(false);
  const despuesVisible = p.despues && (!p.animar || animado) ? p.despues : null;
  const hayVelas = velasDe(p.antes, p.temporalidad).length > 0;

  useEffect(() => {
    const velasAntes = velasDe(p.antes, p.temporalidad);
    if (!caja.current || velasAntes.length === 0) return;
    const c = p.colores;
    const chart = createChart(caja.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: c.fondo }, textColor: c.texto,
        fontFamily: "'JetBrains Mono Variable', monospace", fontSize: 11, attributionLogo: true,
      },
      grid: { vertLines: { color: c.cuadricula, visible: p.cuadricula }, horzLines: { color: c.cuadricula, visible: p.cuadricula } },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: { vertTouchDrag: false },       // en el móvil, arrastrar en vertical mueve la página
      rightPriceScale: { borderColor: c.cuadricula },
      timeScale: { borderColor: c.cuadricula, rightOffset: 4, timeVisible: true, tickMarkFormatter: marcaEje },
      localization: { locale: "es-ES", timeFormatter: (t: Time) => textoHora(t as number) },
    });
    const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
    const velas = despuesVisible ? unirVelas(velasAntes, despuesVisible) : velasAntes;
    const datos = velasGrafico(velas, momento, p.desfase);

    const serie = chart.addSeries(CandlestickSeries, {
      upColor: c.sube, downColor: c.baja, borderUpColor: c.sube, borderDownColor: c.baja, wickUpColor: c.sube, wickDownColor: c.baja,
      priceLineVisible: false, lastValueVisible: false,
      priceFormat: { type: "custom", minMove: 10 ** -p.antes.decimales, formatter: (v: number) => formatearDistancia(v, p.antes.unidad, p.antes.decimales) },
    });
    serie.setData(datos);
    serieVelas.current = serie;

    for (const l of lineasPrecio(p.antes, p.nivel)) {
      serie.createPriceLine({
        price: l.precio, title: l.titulo, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true,
        color: l.tipo === "objetivo" ? c.sube : l.tipo === "stop" ? c.baja : c.texto,
      });
    }
    const ultima = velasAntes[velasAntes.length - 1];
    serie.attachPrimitive(new MarcoSetup({ time: tiempoVela(momento, ultima[0], p.desfase), high: ultima[2], low: ultima[3] }, c.acento));
    if (p.despues && p.despues.length > 0) {
      const inicio = p.despues.find((v) => v[0] >= 0) ?? p.despues[0];
      serie.attachPrimitive(new ZonaDespues(tiempoVela(momento, inicio[0], p.desfase), c.acento));
    }

    const tiempos = datos.map((d) => d.time);
    let paneles = 0;
    p.indicadores.forEach((indicador, i) => {
      const panel = esDePanel(indicador) ? ++paneles : 0;
      seriesIndicador(indicador, velas, tiempos).forEach((parte, j) => {
        const color = c.lineas[(i + j) % c.lineas.length];
        const s = parte.tipo === "histograma"
          ? chart.addSeries(HistogramSeries, { color, priceLineVisible: false, lastValueVisible: false }, panel)
          : chart.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, panel);
        s.setData(parte.datos);
        for (const nivel of parte.niveles ?? []) {
          s.createPriceLine({ price: nivel, color: c.texto, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
        }
      });
    });
    chart.panes().slice(1).forEach((pane) => pane.setHeight(Math.round(p.alto * 0.22)));

    if (despuesVisible && p.toque) {
      const t = velaDelToque(velas, p.temporalidad, p.toque.minutos);
      if (t !== null) {
        createSeriesMarkers(serie, [{
          time: tiempoVela(momento, t, p.desfase), position: "inBar", shape: "circle",
          color: p.toque.lado === "objetivo" ? c.sube : c.baja, text: p.toque.lado === "objetivo" ? T.graficos.objetivo : T.graficos.stop,
        }]);
      }
    }
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, velasAntes.length - 100), to: velas.length + 4 });
    return () => {
      chart.remove();
      serieVelas.current = null;
    };
  }, [p.antes, p.temporalidad, despuesVisible, p.despues, p.indicadores, p.nivel, p.colores, p.cuadricula, p.desfase, p.toque, p.alto]);

  // Animación del resultado: el «después» entra vela a vela en unos 3 s.
  useEffect(() => {
    if (!p.animar || !p.despues || animado) return;
    const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
    const nuevas = velasGrafico(p.despues, momento, p.desfase);
    const { porPaso, intervalo } = pasosAnimacion(nuevas.length);
    if (porPaso === 0) {
      setAnimado(true);
      alTerminar.current?.();
      return;
    }
    let i = 0;
    const reloj = window.setInterval(() => {
      const serie = serieVelas.current;
      if (!serie) return;
      const hasta = Math.min(nuevas.length, i + porPaso);
      for (; i < hasta; i++) serie.update(nuevas[i]);   // misma hora: sustituye la vela a medio formar
      if (i >= nuevas.length) {
        window.clearInterval(reloj);
        setAnimado(true);
        alTerminar.current?.();
      }
    }, intervalo);
    return () => window.clearInterval(reloj);
  }, [p.animar, p.despues, animado, p.antes, p.desfase]);

  useEffect(() => {
    if (p.saltar > 0 && p.animar && p.despues && !animado) {
      setAnimado(true);
      alTerminar.current?.();
    }
  }, [p.saltar]);   // solo cuando se pulsa «saltar»

  return (
    <div role="figure" aria-label={p.etiqueta} className="relative w-full overflow-hidden rounded-lg" style={{ height: p.alto, background: p.colores.fondo }}>
      {hayVelas ? <div ref={caja} className="absolute inset-0" /> : <p className="grid h-full place-items-center text-sm text-gris">{T.graficos.sinVelas}</p>}
    </div>
  );
}
