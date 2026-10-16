import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { BarraRiesgo } from "./BarraRiesgo";

const reto = { saldo: 1_042_000, saldoInicioDia: 1_000_000, capital: 1_000_000 };

/** La barra con su riesgo, como en la pantalla: el riesgo lo lleva quien la usa. */
function Barra({ inicial = 1, onDecidir = () => {}, desactivada = false, ...o }: {
  inicial?: number; onDecidir?: (r: number | null) => void; desactivada?: boolean;
  reto?: typeof reto; posicion?: { lotes: number; margen: number } | null;
}) {
  const [riesgo, setRiesgo] = useState(inicial);
  return <BarraRiesgo reto={o.reto ?? reto} riesgo={riesgo} onRiesgo={setRiesgo} posicion={o.posicion === undefined ? { lotes: 0.248, margen: 992 } : o.posicion}
    desactivada={desactivada} onDecidir={onDecidir} />;
}

it("el riesgo con sus $, el deslizador, los lotes y el margen, y «No entrar» / «Entrar con 1 %»", () => {
  render(<Barra />);
  expect(screen.getByText("· 104 $").parentElement).toHaveTextContent("1 % · 104 $");
  expect(screen.getByRole("slider", { name: "Riesgo" })).toHaveAttribute("aria-valuetext", expect.stringMatching(/^1\s%\s·\s104\s\$$/));
  expect(screen.getByText(/^0,25 lotes/)).toHaveTextContent("0,25 lotes · margen ≈ 992 $");
  expect(screen.getByRole("button", { name: /^No entrar/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Entrar con 1\s%/ })).toBeInTheDocument();
});

it("«−», «+» y el deslizador mueven el riesgo por sus pasos, del 0,1 % al 10 %", async () => {
  render(<Barra />);
  await userEvent.click(screen.getByRole("button", { name: "Subir el riesgo" }));
  expect(screen.getByRole("button", { name: /^Entrar con 1,25\s%/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Bajar el riesgo" }));
  await userEvent.click(screen.getByRole("button", { name: "Bajar el riesgo" }));
  expect(screen.getByRole("button", { name: /^Entrar con 0,95\s%/ })).toBeInTheDocument();
  fireEvent.change(screen.getByRole("slider", { name: "Riesgo" }), { target: { value: "44" } });
  expect(screen.getByRole("button", { name: /^Entrar con 10\s%/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Subir el riesgo" })).toBeDisabled();   // ya en el tope
});

it("con el teclado: ← y → mueven el riesgo, Enter entra con el elegido y N no entra", async () => {
  const onDecidir = vi.fn();
  render(<Barra onDecidir={onDecidir} />);
  await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowLeft}");
  await userEvent.keyboard("{Enter}");
  await userEvent.keyboard("n");
  expect(onDecidir.mock.calls.map((c) => c[0])).toEqual([1.25, null]);
});

it("avisa en rojo si el stop acabaría el reto (límite diario o total) y en ámbar si el margen pasa del saldo", () => {
  const { unmount } = render(<Barra inicial={2} />);
  expect(screen.queryByText(/Si toca el stop/)).not.toBeInTheDocument();
  expect(screen.queryByText(/más que tu saldo/)).not.toBeInTheDocument();
  unmount();
  const otro = render(<Barra inicial={6} reto={{ saldo: 1_000_000, saldoInicioDia: 1_000_000, capital: 1_000_000 }} posicion={{ lotes: 2.69, margen: 10_762 }} />);
  expect(screen.getByText("Si toca el stop, llegas al límite diario (−5 %) y se acaba el reto")).toBeInTheDocument();
  expect(screen.getByText("margen ≈ 10.762 $ (más que tu saldo)")).toHaveClass("text-aviso");
  otro.unmount();
  render(<Barra inicial={6} reto={{ saldo: 950_000, saldoInicioDia: 950_000, capital: 1_000_000 }} />);
  expect(screen.getByText("Si toca el stop, llegas al límite total (−10 %) y se acaba el reto")).toBeInTheDocument();
});

it("un activo sin lote conocido: sin la línea de lotes y margen", () => {
  render(<Barra posicion={null} />);
  expect(screen.queryByText(/lotes/)).not.toBeInTheDocument();
});

it("desactivada (sin conexión): botones y deslizador desactivados, teclas sin efecto y «Sin conexión»", async () => {
  const onDecidir = vi.fn();
  render(<Barra desactivada onDecidir={onDecidir} />);
  for (const boton of screen.getAllByRole("button")) expect(boton).toBeDisabled();
  expect(screen.getByRole("slider", { name: "Riesgo" })).toBeDisabled();
  await userEvent.keyboard("{Enter}n{ArrowRight}");
  expect(onDecidir).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /^Entrar con 1\s%/ })).toBeInTheDocument();
  expect(screen.getByText("Sin conexión")).toBeInTheDocument();
});
