import type { SetupAntes } from "@app/nucleo";
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Grafico, type PropsGrafico } from "./Grafico";
import { COLORES_GRAFICO } from "./temas";

// Lo que el gráfico pide a lightweight-charts (sin lienzo en jsdom): sus opciones, sus series y sus líneas de precio.
type Opciones = Record<string, any>;
interface SerieFalsa { opciones: Opciones; panel: number; lineas: Opciones[]; datos: Opciones[]; escala?: Opciones }
const { graficos, series } = vi.hoisted(() => ({ graficos: [] as Opciones[], series: [] as SerieFalsa[] }));
vi.mock("lightweight-charts", async (original) => {
  const real = await original<typeof import("lightweight-charts")>();
  return {
    ...real,
    createChart: (_caja: HTMLElement, opciones: Opciones) => {
      graficos.push(opciones);
      return {
        addSeries: (_tipo: unknown, opciones: Opciones, panel = 0) => {
          const s: SerieFalsa = { opciones, panel, lineas: [], datos: [] };
          series.push(s);
          return {
            setData: (d: Opciones[]) => { s.datos = d; }, update() {}, attachPrimitive() {}, createPriceLine: (l: Opciones) => s.lineas.push(l),
            priceScale: () => ({ applyOptions: (o: Opciones) => { s.escala = o; } }),
          };
        },
        panes: () => [{ setHeight() {} }, { setHeight() {} }, { setHeight() {} }],
        timeScale: () => ({ setVisibleLogicalRange() {} }),
        remove() {},
      };
    },
    createSeriesMarkers: () => {},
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
});

describe("gráfico de velas", () => {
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
