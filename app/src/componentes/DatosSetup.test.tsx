import type { SetupAntes } from "@app/nucleo";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DatosSetup } from "./DatosSetup";

const antes = (cambios: Partial<SetupAntes> = {}) => ({
  id: "s", activo: "usdjpy", nombre: "USD/JPY", estilo: "intradia", estrategia: "cruce_macd", direccion: "compra", unidad: "pips", decimales: 1,
  stop: 8.1, objetivo: 12.1, ratio: 1.5, dia_semana: 2, hora_utc: "00:50", velas: {}, ...cambios,
}) as unknown as SetupAntes;
const dato = (nombre: string) => screen.getByText(nombre, { selector: "dt" }).nextElementSibling as HTMLElement;

describe("datos del setup", () => {
  it("nivel 1: la dirección con el activo, la línea gris y stop, objetivo y ratio en tres columnas", () => {
    render(<DatosSetup antes={antes()} nivel={1} zona="UTC" />);
    expect(screen.getByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByText("USD/JPY")).toBeInTheDocument();
    // sin día de la semana: el catálogo lo lleva fijo para no dar pistas de la fecha (auditoría del 2026-11-04, §3.2.3)
    expect(screen.getByText("Intradía · Cruce de MACD · 00:50")).toBeInTheDocument();
    // en euros con 1 lote (8,1 pips × 1.000 ¥ × 0,0058) y, entre paréntesis, la distancia
    expect(dato("Stop")).toHaveTextContent("−47 € (−8,1 pips)");
    expect(within(dato("Stop")).getByText("(−8,1 pips)")).toBeInTheDocument();
    expect(dato("Objetivo")).toHaveTextContent("+70 € (+12,1 pips)");
    expect(dato("Ratio")).toHaveTextContent("1:1,5");
    expect(screen.getByText("1 lote = 100.000 USD · cambio aproximado")).toBeInTheDocument();
    // el resultado descuenta el spread y el objetivo no: dicho aquí, «+70 €» y luego «+64 €» no parece un robo
    // (auditoría del 2026-11-04, §3.4.2). Con su cifra: 1,2 pips × 1.000 ¥ × 0,0058 y 1,2 ÷ 8,1 = 0,15 R, en gris
    expect(screen.getByText("Spread ≈ −6,96 € (0,1 R) al cerrar")).toHaveClass("text-gris");
    expect(screen.queryByText(/Sin contar el spread/)).not.toBeInTheDocument();
  });

  it("en una venta, el stop va arriba (+) y el objetivo abajo (−), pero el stop sigue siendo una pérdida y el objetivo una ganancia", () => {
    render(<DatosSetup antes={antes({ direccion: "venta" })} nivel={1} zona="UTC" />);
    expect(screen.getByText("VENTA")).toBeInTheDocument();
    expect(dato("Stop")).toHaveTextContent("−47 € (+8,1 pips)");
    expect(dato("Objetivo")).toHaveTextContent("+70 € (−12,1 pips)");
  });

  it("nivel 2: sin dirección; stop y objetivo con ± y la nota de que van a ambos lados", () => {
    render(<DatosSetup antes={antes()} nivel={2} zona="UTC" />);
    expect(screen.queryByText("COMPRA")).not.toBeInTheDocument();
    expect(dato("Stop")).toHaveTextContent("±47 € (±8,1 pips)");
    expect(dato("Objetivo")).toHaveTextContent("±70 € (±12,1 pips)");
    expect(screen.getByText(/a ambos lados/)).toBeInTheDocument();
    expect(screen.getByText("Spread ≈ −6,96 € (0,1 R) al cerrar")).toBeInTheDocument();   // se paga en los dos lados: sin ±
  });

  it("sin euros (en el fondeo los $ dependen del riesgo elegido) o con un activo sin lote conocido: en R, con la distancia", () => {
    const { unmount } = render(<DatosSetup antes={antes()} nivel={1} zona="UTC" euros={false} />);
    expect(dato("Stop")).toHaveTextContent("−1 R (−8,1 pips)");
    expect(dato("Objetivo")).toHaveTextContent("+1,5 R (+12,1 pips)");
    expect(screen.queryByText(/1 lote/)).not.toBeInTheDocument();
    unmount();
    render(<DatosSetup antes={antes({ activo: "nuevo" })} nivel={1} zona="UTC" />);
    expect(dato("Stop")).toHaveTextContent("−1 R (−8,1 pips)");
  });

  it("en el reto, en una venta: el stop es −1 R aunque el precio suba («Stop +1,49 $» se leía como dinero ganado)", () => {
    render(<DatosSetup antes={antes({ direccion: "venta", unidad: "$", decimales: 2, stop: 1.49, objetivo: 2.24 })} nivel={1} zona="UTC" euros={false} />);
    expect(dato("Stop")).toHaveTextContent("−1 R (+1,49 $)");
    expect(dato("Objetivo")).toHaveTextContent("+1,5 R (−2,24 $)");
  });

  it("en el reto, con el riesgo elegido: en $ (lo que se pierde o se gana) y la R entre paréntesis, sin la distancia", () => {
    const { rerender } = render(<DatosSetup antes={antes({ direccion: "venta", unidad: "$", decimales: 2, stop: 1.49, objetivo: 2.24 })} nivel={1} zona="UTC" dolaresPorR={100} />);
    expect(dato("Stop")).toHaveTextContent("−100 $ (−1 R)");
    expect(dato("Objetivo")).toHaveTextContent("+150 $ (+1,5 R)");
    expect(screen.queryByText(/1 lote/)).not.toBeInTheDocument();
    rerender(<DatosSetup antes={antes({ direccion: "venta", unidad: "$", decimales: 2, stop: 1.49, objetivo: 2.24 })} nivel={1} zona="UTC" dolaresPorR={9} />);
    expect(dato("Stop")).toHaveTextContent("−9,00 $ (−1 R)");   // al mover el riesgo, cambia al momento
    expect(dato("Objetivo")).toHaveTextContent("+14 $ (+1,5 R)");   // desde 10 $, sin céntimos
  });

  it("nivel 2 sin euros: ± en la R y en la distancia", () => {
    render(<DatosSetup antes={antes()} nivel={2} zona="UTC" euros={false} />);
    expect(dato("Stop")).toHaveTextContent("±1 R (±8,1 pips)");
    expect(dato("Objetivo")).toHaveTextContent("±1,5 R (±12,1 pips)");
  });
});

describe("el spread al pie, antes de decidir", () => {
  // la plata intradía del informe del paso 4: un stop de 0,016 $, menor que su spread de 0,03 $
  const plata = (cambios: Partial<SetupAntes> = {}) => antes({ activo: "xagusd", nombre: "Plata", unidad: "$", decimales: 3, stop: 0.016, objetivo: 0.024, ...cambios });

  it("si se lleva más de medio stop, de aviso: en negrita y con el icono, para que no dependa solo del color", () => {
    render(<DatosSetup antes={plata()} nivel={1} zona="UTC" />);
    const linea = screen.getByText("Spread ≈ −129 € (1,9 R) al cerrar");   // 0,03 $ × 5.000 onzas × 0,86 y 0,03 ÷ 0,016 = 1,875 R
    expect(linea).toHaveClass("text-aviso", "font-bold");
    expect(linea.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("si es poco, en gris y sin icono; por debajo de 0,1 R, con dos decimales", () => {
    const { rerender } = render(<DatosSetup antes={antes({ activo: "eurusd", nombre: "EUR/USD", stop: 20, objetivo: 30 })} nivel={1} zona="UTC" />);
    const linea = screen.getByText("Spread ≈ −8,60 € (0,05 R) al cerrar");   // 1 pip × 10 $ × 0,86 y 1 ÷ 20
    expect(linea).toHaveClass("text-gris");
    expect(linea).not.toHaveClass("text-aviso");
    expect(linea.querySelector("svg")).toBeNull();
    rerender(<DatosSetup antes={antes({ activo: "eurusd", nombre: "EUR/USD", stop: 2, objetivo: 3 })} nivel={1} zona="UTC" />);
    expect(screen.getByText("Spread ≈ −8,60 € (0,5 R) al cerrar")).toHaveClass("text-gris");   // medio stop justo: aún no pasa
  });

  it("la R se redondea una vez, la misma para la cifra y para el aviso: ni «0,10 R» ni «0,5 R» unas veces en gris y otras de aviso (revisión final)", () => {
    const eurusd = (stop: number) => antes({ activo: "eurusd", nombre: "EUR/USD", stop, objetivo: stop * 1.5 });
    const { rerender } = render(<DatosSetup antes={eurusd(10.3)} nivel={1} zona="UTC" />);
    expect(screen.getByText("Spread ≈ −8,60 € (0,1 R) al cerrar")).toHaveClass("text-gris");   // 1 ÷ 10,3 = 0,097 R: con un decimal
    rerender(<DatosSetup antes={eurusd(1.9)} nivel={1} zona="UTC" />);
    expect(screen.getByText("Spread ≈ −8,60 € (0,5 R) al cerrar")).toHaveClass("text-gris");   // 1 ÷ 1,9 = 0,53 R: como 0,5 R justo
    rerender(<DatosSetup antes={eurusd(1.8)} nivel={1} zona="UTC" />);
    expect(screen.getByText("Spread ≈ −8,60 € (0,6 R) al cerrar")).toHaveClass("text-aviso");  // 1 ÷ 1,8 = 0,56 R
  });

  it("en euros, la estimación es la del spread típico con 1 lote: la misma en todos los setups del activo", () => {
    // 37,5 €, 21,5 € y 14,5 € caen en ,5 justo: sacados de la R por el stop, el ruido de coma flotante los redondeaba
    // a veces a −38 €, −22 € o −15 €, según el setup
    const casos: [Partial<SetupAntes>, string][] = [
      [{ activo: "ger40", unidad: "puntos", stop: 30 }, "Spread ≈ −37 € (0,05 R) al cerrar"],     // 1,5 puntos × 25 €
      [{ activo: "ger40", unidad: "puntos", stop: 93.5 }, "Spread ≈ −37 € (0,02 R) al cerrar"],
      [{ activo: "spx500", unidad: "puntos", stop: 49.5 }, "Spread ≈ −21 € (0,01 R) al cerrar"],  // 0,5 puntos × 50 $ × 0,86
      [{ activo: "gbpjpy", stop: 2.3 }, "Spread ≈ −14 € (1,1 R) al cerrar"],                       // 2,5 pips × 1.000 ¥ × 0,0058
    ];
    for (const [cambios, linea] of casos) {
      const { unmount } = render(<DatosSetup antes={antes(cambios)} nivel={1} zona="UTC" />);
      expect(screen.getByText(linea)).toBeInTheDocument();
      unmount();
    }
  });

  it("sin euros: solo la R, con su signo", () => {
    render(<DatosSetup antes={plata()} nivel={1} zona="UTC" euros={false} />);
    expect(screen.getByText("Spread ≈ −1,9 R al cerrar")).toHaveClass("text-aviso");
  });

  it("en el reto de fondeo: en los $ del riesgo elegido, como el stop", () => {
    render(<DatosSetup antes={plata({ stop: 0.02, objetivo: 0.03 })} nivel={1} zona="UTC" dolaresPorR={100} />);
    expect(screen.getByText("Spread ≈ −150 $ (1,5 R) al cerrar")).toBeInTheDocument();   // 0,03 ÷ 0,02 = 1,5 R a 100 $ la R
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });

  it("con el coste exacto (el repaso, ya resuelto): sin «≈» y con esa R, que en euros cuadra con la tarjeta del resultado", () => {
    const { rerender } = render(<DatosSetup antes={plata()} nivel={1} zona="UTC" spreadR={1.7} />);
    expect(screen.getByText("Spread −117 € (1,7 R) al cerrar")).toHaveClass("text-aviso");   // 1,7 R × 68,80 € de stop
    // también en Bitcoin: sabido el coste, ya no hace falta la tabla (0,12 R × 112 € de stop)
    rerender(<DatosSetup antes={antes({ activo: "btcusd", unidad: "$", decimales: 2, stop: 130.64, objetivo: 195.96 })} nivel={1} zona="UTC" spreadR={0.12} />);
    expect(screen.getByText("Spread −13 € (0,1 R) al cerrar")).toHaveClass("text-gris");
  });

  it("en el reto, con el coste exacto, el spread va con los $ de 1 R del resultado (`dolaresSpread`) y el stop con los del riesgo (revisión final)", () => {
    const setup = plata({ stop: 0.02, objetivo: 0.03 });
    const { rerender } = render(<DatosSetup antes={setup} nivel={1} zona="UTC" dolaresPorR={100} spreadR={1.5} dolaresSpread={98} />);
    expect(screen.getByText("Spread −147 $ (1,5 R) al cerrar")).toBeInTheDocument();   // 1,5 R × 98 $
    expect(dato("Stop")).toHaveTextContent("−100 $ (−1 R)");
    expect(dato("Objetivo")).toHaveTextContent("+150 $ (+1,5 R)");
    // sin el coste exacto, no cuenta: la estimación va con los $ del riesgo
    rerender(<DatosSetup antes={setup} nivel={1} zona="UTC" dolaresPorR={100} dolaresSpread={98} />);
    expect(screen.getByText("Spread ≈ −150 $ (1,5 R) al cerrar")).toBeInTheDocument();
  });

  it("Bitcoin y Ethereum (su spread es un % del precio) o un activo sin spread conocido: la frase de siempre", () => {
    for (const activo of ["btcusd", "ethusd", "nuevo"]) {
      const { unmount } = render(<DatosSetup antes={antes({ activo, unidad: "$", decimales: 2, stop: 130.64, objetivo: 195.96 })} nivel={1} zona="UTC" />);
      expect(screen.getByText("Sin contar el spread: al cerrar, el resultado lo descuenta."), activo).toHaveClass("text-gris");
      expect(screen.queryByText(/^Spread/), activo).not.toBeInTheDocument();
      unmount();
    }
  });
});
