import type { IndicadorGrafico, SetupAntes, Temporalidad, Vela } from "@app/nucleo";
import {
  type AutoscaleInfo, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, type IChartApi, type ISeriesApi, LineSeries, LineStyle, type Time,
  createChart, createSeriesMarkers,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { T } from "../textos";
import { pasosAnimacion } from "./animacion";
import {
  SEGUNDOS_TF, claveIndicador, decimalesIndicador, esDePanel, lineasPrecio, rangoVisible, seriesIndicador, tonosIndicadores, unirVelas, velaDelToque,
  velasDe, velasGrafico,
} from "./datos";
import { formatearNumero } from "./formato";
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
  alTocar?: () => void;            // al animar, en cuanto se dibuja la vela que toca el stop o el objetivo (una vez)
  toque: ToqueResultado | null;
  nivel: 1 | 2;
  colores: ColoresGrafico;
  cuadricula: boolean;
  indicadores: IndicadorGrafico[];
  tonos?: Record<string, number[]>;   // color de cada línea (posición en la paleta), el mismo en los tres gráficos; si no, por orden
  desfase: number;                 // minutos que se suman a UTC (zona del usuario)
  alto: number;
  etiqueta: string;
  titulos: boolean;                // «Entrada», «Stop» y «Objetivo» junto a sus líneas (en el móvil taparían las últimas velas)
}

/** Gráfico de velas del setup. Se vuelve a crear cuando cambian sus datos: es barato y evita estados a medias. */
export function Grafico(p: PropsGrafico) {
  const caja = useRef<HTMLDivElement>(null);
  const grafico = useRef<IChartApi | null>(null);
  const serieVelas = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const alTerminar = useRef(p.alTerminarAnimacion);
  alTerminar.current = p.alTerminarAnimacion;
  const alTocar = useRef(p.alTocar);
  alTocar.current = p.alTocar;
  const tocado = useRef(false);
  const avisarToque = () => {
    if (tocado.current) return;
    tocado.current = true;
    alTocar.current?.();
  };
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
        // sin el logo encima del gráfico: la atribución que pide la licencia está en Legal, con su enlace
        fontFamily: "'JetBrains Mono Variable', monospace", fontSize: 11, attributionLogo: false,
        panes: { separatorColor: c.cuadricula, separatorHoverColor: c.cuadricula, enableResize: false },
      },
      grid: { vertLines: { color: c.cuadricula, visible: p.cuadricula }, horzLines: { color: c.cuadricula, visible: p.cuadricula } },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: { vertTouchDrag: false },       // en el móvil, arrastrar en vertical mueve la página
      rightPriceScale: { borderColor: c.cuadricula },
      // el hueco a la derecha de la entrada lo pone `rangoVisible`; la librería no desplaza el gráfico al llegar velas
      timeScale: { borderColor: c.cuadricula, rightOffset: 4, shiftVisibleRangeOnNewBar: false, timeVisible: true, tickMarkFormatter: marcaEje },
      localization: { locale: "es-ES", timeFormatter: (t: Time) => textoHora(t as number) },
    });
    const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
    const velas = despuesVisible ? unirVelas(velasAntes, despuesVisible) : velasAntes;
    const datos = velasGrafico(velas, momento, p.desfase);

    const lineas = lineasPrecio(p.antes, p.nivel);
    const precios = lineas.map((l) => l.precio);
    const serie = chart.addSeries(CandlestickSeries, {
      upColor: c.sube, downColor: c.baja, borderUpColor: c.sube, borderDownColor: c.baja, wickUpColor: c.sube, wickDownColor: c.baja,
      priceLineVisible: false, lastValueVisible: false,
      // la unidad va una vez junto a las pestañas, no en cada número del eje
      priceFormat: { type: "custom", minMove: 10 ** -p.antes.decimales, formatter: (v: number) => formatearNumero(v, p.antes.decimales) },
      // la entrada, el stop y el objetivo siempre a la vista, aunque las velas no lleguen a ellos
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        if (!info?.priceRange) return info;
        const { minValue, maxValue } = info.priceRange;
        return { ...info, priceRange: { minValue: Math.min(minValue, ...precios), maxValue: Math.max(maxValue, ...precios) } };
      },
    });
    serie.setData(datos);
    grafico.current = chart;
    serieVelas.current = serie;

    for (const l of lineas) {
      serie.createPriceLine({
        price: l.precio, title: p.titulos ? l.titulo : "", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true,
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
    const porOrden = tonosIndicadores(p.indicadores);
    let paneles = 0;
    p.indicadores.forEach((indicador) => {
      if (indicador.tipo === "volumen") {
        // Dentro del gráfico de velas, como en TradingView: en el 20 % de abajo, con su propia escala (sin números) y
        // cada barra del color de su vela, a media opacidad para no tapar el precio.
        const volumen = chart.addSeries(HistogramSeries, {
          priceScaleId: "volumen", priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false,
        }, 0);
        volumen.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
        volumen.setData(velas.map((v, j) => ({ time: tiempos[j], value: v[5], color: `${v[4] >= v[1] ? c.sube : c.baja}80` })));
        return;
      }
      const panel = esDePanel(indicador) ? ++paneles : 0;
      const decimales = decimalesIndicador(indicador, p.antes.decimales);
      const priceFormat = { type: "custom" as const, minMove: 10 ** -decimales, formatter: (v: number) => formatearNumero(v, decimales, false) };
      const tonos = p.tonos?.[claveIndicador(indicador)] ?? porOrden[claveIndicador(indicador)];
      seriesIndicador(indicador, velas, tiempos).forEach((parte, j) => {
        const color = c.lineas[(tonos[j] ?? j) % c.lineas.length];
        const s = parte.tipo === "histograma"
          ? chart.addSeries(HistogramSeries, { color, priceFormat, priceLineVisible: false, lastValueVisible: false }, panel)
          : chart.addSeries(LineSeries, { color, priceFormat, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, panel);
        s.setData(parte.datos);
        for (const nivel of parte.niveles ?? []) {
          s.createPriceLine({ price: nivel, color: c.texto, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
        }
      });
    });
    chart.panes().slice(1).forEach((pane) => pane.setHeight(Math.round(p.alto * 0.27)));

    if (despuesVisible && p.toque) {
      const t = velaDelToque(velas, p.temporalidad, p.toque.minutos);
      if (t !== null) {
        createSeriesMarkers(serie, [{
          time: tiempoVela(momento, t, p.desfase), position: "inBar", shape: "circle",
          color: p.toque.lado === "objetivo" ? c.sube : c.baja, text: p.toque.lado === "objetivo" ? T.graficos.objetivo : T.graficos.stop,
        }]);
      }
    }
    chart.timeScale().setVisibleLogicalRange(rangoVisible(velasAntes.length, velas.length));
    return () => {
      chart.remove();
      grafico.current = null;
      serieVelas.current = null;
    };
  }, [p.antes, p.temporalidad, despuesVisible, p.despues, p.indicadores, p.tonos, p.nivel, p.colores, p.cuadricula, p.desfase, p.toque, p.alto, p.titulos]);

  // Animación del resultado: el «después» entra vela a vela en unos 3 s, rellenando el hueco a la derecha de la entrada.
  useEffect(() => {
    if (!p.animar || !p.despues || animado) return;
    const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
    const nuevas = velasGrafico(p.despues, momento, p.desfase);
    const { porPaso, intervalo } = pasosAnimacion(nuevas.length);
    // la vela del «después» en la que se tocó (la que contiene el minuto del toque), para avisar en cuanto se dibuje
    const segundo = p.toque ? Math.max(0, (p.toque.minutos - 1) * 60) : null;
    const velaToque = segundo === null ? -1
      : p.despues.findIndex((v) => v[0] <= segundo && segundo < v[0] + SEGUNDOS_TF[p.temporalidad]);
    if (porPaso === 0) {
      setAnimado(true);
      avisarToque();
      alTerminar.current?.();
      return;
    }
    let i = 0;
    const reloj = window.setInterval(() => {
      const serie = serieVelas.current;
      if (!serie) return;
      const hasta = Math.min(nuevas.length, i + porPaso);
      for (; i < hasta; i++) serie.update(nuevas[i]);   // misma hora: sustituye la vela a medio formar
      grafico.current?.timeScale().setVisibleLogicalRange(rangoVisible(velasDe(p.antes, p.temporalidad).length, serie.data().length));
      if (velaToque >= 0 && i > velaToque) avisarToque();
      if (i >= nuevas.length) {
        window.clearInterval(reloj);
        setAnimado(true);
        alTerminar.current?.();
      }
    }, intervalo);
    return () => window.clearInterval(reloj);
  }, [p.animar, p.despues, animado, p.antes, p.temporalidad, p.desfase]);

  useEffect(() => {
    if (p.saltar > 0 && p.animar && p.despues && !animado) {
      setAnimado(true);
      if (p.toque) avisarToque();
      alTerminar.current?.();
    }
  }, [p.saltar]);   // solo cuando se pulsa «saltar»

  return (
    <div role="figure" aria-label={p.etiqueta} className="relative w-full overflow-hidden rounded-lg" style={{ height: p.alto, background: p.colores.fondo }}>
      {hayVelas ? <div ref={caja} className="absolute inset-0" /> : <p className="grid h-full place-items-center text-sm text-gris">{T.graficos.sinVelas}</p>}
    </div>
  );
}
