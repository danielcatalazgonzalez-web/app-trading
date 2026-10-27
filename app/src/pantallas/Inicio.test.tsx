import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

describe("inicio", () => {
  it("enseña lo que llega pronto como tarjetas sin activar", async () => {
    renderizar("/");
    const seccion = (await screen.findByRole("heading", { name: "Próximamente" })).closest("section")!;
    const tarjetas = within(seccion).getAllByRole("listitem");
    expect(tarjetas.map((t) => within(t).getByRole("heading").textContent))
      .toEqual(["Competiciones"]);   // el reto diario (hito 6) y los rankings (hito 8) ya llegaron
    for (const t of tarjetas) expect(t).toHaveTextContent("Llega pronto");
    expect(within(seccion).queryAllByRole("link")).toHaveLength(0);     // nada que pulsar todavía
    expect(within(seccion).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("inicio: continuar un examen", () => {
  it("con un examen abierto en el servidor, Inicio ofrece «Continuar examen (4 / 30)»", async () => {
    renderizar("/", { cliente: { examenActual: async () => ({ id: "e1", nivel: 1, tamano: 30, filtros: {},
      setups: Array.from({ length: 30 }, (_, i) => `s${i}`), respondidos: ["s0", "s1", "s2"] }) } });
    expect(await screen.findByRole("button", { name: "Continuar examen (4 / 30)" })).toBeInTheDocument();
  });
});

describe("inicio: tarjeta de examen", () => {
  it("abre Entrenar en modo examen; para el invitado lleva candado", async () => {
    const { router } = renderizar("/");
    await userEvent.click(await screen.findByRole("button", { name: /Haz un examen/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
    expect(JSON.parse(localStorage.getItem("preferencias")!).modoSesion).toBe("examen");
  });

  it("invitado: con candado y sin navegar", async () => {
    const { router } = renderizar("/", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    const tarjeta = await screen.findByRole("button", { name: /Haz un examen/ });
    expect(tarjeta).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(tarjeta);
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("inicio: tarjeta del reto de fondeo", () => {
  const reto = { id: "r1", capital: 1_000_000, estilo: "intradia" as const, activos: ["xauusd"], saldo: 1_042_000, saldoInicioDia: 1_000_000,
    dia: 7, dias: 22, hoy: 3, hoyTotal: 5, respondidos: 30, total: 110, setupActual: "s7" };

  it("la tarjeta del reto sin reto abierto usa la letra del texto; con reto, la de las cifras", async () => {
    const sin = renderizar("/");
    expect(await screen.findByText(/^Una cuenta de 10\.000 a 200\.000 \$/)).not.toHaveClass("cifras");
    sin.unmount();
    renderizar("/", { cliente: { retoActual: async () => reto } });
    expect(await screen.findByText(/^Continuar reto · 10\.420 \$/)).toHaveClass("cifras");
  });

  it("con un reto abierto, «Continuar reto · 10.420 $ · Día 7 de 22» lleva a jugar", async () => {
    const { router } = renderizar("/", { cliente: { retoActual: async () => reto } });
    await userEvent.click(await screen.findByRole("button", { name: /Continuar reto · 10\.420\s\$ · Día 7 de 22/ }));
    expect(router.state.location.pathname).toBe("/fondeo/jugar");
  });

  it("sin reto, la tarjeta lleva a configurarlo", async () => {
    const { router } = renderizar("/");
    await userEvent.click(await screen.findByRole("button", { name: /Reto de fondeo/ }));
    expect(router.state.location.pathname).toBe("/fondeo");
  });

  it("invitado: con candado y sin navegar", async () => {
    const { router } = renderizar("/", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    const tarjeta = await screen.findByRole("button", { name: /Reto de fondeo/ });
    expect(tarjeta).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(tarjeta);
    expect(router.state.location.pathname).toBe("/");
  });
});
