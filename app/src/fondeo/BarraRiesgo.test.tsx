import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { BarraRiesgo } from "./BarraRiesgo";

it("«No entrar» y los cuatro riesgos en una sola fila (como la barra del ejercicio), cada uno con sus $", () => {
  render(<BarraRiesgo saldo={1_042_000} desactivada={false} onDecidir={() => {}} />);
  expect(screen.getByRole("button", { name: /^No entrar/ }).parentElement).toBe(screen.getByRole("button", { name: /^0,25\s%/ }).parentElement);
  const importes = { "0,25 %": "26 $", "0,5 %": "52 $", "1 %": "104 $", "2 %": "208 $" };
  for (const [riesgo, dolares] of Object.entries(importes)) {
    expect(screen.getByRole("button", { name: new RegExp(`^${riesgo.replace(" ", "\\s")}`) })).toHaveTextContent(dolares);
  }
});

it("con el teclado: N, 1, 2, 3 y 4", async () => {
  const onDecidir = vi.fn();
  render(<BarraRiesgo saldo={1_000_000} desactivada={false} onDecidir={onDecidir} />);
  for (const tecla of ["n", "1", "2", "3", "4"]) await userEvent.keyboard(tecla);
  expect(onDecidir.mock.calls.map((c) => c[0])).toEqual([null, 0.25, 0.5, 1, 2]);
});

it("desactivada (sin conexión): botones desactivados, teclas sin efecto y «Sin conexión»", async () => {
  const onDecidir = vi.fn();
  render(<BarraRiesgo saldo={1_000_000} desactivada onDecidir={onDecidir} />);
  for (const boton of screen.getAllByRole("button")) expect(boton).toBeDisabled();
  await userEvent.keyboard("1");
  expect(onDecidir).not.toHaveBeenCalled();
  expect(screen.getByText("Sin conexión")).toBeInTheDocument();
});
