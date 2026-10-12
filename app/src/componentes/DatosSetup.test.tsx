import type { SetupAntes } from "@app/nucleo";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DatosSetup } from "./DatosSetup";

const antes = (cambios: Partial<SetupAntes> = {}) => ({
  id: "s", nombre: "USD/JPY", estilo: "intradia", estrategia: "cruce_macd", direccion: "compra", unidad: "pips", decimales: 1,
  stop: 8.1, objetivo: 12.1, ratio: 1.5, dia_semana: 2, hora_utc: "00:50", velas: {}, ...cambios,
}) as unknown as SetupAntes;
const dato = (nombre: string) => screen.getByText(nombre, { selector: "dt" }).nextElementSibling as HTMLElement;

describe("datos del setup", () => {
  it("nivel 1: la dirección con el activo, la línea gris y stop, objetivo y ratio en tres columnas", () => {
    render(<DatosSetup antes={antes()} nivel={1} zona="UTC" />);
    expect(screen.getByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByText("USD/JPY")).toBeInTheDocument();
    expect(screen.getByText("intradía · Cruce de MACD · mié 00:50")).toBeInTheDocument();
    expect(dato("Stop")).toHaveTextContent("−8,1 pips");
    expect(within(dato("Stop")).getByText("pips")).toBeInTheDocument();
    expect(dato("Objetivo")).toHaveTextContent("+12,1 pips");
    expect(dato("Ratio")).toHaveTextContent("1:1,5");
  });

  it("en una venta, el stop va arriba (+) y el objetivo abajo (−)", () => {
    render(<DatosSetup antes={antes({ direccion: "venta" })} nivel={1} zona="UTC" />);
    expect(screen.getByText("VENTA")).toBeInTheDocument();
    expect(dato("Stop")).toHaveTextContent("+8,1 pips");
    expect(dato("Objetivo")).toHaveTextContent("−12,1 pips");
  });

  it("nivel 2: sin dirección; stop y objetivo con ± y la nota de que van a ambos lados", () => {
    render(<DatosSetup antes={antes()} nivel={2} zona="UTC" />);
    expect(screen.queryByText("COMPRA")).not.toBeInTheDocument();
    expect(dato("Stop")).toHaveTextContent("±8,1 pips");
    expect(dato("Objetivo")).toHaveTextContent("±12,1 pips");
    expect(screen.getByText(/a ambos lados/)).toBeInTheDocument();
  });
});
