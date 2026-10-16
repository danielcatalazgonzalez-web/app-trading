import type { SetupAntes, Vela } from "@app/nucleo";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Grafico, type PropsGrafico } from "./Grafico";
import { COLORES_GRAFICO } from "./temas";

// Lo que el gráfico pide a lightweight-charts (sin lienzo en jsdom): sus opciones, sus series y sus líneas de precio.
type Opciones = Record<string, any>;
interface SerieFalsa { opciones: Opciones; panel: number; lineas: Opciones[]; datos: Opciones[]; escala?: Opciones; autoescala: boolean[]; verticales: Opciones[] }
const { graficos, series, rangos, marcas } = vi.hoisted(() => ({
  graficos: [] as Opciones[], series: [] as SerieFalsa[], rangos: [] as Opciones[], marcas: [] as Opciones[][],
}));
vi.mock("lightweight-charts", async (original) => {
  const real = await original<typeof import("lightweight-charts")>();
  return {
    ...real,
    createChart: (_caja: HTMLElement, opciones: Opciones) => {
      graficos.push(opciones);
      return {
        addSeries: (_tipo: unknown, opciones: Opciones, panel = 0) => {
          const s: SerieFalsa = { opciones, panel, lineas: [], datos: [], autoescala: [], verticales: [] };
          series.push(s);
          return {
            setData: (d: Opciones[]) => { s.datos = d; }, attachPrimitive() {}, createPriceLine: (l: Opciones) => s.lineas.push(l),
            update: (v: Opciones) => { s.datos = [...s.datos.filter((d) => d.time !== v.time), v]; },   // misma hora: la sustituye
            data: () => s.datos,
            priceScale: () => ({
              applyOptions: (o: Opciones) => { s.escala = o; },
              getVisibleRange: () => ({ from: -10, to: 50 }),
              setAutoScale: (si: boolean) => s.autoescala.push(si),
              setVisibleRange: (r: Opciones) => s.verticales.push(r),
            }),
          };
        },
        panes: () => [{ setHeight() {} }, { setHeight() {} }, { setHeight() {} }],
        timeScale: () => ({ setVisibleLogicalRange: (r: Opciones) => rangos.push(r) }),
        remove() {},
      };
    },
    createSeriesMarkers: (_serie: unknown, m: Opciones[]) => { marcas.push(m); },
  };
});

const velas = Array.from({ length: 40 }, (_, i) => [(i - 40) * 300, i, i + 1, i - 1, i, 0]);
// con volumen: las pares suben (cierre > apertura) y las impares bajan
const conVolumen = Array.from({ length: 40 }, (_, i) => [(i - 40) * 300, i, i + 2, i - 2, i % 2 ? i - 1 : i + 1, 100 + i]);
const antes = {
  id: "s", nombre: "USD/JPY", estilo: "intradia", estrategia: "cruce_macd", direccion: "compra", unidad: "pips", decimales: 1,
  stop: 8.1, objetivo: 12.1, ratio: 1.5, dia_semana: 2, hora_utc: "00:50", velas: { M5: velas },
} as unknown as SetupAntes;
const props = (cambios: Partial<PropsGrafico> = {}): PropsGrafico => ({
  antes, temporalidad: "M5", despues: null, animar: false, saltar: 0, toque: null, nivel: 1, colores: COLORES_GRAFICO.oscuro,
  cuadricula: false, indicadores: [], desfase: 0, alto: 300, etiqueta: "Gráfico", titulos: true, ...cambios,
});
const formato = (s: SerieFalsa) => s.opciones.priceFormat.formatter as (v: number) => string;

beforeEach(() => {
  graficos.length = 0;
  series.length = 0;
  rangos.length = 0;
  marcas.length = 0;
});
// la animación va al ritmo de los fotogramas: también se simulan
const relojFalso = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "Date", "performance"] });
afterEach(() => vi.useRealTimers());

describe("gráfico de velas", () => {
  it("al empezar, la entrada a tres cuartos del ancho: a su derecha, un hueco para las etiquetas y para ver", () => {
    render(<Grafico {...props()} />);
    expect(rangos).toEqual([{ from: 0, to: 52 }]);   // 40 velas de antes y 13 de hueco
    expect(graficos[0].timeScale.shiftVisibleRangeOnNewBar).toBe(false);   // el hueco lo lleva el gráfico, no la librería
  });

  it("al revelar, el «después» rellena el hueco y luego abre el gráfico, sin saltos ni al terminar", () => {
    relojFalso();
    const despues = Array.from({ length: 30 }, (_, i): Vela => [i * 300, i, i + 1, i - 1, i, 0]);
    const alTerminar = vi.fn();
    const p = props({ despues, animar: true, alTerminarAnimacion: alTerminar });
    const { rerender } = render(<Grafico {...p} />);
    act(() => vi.advanceTimersByTime(5000));
    rerender(<Grafico {...p} animar={false} />);   // la pantalla deja de pedir animación al terminar
    expect(rangos[0]).toEqual({ from: 0, to: 52 });
    expect(rangos.at(-1)).toEqual({ from: 0, to: 79 });   // 70 velas y 10 de hueco (un octavo del ancho)
    for (const r of rangos) expect(r.from).toBe(0);    // la entrada no se mueve
    const finales = rangos.map((r) => r.to);
    expect(finales).toEqual([...finales].sort((a, b) => a - b));   // solo se abre, nunca vuelve atrás
    expect(finales.filter((t) => t === 52).length).toBeGreaterThan(1);   // las primeras rellenan el hueco sin abrirlo
    expect(graficos).toHaveLength(1);                  // al terminar no se rehace: no hay salto final
    expect(series[0].datos).toHaveLength(70);
    expect(alTerminar).toHaveBeenCalledTimes(1);
  });

  it("sin velas en esa temporalidad no hay nada que animar: avisa de que ha terminado al momento (el resultado no se queda esperando)", () => {
    const alTerminar = vi.fn();
    const sinVelas = { ...antes, velas: {} } as unknown as SetupAntes;
    const despues = Array.from({ length: 5 }, (_, i): Vela => [i * 300, i, i + 1, i - 1, i, 0]);
    render(<Grafico {...props({ antes: sinVelas, despues, animar: true, alTerminarAnimacion: alTerminar })} />);
    expect(alTerminar).toHaveBeenCalledTimes(1);
  });

  it("la escala vertical se lleva a mano mientras se anima (se desliza, sin saltos) y al acabar vuelve a ser automática", () => {
    relojFalso();
    // el «después» se dispara hacia arriba: la escala tiene que subir poco a poco, no de golpe
    const despues = Array.from({ length: 30 }, (_, i): Vela => [i * 300, 40 + i * 3, 42 + i * 3, 39 + i * 3, 41 + i * 3, 0]);
    render(<Grafico {...props({ despues, animar: true })} />);
    act(() => vi.advanceTimersByTime(5000));
    const velasS = series[0];
    expect(velasS.autoescala).toEqual([false, true]);
    const techos = velasS.verticales.map((r) => r.to);
    expect(techos.length).toBeGreaterThan(10);
    for (let i = 1; i < techos.length; i++) expect(techos[i] - techos[i - 1]).toBeLessThan(15);   // pasos pequeños, nunca un salto
    expect(techos.at(-1)).toBeGreaterThan(techos[0] + 40);   // y llega arriba
  });

  it("los indicadores crecen con las velas (no aparecen de golpe al final) y la marca del toque sale en el toque", () => {
    relojFalso();
    const despues = Array.from({ length: 30 }, (_, i): Vela => [i * 300, i, i + 1, i - 1, i, 0]);
    const alTocar = vi.fn();
    render(<Grafico {...props({ despues, animar: true, indicadores: [{ tipo: "ema", periodo: 5 }], toque: { minutos: 46, lado: "objetivo" }, alTocar })} />);
    const ema = series.find((s) => s.opciones.lineWidth === 2)!;
    const alEmpezar = ema.datos.length;
    act(() => vi.advanceTimersByTime(300));
    expect(alTocar).not.toHaveBeenCalled();
    expect(marcas).toHaveLength(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(ema.datos.length).toBeGreaterThan(alEmpezar);
    expect(alTocar).toHaveBeenCalledTimes(1);
    expect(marcas).toHaveLength(1);
    expect(marcas[0][0].text).toBe("Objetivo");
  });

  it("sin el logo de TradingView encima (la atribución está en Legal) y con un separador de paneles discreto", () => {
    render(<Grafico {...props()} />);
    expect(graficos[0].layout.attributionLogo).toBe(false);
    expect(graficos[0].layout.panes).toMatchObject({ separatorColor: COLORES_GRAFICO.oscuro.cuadricula, enableResize: false });
  });

  it("el eje de precios va sin la unidad en cada número: «+5,0», «−10,0»", () => {
    render(<Grafico {...props()} />);
    expect(formato(series[0])(5)).toBe("+5,0");
    expect(formato(series[0])(-10)).toBe("−10,0");
  });

  it("las líneas de entrada, objetivo y stop llevan nombre solo si se pide (en el móvil, solo su etiqueta de color en el eje)", () => {
    const { unmount } = render(<Grafico {...props()} />);
    expect(series[0].lineas.map((l) => l.title)).toEqual(["Entrada", "Objetivo", "Stop"]);
    unmount();
    series.length = 0;
    render(<Grafico {...props({ titulos: false })} />);
    expect(series[0].lineas.map((l) => l.title)).toEqual(["", "", ""]);
    expect(series[0].lineas.every((l) => l.axisLabelVisible)).toBe(true);
  });

  it("la escala de precios siempre incluye la entrada, el stop y el objetivo (aunque las velas no lleguen)", () => {
    render(<Grafico {...props()} />);
    const escala = series[0].opciones.autoscaleInfoProvider as (original: () => unknown) => any;
    expect(escala(() => ({ priceRange: { minValue: -2, maxValue: 3 } })).priceRange).toEqual({ minValue: -8.1, maxValue: 12.1 });
    expect(escala(() => ({ priceRange: { minValue: -20, maxValue: 30 } })).priceRange).toEqual({ minValue: -20, maxValue: 30 });
    expect(escala(() => null)).toBeNull();
  });

  it("el volumen va dentro del gráfico de velas: abajo, con su propia escala, y cada barra del color de su vela", () => {
    render(<Grafico {...props({ antes: { ...antes, velas: { M5: conVolumen } } as unknown as SetupAntes, indicadores: [{ tipo: "volumen" }] })} />);
    const volumen = series.find((s) => s.opciones.priceScaleId === "volumen")!;
    expect(volumen.panel).toBe(0);
    expect(volumen.escala).toMatchObject({ scaleMargins: { top: 0.8, bottom: 0 } });
    expect(volumen.datos[0]).toMatchObject({ value: 100, color: `${COLORES_GRAFICO.oscuro.sube}80` });
    expect(volumen.datos[1]).toMatchObject({ value: 101, color: `${COLORES_GRAFICO.oscuro.baja}80` });
    expect(series.some((s) => s.panel > 0)).toBe(false);   // ningún panel aparte
  });

  it("cada línea con su color fijo: el que le dan (los mismos en los tres gráficos y en los chips) o, si no, por orden", () => {
    const emas = [{ tipo: "ema", periodo: 21 }, { tipo: "ema", periodo: 50 }, { tipo: "ema", periodo: 200 }] as const;
    const { lineas } = COLORES_GRAFICO.oscuro;
    const { unmount } = render(<Grafico {...props({ indicadores: [emas[1], emas[2]], tonos: { "ema-21": [0], "ema-50": [1], "ema-200": [2] } })} />);
    expect(series.slice(1).map((s) => s.opciones.color)).toEqual([lineas[1], lineas[2]]);   // sin la EMA 21, la 50 sigue gris
    unmount();
    series.length = 0;
    render(<Grafico {...props({ indicadores: [{ tipo: "bollinger", periodo: 20, desviaciones: 2 }, emas[0]] })} />);
    expect(series.slice(1).map((s) => s.opciones.color)).toEqual([lineas[0], lineas[1], lineas[2], lineas[3]]);
  });

  it("los paneles de indicador con números en español: el RSI sin decimales y el MACD con los del activo", () => {
    render(<Grafico {...props({ indicadores: [{ tipo: "rsi", periodo: 14 }, { tipo: "macd", rapida: 12, lenta: 26, senal: 9 }] })} />);
    const rsi = series.filter((s) => s.panel === 1);
    const macd = series.filter((s) => s.panel === 2);
    expect(rsi.length).toBeGreaterThan(0);
    expect(macd.length).toBeGreaterThan(0);
    for (const s of rsi) expect(formato(s)(70)).toBe("70");
    for (const s of macd) expect(formato(s)(-0.5)).toBe("−0,5");
  });
});
