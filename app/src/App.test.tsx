import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderizar } from "./test/renderizar";

describe("rutas", () => {
  it("inicio con el titular y el descargo", async () => {
    renderizar("/");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("¿Le ganas al azar?");
    expect(screen.getByText(/No es asesoramiento financiero/)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Entrenar" })).toHaveAttribute("href", "/entrenar");
  });

  it("legal con la atribución de TradingView", async () => {
    renderizar("/legal");
    expect(await screen.findByText(/TradingView Lightweight Charts/)).toBeInTheDocument();
  });

  it("una ruta desconocida muestra «no encontrado»", async () => {
    renderizar("/no-existe");
    expect(await screen.findByRole("heading", { name: "Aquí no hay nada" })).toBeInTheDocument();
  });
});
