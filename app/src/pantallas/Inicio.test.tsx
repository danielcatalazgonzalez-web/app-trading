import { construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { renderizar } from "../test/renderizar";

describe("inicio", () => {
  it("ya no enseña «Próximamente»: lo último que faltaba, las competiciones, llegó en el hito 9", async () => {
    renderizar("/");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: "Próximamente" })).toBeNull();
    expect(screen.queryByText("Llega pronto")).toBeNull();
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
  it("abre Entrenar en Examen sin guardar nada: al volver después a Entrenar, abre en Entrenamiento (arreglo 6)", async () => {
    vi.stubGlobal("fetch", async () => Response.json(construirResumen([], [])));   // el catálogo, que Entrenar pide al abrirse
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const { router } = renderizar("/");
    await userEvent.click(await screen.findByRole("button", { name: /Haz un examen/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
    expect(await screen.findByRole("radio", { name: /^Examen/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Empezar examen de 30" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("preferencias")!)).not.toHaveProperty("modoSesion");
    // sin empezar nada: a Inicio y otra vez a Entrenar, con la barra de navegación
    await userEvent.click(within(screen.getByRole("navigation", { name: "Principal" })).getByRole("link", { name: "Inicio" }));
    expect(router.state.location.pathname).toBe("/");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Principal" })).getByRole("link", { name: "Entrenar" }));
    expect(await screen.findByRole("radio", { name: /^Entrenamiento/ })).toBeChecked();
    expect(screen.queryByRole("button", { name: /Empezar examen/ })).not.toBeInTheDocument();
  });

  it("invitado: con candado y sin navegar", async () => {
    const { router } = renderizar("/", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) } });
    const tarjeta = await screen.findByRole("button", { name: /Haz un examen/ });
    expect(tarjeta).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(tarjeta);
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("inicio: tarjeta del reto de fondeo", () => {
  const reto = { id: "r1", capital: 1_000_000, estilo: "intradia" as const, activos: ["xauusd"], saldo: 1_042_000, saldoInicioDia: 1_000_000,
    dia: 7, dias: 22, hoy: 3, hoyTotal: 5, respondidos: 30, total: 110, setupActual: "s7" };

  it("la tarjeta del reto es texto corrido, con reto o sin él: no lleva la clase de las cifras", async () => {
    const sin = renderizar("/");
    expect(await screen.findByText(/^Una cuenta de 10\.000 a 200\.000 \$/)).not.toHaveClass("cifras");
    sin.unmount();
    renderizar("/", { cliente: { retoActual: async () => reto } });
    expect(await screen.findByText(/^Continuar reto · 10\.420 \$/)).not.toHaveClass("cifras");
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
    const { router } = renderizar("/", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) } });
    const tarjeta = await screen.findByRole("button", { name: /Reto de fondeo/ });
    expect(tarjeta).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(tarjeta);
    expect(router.state.location.pathname).toBe("/");
  });
});
