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
    // (auditoría del 2026-11-04, §3.4.2)
    expect(screen.getByText("Sin contar el spread: al cerrar, el resultado lo descuenta.")).toBeInTheDocument();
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
