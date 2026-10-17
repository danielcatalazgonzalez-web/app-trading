import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BarraDecision } from "./BarraDecision";

describe("barra de decisión", () => {
  it.each([
    [1, "s", "entraria"], [1, "n", "no_entraria"], [1, "D", "dudo"],
    [2, "c", "compra"], [2, "v", "venta"], [2, "n", "no_operar"],
  ] as const)("nivel %i: el atajo %s decide %s", async (nivel, tecla, decision) => {
    const onDecidir = vi.fn();
    render(<BarraDecision nivel={nivel} onDecidir={onDecidir} />);
    await userEvent.keyboard(tecla);
    expect(onDecidir.mock.calls).toEqual([[decision]]);
  });

  it("con un botón, y una sola decisión: un segundo toque o una tecla mientras se va no cuentan", async () => {
    const onDecidir = vi.fn();
    render(<BarraDecision nivel={1} onDecidir={onDecidir} />);
    await userEvent.click(screen.getByRole("button", { name: /^No entraría/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Entraría/ }));
    await userEvent.keyboard("d");
    expect(onDecidir.mock.calls).toEqual([["no_entraria"]]);
  });

  it("desactivada (sin conexión, en el reto diario): botones desactivados, teclas sin efecto y «Sin conexión»", async () => {
    const onDecidir = vi.fn();
    render(<BarraDecision nivel={1} desactivada onDecidir={onDecidir} />);
    for (const boton of screen.getAllByRole("button")) expect(boton).toBeDisabled();
    await userEvent.keyboard("s");
    expect(onDecidir).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Sin conexión");
  });

  it("escribir en un campo no decide nada", async () => {
    const onDecidir = vi.fn();
    render(<><input aria-label="campo" /><BarraDecision nivel={1} onDecidir={onDecidir} /></>);
    await userEvent.type(screen.getByRole("textbox", { name: "campo" }), "sdn");
    expect(onDecidir).not.toHaveBeenCalled();
  });
});
