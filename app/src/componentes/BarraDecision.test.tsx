import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BarraDecision } from "./BarraDecision";

describe("barra de decisión", () => {
  it("nivel 1: botones y atajos S, N y D", async () => {
    const onDecidir = vi.fn();
    render(<BarraDecision nivel={1} onDecidir={onDecidir} />);
    await userEvent.click(screen.getByRole("button", { name: /^No entraría/ }));
    await userEvent.keyboard("s");
    await userEvent.keyboard("D");
    expect(onDecidir.mock.calls.map((c) => c[0])).toEqual(["no_entraria", "entraria", "dudo"]);
  });
  it("nivel 2: atajos C, V y N", async () => {
    const onDecidir = vi.fn();
    render(<BarraDecision nivel={2} onDecidir={onDecidir} />);
    await userEvent.keyboard("cvn");
    expect(onDecidir.mock.calls.map((c) => c[0])).toEqual(["compra", "venta", "no_operar"]);
  });
  it("escribir en un campo no decide nada", async () => {
    const onDecidir = vi.fn();
    render(<><input aria-label="campo" /><BarraDecision nivel={1} onDecidir={onDecidir} /></>);
    await userEvent.type(screen.getByRole("textbox", { name: "campo" }), "sdn");
    expect(onDecidir).not.toHaveBeenCalled();
  });
});
