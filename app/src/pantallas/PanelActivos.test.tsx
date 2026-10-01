import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PanelActivos } from "./PanelActivos";

const lista = [
  { id: "eurusd", nombre: "EUR/USD", familia: "divisas", unidad: "pips" },
  { id: "eurjpy", nombre: "EUR/JPY", familia: "cruces", unidad: "pips" },
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" },
  { id: "brentusd", nombre: "Petróleo Brent", familia: "materias_primas", unidad: "$", alias: ["crudo"] },
  { id: "spx500", nombre: "S&P 500", familia: "indices", unidad: "puntos", alias: ["us500"] },
  { id: "btcusd", nombre: "Bitcoin", familia: "cripto", unidad: "$" },
];

it("muestra las familias en el orden de la lista, con «Cruces» y «Materias primas»", () => {
  render(<PanelActivos activos={lista} elegidos={[]} onCambiar={() => {}} />);
  expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent))
    .toEqual(["Divisas", "Cruces", "Metales", "Materias primas", "Índices", "Cripto"]);
});

it("con máximo 3, el cuarto activo queda desactivado y no hay «toda la familia»", () => {
  render(<PanelActivos activos={lista} elegidos={["eurusd", "eurjpy", "xauusd"]} onCambiar={() => {}} maximo={3} />);
  expect(screen.getByRole("button", { name: "Bitcoin" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Oro" })).not.toBeDisabled();
  expect(screen.queryByRole("button", { name: /Toda la familia/i })).not.toBeInTheDocument();
});
