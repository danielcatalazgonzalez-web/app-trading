import { construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { FinalReto } from "../api/tipos";
import { renderizar } from "../test/renderizar";
import { retoDePrueba, torneoDePrueba } from "../test/reto";

const ID = retoDePrueba().id;
const resumen = construirResumen([], [
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }, { id: "eurusd", nombre: "EUR/USD", familia: "divisas", unidad: "pips" },
]);
beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

const final = (o: Partial<FinalReto> = {}): FinalReto => ({
  id: ID, capital: 1_000_000, estilo: "intradia", activos: ["xauusd", "eurusd"], desde: "2023-03-14", hasta: "2023-04-12",
  motivo: "superado", pct: 10.41, saldo: 1_104_081, curva: [1_020_000, 1_104_081],
  revision: {
    nivel: 1, tamano: 22, respondidas: 2, completa: false,
    veredicto: { estado: "datos_insuficientes", ventaja: null, p: null, n: 2, operaciones: 1 }, rMedia: 1,
    dudas: { total: 0, ganaron: 0, perdieron: 0 }, fuerte: null, debil: null,
    setups: [
      { setup: "aaaaaaaaaaa2", decision: "entraria", r: 1, acierto: true, riesgo: 2, cambio: 20_000 },
      { setup: "aaaaaaaaaaa3", decision: "no_entraria", r: -1, acierto: true, riesgo: null, cambio: 0 },
    ],
  },
  ...o,
});

describe("final del reto", () => {
  it("en el competitivo: los puntos, de dónde salen y el puesto; sin el mes, sin «habrías ganado» y sin la línea del objetivo", async () => {
    renderizar(`/fondeo/${ID}`, { cliente: { finalReto: async () => final({ modo: "torneo", estilo: "mixto", activos: [], temporada: "2026-T5",
      estadoTorneo: "terminada", motivo: "fin_mes", pct: 4.2, torneo: torneoDePrueba() }) } });
    expect(await screen.findByRole("heading", { level: 1, name: "+3,40 puntos" })).toBeInTheDocument();
    expect(screen.getByText("Se acabaron los setups de tu cuenta.")).toBeInTheDocument();
    expect(screen.getByText(/Rentabilidad \+4,20\s% · Peor caída 1,60\s%/)).toBeInTheDocument();
    expect(screen.getByText("3.º de 41")).toBeInTheDocument();
    expect(screen.queryByText(/Si hubieras operado así/)).toBeNull();
    expect(screen.queryByText(/^Del /)).toBeNull();
    expect(screen.queryByText(/^Objetivo /)).toBeNull();
    expect(screen.getByText(/^Límite total /)).toBeInTheDocument();
  });

  it("en el competitivo, sin llegar a los mínimos al cerrar la temporada: «No clasificado» con lo que llevaba", async () => {
    renderizar(`/fondeo/${ID}`, { cliente: { finalReto: async () => final({ modo: "torneo", estilo: "mixto", activos: [], temporada: "2026-T5",
      estadoTorneo: "terminada", motivo: "fin_temporada", pct: 4.2,
      torneo: torneoDePrueba({ dias: 7, setups: 34, puesto: null, motivo: "no_clasificado" }) }) } });
    expect(await screen.findByText("No clasificado: llevabas 34 setups en 7 días (hacían falta 50 en 10)")).toBeInTheDocument();
  });

  it("una cuenta del competitivo aún abierta lleva a jugarla", async () => {
    const noEncontrado = async () => { throw new ErrorApi(404, "no_encontrado", "No encontrado"); };
    const { router } = renderizar(`/fondeo/${ID}`, { cliente: { finalReto: noEncontrado,
      retoActual: async (modo?: string) => (modo === "torneo" ? retoDePrueba({ modo: "torneo" }) : null) } });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/fondeo/competitivo"));
  });

  it("superado: el mes revelado, lo que habrías ganado, la curva y la revisión", async () => {
    renderizar(`/fondeo/${ID}`, { cliente: { finalReto: async () => final() } });
    expect(await screen.findByRole("heading", { level: 1, name: "Superado" })).toBeInTheDocument();
    expect(screen.getByText("Has llegado al +10 %.")).toBeInTheDocument();
    expect(await screen.findByText("Del 14 de marzo al 12 de abril de 2023 · Oro y EUR/USD")).toBeInTheDocument();
    expect(screen.getByText("Si hubieras operado así ese mes, habrías ganado 1.041 $ (+10,41 %)")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Curva del saldo: de 10.000\u00a0$ a 11.041\u00a0$" })).toBeInTheDocument();
    const lista = screen.getByRole("list", { name: "Repaso" });
    const enlaces = within(lista).getAllByRole("link");
    expect(enlaces[0]).toHaveAttribute("href", `/fondeo/${ID}/aaaaaaaaaaa2`);
    expect(enlaces[0]).toHaveTextContent("2 %");
    expect(enlaces[0]).toHaveTextContent("+200 $");
    expect(enlaces[1]).toHaveTextContent("No entraría");
    expect(screen.getByText("En real influyen además la psicología y la ejecución.")).toBeInTheDocument();
  });

  it("no superado por límite diario: el motivo y «habrías perdido»", async () => {
    renderizar(`/fondeo/${ID}`, { cliente: { finalReto: async () => final({ motivo: "limite_diario", pct: -5.88, saldo: 941_192, curva: [941_192] }) } });
    expect(await screen.findByRole("heading", { level: 1, name: "No superado" })).toBeInTheDocument();
    expect(screen.getByText("Tocaste el límite diario (−5 %).")).toBeInTheDocument();
    expect(screen.getByText("Si hubieras operado así ese mes, habrías perdido 588 $ (−5,88 %)")).toBeInTheDocument();
  });

  it("sin el resumen del catálogo, el mes se revela igual, con los ids (revisión final, 10)", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("sin red"); });
    renderizar(`/fondeo/${ID}`, { cliente: { finalReto: async () => final() } });
    expect(await screen.findByText("Del 14 de marzo al 12 de abril de 2023 · xauusd y eurusd")).toBeInTheDocument();
  });

  it("el invitado ve el candado, no un error (revisión final, 10)", async () => {
    renderizar(`/fondeo/${ID}`, {
      cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    expect(await screen.findByText("Regístrate gratis para desbloquear")).toBeInTheDocument();
  });

  it("404 de un reto que sigue abierto: lleva a jugarlo; de otro: «Este reto no existe»", async () => {
    const noEncontrado = async () => { throw new ErrorApi(404, "no_encontrado", "No encontrado"); };
    const abierto = renderizar(`/fondeo/${ID}`, { cliente: { finalReto: noEncontrado, retoActual: async () => retoDePrueba() } });
    await vi.waitFor(() => expect(abierto.router.state.location.pathname).toBe("/fondeo/jugar"));
    abierto.unmount();
    renderizar(`/fondeo/${ID}`, { cliente: { finalReto: noEncontrado } });
    expect(await screen.findByText("Este reto no existe")).toBeInTheDocument();
  });
});

describe("al volver del repaso de un setup del reto", () => {
  it("la flecha lleva al final, con ese setup a la vista", async () => {
    const desplazar = vi.fn();
    Element.prototype.scrollIntoView = desplazar;   // jsdom no lo trae
    const { router } = renderizar(`/fondeo/${ID}/aaaaaaaaaaa3`, { cliente: { finalReto: async () => final() } });
    await userEvent.click(await screen.findByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Superado" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/fondeo/${ID}`);
    await vi.waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
    expect(desplazar.mock.contexts[0]).toHaveTextContent("Setup 2 · No entraría");
  });
});
