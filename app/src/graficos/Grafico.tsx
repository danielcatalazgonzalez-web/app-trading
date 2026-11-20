import type { IndicadorGrafico, SetupAntes, Temporalidad, Vela } from "@app/nucleo";
import {
  type AutoscaleInfo, type CandlestickData, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, type IChartApi, type IRange,
  type ISeriesApi, LineSeries, LineStyle, type SeriesType, type Time, type UTCTimestamp, createChart, createSeriesMarkers,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { T } from "../textos";
import {
  SEGUNDOS_TF, claveIndicador, decimalesIndicador, esDePanel, fraccionPanel, lineasPrecio, rangoVisible, seriesIndicador, tonosIndicadores, unirVelas, velaDelToque,
  velasDe, velasGrafico,
} from "./datos";
import { formatearNumero } from "./formato";
import { MarcoSetup, ZonaDespues } from "./marco";
import { type ColoresGrafico, textoSobre } from "./temas";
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
  velasD1?: Vela[];                // las D1 para los niveles del día, con su «después» si ya llegó; si no, las del «antes»
}

// Lo que tarda en dibujarse el «después»: al ritmo de unos 45 ms por vela, entre 0,7 y 3 s (cortado en el toque,
// puede tener una vela o cientos; con una duración fija, las pocas irían a cámara lenta).
const duracionAnimacion = (velas: number) => Math.min(3000, Math.max(700, velas * 45));
const SUAVIDAD_ESCALA = 140;    // ms: cuánto tarda la escala vertical en acercarse a su nuevo rango (sin saltos)

/** Un indicador (o el volumen) con todos sus puntos, que se van añadiendo al ritmo de las velas. */
interface Creciente { serie: ISeriesApi<SeriesType>; puntos: { time: UTCTimestamp }[]; siguiente: number }

/** Máximo y mínimo de las velas dibujadas entre dos índices, junto con los precios que siempre se ven. */
function rangoCrudo(datos: readonly CandlestickData<Time>[], desde: number, hasta: number, precios: number[]) {
  let min = Math.min(...precios);
  let max = Math.max(...precios);
  for (let j = desde; j <= hasta; j++) {
    const v = datos[j];
    if (!v) continue;
    if (v.low < min) min = v.low;
    if (v.high > max) max = v.high;
  }
  return { min, max };
}

/**
 * Gráfico de velas del setup. Se crea cuando cambian sus datos (es barato y evita estados a medias), pero nunca al
 * terminar la animación: el «después» entra vela a vela (con sus indicadores) en el mismo gráfico, la escala vertical
 * se desliza hasta su nuevo rango en vez de saltar, y la marca de stop u objetivo sale en el instante del toque.
 */
export function Grafico(p: PropsGrafico) {
  const caja = useRef<HTMLDivElement>(null);
  const grafico = useRef<IChartApi | null>(null);
  const serieVelas = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const crecientes = useRef<Creciente[]>([]);
  const ponerMarca = useRef<() => void>(() => {});
  const alTerminar = useRef(p.alTerminarAnimacion);
  alTerminar.current = p.alTerminarAnimacion;
  const alTocar = useRef(p.alTocar);
  alTocar.current = p.alTocar;
  const [animado, setAnimado] = useState(false);
  const dibujadas = useRef(0);   // velas del «después» ya dibujadas: si el gráfico se rehace a mitad, sigue desde ahí
  const tocado = useRef(false);
  const marco = useRef(0);
  const animando = p.animar && !!p.despues && !animado;
  const animandoRef = useRef(animando);
  animandoRef.current = animando;
  const hayVelas = velasDe(p.antes, p.temporalidad).length > 0;

  const tocar = () => {
    if (tocado.current) return;
    tocado.current = true;
    ponerMarca.current();
    alTocar.current?.();
  };

  useEffect(() => {
    const velasAntes = velasDe(p.antes, p.temporalidad);
    if (!caja.current || velasAntes.length === 0) return;
    const c = p.colores;
    const chart = createChart(caja.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: c.fondo }, textColor: c.texto,
        // sin el logo encima del gráfico: la atribución que pide la licencia está en Legal, con su enlace
        fontFamily: "'Archivo Variable', system-ui, sans-serif", fontSize: 11, attributionLogo: false,
        panes: { separatorColor: c.cuadricula, separatorHoverColor: c.cuadricula, enableResize: false },
      },
      grid: { vertLines: { color: c.cuadricula, visible: p.cuadricula }, horzLines: { color: c.cuadricula, visible: p.cuadricula } },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: { vertTouchDrag: false },       // en el móvil, arrastrar en vertical mueve la página
      rightPriceScale: { borderColor: c.cuadricula },
      // el hueco a la derecha de la entrada lo pone `rangoVisible`; la librería no desplaza el gráfico al llegar velas
      // con el borde izquierdo fijo, la librería mete dentro la primera etiqueta del eje (si no, «3:00» por «23:00»)
      timeScale: { borderColor: c.cuadricula, rightOffset: 4, shiftVisibleRangeOnNewBar: false, timeVisible: true, tickMarkFormatter: marcaEje,
                   fixLeftEdge: true },
      localization: { locale: "es-ES", timeFormatter: (t: Time) => textoHora(t as number) },
    });
    const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
    const todas = p.despues ? unirVelas(velasAntes, p.despues) : velasAntes;
    // lo que se ve al crearlo: todo o, mientras se anima, lo de antes más lo ya dibujado del «después»
    const enAnimacion = animandoRef.current && !!p.despues;
    const velas = !p.despues ? velasAntes : enAnimacion ? unirVelas(velasAntes, p.despues.slice(0, dibujadas.current)) : todas;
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
        // DESIGN.md (Gráfico, Niveles): la etiqueta del eje en el color de su línea con texto «sobre-color»; la de la
        // entrada, en hundido con tinta-2
        ...(l.tipo === "entrada"
          ? { axisLabelColor: c.etiquetaEntrada, axisLabelTextColor: c.textoEntrada }
          : { axisLabelTextColor: textoSobre(l.tipo === "objetivo" ? c.sube : c.baja) }),
      });
    }
    const ultima = velasAntes[velasAntes.length - 1];
    serie.attachPrimitive(new MarcoSetup({ time: tiempoVela(momento, ultima[0], p.desfase), high: ultima[2], low: ultima[3] }, c.acento));
    if (p.despues && p.despues.length > 0) {
      const inicio = p.despues.find((v) => v[0] >= 0) ?? p.despues[0];
      serie.attachPrimitive(new ZonaDespues(tiempoVela(momento, inicio[0], p.desfase), c.acento));
    }

    // Indicadores: con lo dibujado; mientras se anima, también con todas las velas, para alargarlos al ritmo de ellas
    // (desde la primera vela del «después» que falta por dibujar, que puede sustituir a la última a medio formar).
    const tiempos = datos.map((d) => d.time);
    const tiemposTodas = enAnimacion ? velasGrafico(todas, momento, p.desfase).map((d) => d.time) : tiempos;
    const pendiente = enAnimacion && p.despues ? p.despues[dibujadas.current] : undefined;
    const desdeTiempo = pendiente ? tiempoVela(momento, pendiente[0], p.desfase) : Number.POSITIVE_INFINITY;
    const crecer = (s: ISeriesApi<SeriesType>, puntos: { time: UTCTimestamp }[]) => {
      if (!enAnimacion) return;
      const siguiente = puntos.findIndex((x) => x.time >= desdeTiempo);
      crecientes.current.push({ serie: s, puntos, siguiente: siguiente < 0 ? puntos.length : siguiente });
    };
    crecientes.current = [];
    const porOrden = tonosIndicadores(p.indicadores);
    const contexto = { temporalidad: p.temporalidad, d1: p.velasD1 ?? velasDe(p.antes, "D1"), colores: { sube: c.sube, baja: c.baja } };
    let paneles = 0;
    p.indicadores.forEach((indicador) => {
      if (indicador.tipo === "volumen") {
        // Dentro del gráfico de velas, como en TradingView: en el 20 % de abajo, con su propia escala (sin números) y
        // cada barra del color de su vela, a media opacidad para no tapar el precio.
        const volumen = chart.addSeries(HistogramSeries, {
          priceScaleId: "volumen", priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false,
        }, 0);
        volumen.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
        const barra = (v: Vela, time: UTCTimestamp) => ({ time, value: v[5], color: `${v[4] >= v[1] ? c.sube : c.baja}80` });
        volumen.setData(velas.map((v, j) => barra(v, tiempos[j])));
        crecer(volumen, todas.map((v, j) => barra(v, tiemposTodas[j])));
        return;
      }
      const panel = esDePanel(indicador) ? ++paneles : 0;
      const decimales = decimalesIndicador(indicador, p.antes.decimales);
      const priceFormat = { type: "custom" as const, minMove: 10 ** -decimales, formatter: (v: number) => formatearNumero(v, decimales, false) };
      const tonos = p.tonos?.[claveIndicador(indicador)] ?? porOrden[claveIndicador(indicador)];
      const completas = enAnimacion ? seriesIndicador(indicador, todas, tiemposTodas, contexto) : null;
      seriesIndicador(indicador, velas, tiempos, contexto).forEach((parte, j) => {
        const tono = tonos[parte.tono ?? j];
        const color = parte.color ?? c.lineas[(tono ?? j) % c.lineas.length];
        // el SAR, en puntos; los niveles del día, con su etiqueta en el eje («PP», «R1»…), salvo en el móvil, donde
        // taparía las últimas velas (como los nombres de entrada, stop y objetivo): allí queda solo el valor
        const forma = {
          ...(parte.estilo === "puntos" ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 2 } : {}),
          ...(parte.sinEscala ? { autoscaleInfoProvider: () => null } : {}),
        };
        const s = parte.tipo === "histograma"
          ? chart.addSeries(HistogramSeries, { color, priceFormat, priceLineVisible: false, lastValueVisible: false }, panel)
          : chart.addSeries(LineSeries, {
            color, priceFormat, lineWidth: parte.ancho ?? 2, priceLineVisible: false, lastValueVisible: !!parte.titulo, title: p.titulos ? parte.titulo ?? "" : "",
            crosshairMarkerVisible: false, ...forma,
          }, panel);
        s.setData(parte.datos);
        if (completas) crecer(s as ISeriesApi<SeriesType>, completas[j].datos as { time: UTCTimestamp }[]);
        for (const nivel of parte.niveles ?? []) {
          s.createPriceLine({ price: nivel, color: c.texto, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
        }
      });
    });
    // por proporciones: fijar píxeles panel a panel le quita alto al de al lado
    const fraccion = fraccionPanel(paneles);
    chart.panes().forEach((pane, j) => pane.setStretchFactor(j === 0 ? 1 - paneles * fraccion : fraccion));

    // la marca del stop o del objetivo, en su vela: al crearlo si ya se ve todo; si se anima, en el instante del toque
    ponerMarca.current = () => {
      if (!p.despues || !p.toque) return;
      const t = velaDelToque(todas, p.temporalidad, p.toque.minutos);
      if (t === null) return;
      createSeriesMarkers(serie, [{
        time: tiempoVela(momento, t, p.desfase), position: "inBar", shape: "circle",
        color: p.toque.lado === "objetivo" ? c.sube : c.baja, text: p.toque.lado === "objetivo" ? T.graficos.objetivo : T.graficos.stop,
      }]);
    };
    if (p.despues && (!enAnimacion || tocado.current)) ponerMarca.current();
    chart.timeScale().setVisibleLogicalRange(rangoVisible(velasAntes.length, velas.length));
    return () => {
      chart.remove();
      grafico.current = null;
      serieVelas.current = null;
    };
  }, [p.antes, p.temporalidad, p.despues, p.indicadores, p.tonos, p.nivel, p.colores, p.cuadricula, p.desfase, p.toque, p.alto, p.titulos, p.velasD1]);

  // Animación del resultado: el «después» entra vela a vela en unos 3 s (al ritmo del reloj, no a saltos), rellenando
  // el hueco a la derecha de la entrada; la escala vertical se desliza hasta lo que piden las velas nuevas y, al
  // terminar y posarse, vuelve a ser automática.
  useEffect(() => {
    if (!p.animar || !p.despues || !animandoRef.current) return;
    const serie0 = serieVelas.current;
    if (!serie0) {   // sin velas en esta temporalidad no hay gráfico: nada que animar, el resultado no espera
      setAnimado(true);
      alTerminar.current?.();
      return;
    }
    const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
    const nuevas = velasGrafico(p.despues, momento, p.desfase);
    const total = nuevas.length;
    const duracion = duracionAnimacion(total);
    const nAntes = velasDe(p.antes, p.temporalidad).length;
    const segundo = p.toque ? Math.max(0, (p.toque.minutos - 1) * 60) : null;
    const velaToque = segundo === null ? -1
      : p.despues.findIndex((v) => v[0] <= segundo && segundo < v[0] + SEGUNDOS_TF[p.temporalidad]);
    const terminar = () => {
      if (p.toque) tocar();
      setAnimado(true);
      alTerminar.current?.();
    };
    if (total === 0) {
      terminar();
      return;
    }
    const precios = lineasPrecio(p.antes, p.nivel).map((l) => l.precio);
    // Los márgenes que pone la autoescala (arriba y abajo), para imitarla mientras la escala se lleva a mano. Se miden
    // en el primer fotograma de cada serie, ya dibujada (justo al crearla, el rango aún no es el bueno).
    let arriba = 0.2;
    let abajo = 0.1;
    const aVisible = ({ min, max }: { min: number; max: number }): IRange<number> => {
      const todo = (max - min) / Math.max(0.2, 1 - arriba - abajo);
      return { from: min - todo * abajo, to: max + todo * arriba };
    };
    const tomarEscala = (serie: ISeriesApi<"Candlestick">) => {
      const inicial = serie.priceScale().getVisibleRange();
      const datos = serie.data() as CandlestickData<Time>[];
      const vista = rangoVisible(nAntes, datos.length);
      const crudo = rangoCrudo(datos, Math.max(0, Math.floor(vista.from)), datos.length - 1, precios);
      const alto = inicial ? inicial.to - inicial.from : 0;
      if (inicial && alto > 0) {
        arriba = Math.max(0, (inicial.to - crudo.max) / alto);
        abajo = Math.max(0, (crudo.min - inicial.from) / alto);
      }
      return inicial ?? aVisible(crudo);
    };
    let mostrado: IRange<number> = { from: 0, to: 1 };
    let aMano: ISeriesApi<"Candlestick"> | null = null;   // la serie cuya escala se lleva a mano (si el gráfico se rehace, la nueva)

    let comienzo: number | null = null;
    let previo = 0;
    let avisado = false;
    let espera = 2;   // fotogramas para que el gráfico recién creado se dibuje antes de medir su escala
    const paso = (ahora: number) => {
      const serie = serieVelas.current;
      const chart = grafico.current;
      if (!serie || !chart || espera-- > 0) {
        marco.current = requestAnimationFrame(paso);
        return;
      }
      const escala = serie.priceScale();
      if (aMano !== serie) {
        mostrado = tomarEscala(serie);
        escala.setAutoScale(false);
        aMano = serie;
      }
      if (comienzo === null) {
        comienzo = ahora - (dibujadas.current / total) * duracion;
        previo = ahora;
      }
      // hacia abajo: la última vela llega al final de la duración (con una sola, hay un instante de espera antes del toque)
      const hasta = Math.min(total, Math.floor(((ahora - comienzo) / duracion) * total));
      for (; dibujadas.current < hasta; dibujadas.current++) serie.update(nuevas[dibujadas.current]);   // misma hora: sustituye la vela a medio formar
      const ultimo = nuevas[dibujadas.current - 1]?.time;
      if (ultimo !== undefined) {
        for (const cr of crecientes.current) {
          while (cr.siguiente < cr.puntos.length && cr.puntos[cr.siguiente].time <= ultimo) cr.serie.update(cr.puntos[cr.siguiente++]);
        }
      }
      const datos = serie.data() as CandlestickData<Time>[];
      const vista = rangoVisible(nAntes, datos.length);
      chart.timeScale().setVisibleLogicalRange(vista);
      const destino = aVisible(rangoCrudo(datos, Math.max(0, Math.floor(vista.from)), datos.length - 1, precios));
      const k = 1 - Math.exp(-(ahora - previo) / SUAVIDAD_ESCALA);
      mostrado = { from: mostrado.from + (destino.from - mostrado.from) * k, to: mostrado.to + (destino.to - mostrado.to) * k };
      escala.setVisibleRange(mostrado);
      previo = ahora;
      if (velaToque >= 0 && dibujadas.current > velaToque) tocar();
      if (dibujadas.current >= total) {
        const posado = Math.abs(destino.from - mostrado.from) + Math.abs(destino.to - mostrado.to) < (destino.to - destino.from) * 0.004;
        if (posado && !avisado) {
          avisado = true;
          escala.setAutoScale(true);
          terminar();
          return;
        }
      }
      marco.current = requestAnimationFrame(paso);
    };
    marco.current = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(marco.current);
  }, [p.animar, p.despues, p.antes, p.temporalidad, p.desfase]);

  // «Saltar animación»: todo lo que falta, de golpe, y la escala automática
  useEffect(() => {
    if (!(p.saltar > 0 && p.animar && p.despues && animandoRef.current)) return;
    cancelAnimationFrame(marco.current);
    const serie = serieVelas.current;
    if (serie) {
      const momento = momentoSetup(p.antes.dia_semana, p.antes.hora_utc);
      const nuevas = velasGrafico(p.despues, momento, p.desfase);
      for (; dibujadas.current < nuevas.length; dibujadas.current++) serie.update(nuevas[dibujadas.current]);
      for (const cr of crecientes.current) while (cr.siguiente < cr.puntos.length) cr.serie.update(cr.puntos[cr.siguiente++]);
      grafico.current?.timeScale().setVisibleLogicalRange(rangoVisible(velasDe(p.antes, p.temporalidad).length, serie.data().length));
      serie.priceScale().setAutoScale(true);
    }
    if (p.toque) tocar();
    setAnimado(true);
    alTerminar.current?.();
  }, [p.saltar]);   // solo cuando se pulsa «saltar»

  return (
    <div role="figure" aria-label={p.etiqueta} className="relative w-full overflow-hidden rounded-lg" style={{ height: p.alto, background: p.colores.fondo }}>
      {hayVelas ? <div ref={caja} className="absolute inset-0" /> : <p className="grid h-full place-items-center text-sm text-gris">{T.graficos.sinVelas}</p>}
    </div>
  );
}
