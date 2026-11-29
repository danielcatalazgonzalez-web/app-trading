import type { SetupAntes } from "@app/nucleo";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { EstadoDiario } from "../api/tipos";
import { renderizar } from "../test/renderizar";
import { hoyLocal } from "./fecha";

vi.mock("../graficos/PanelGraficos", () => ({ PanelGraficos: ({ resultado }: { resultado: unknown }) => (
  <div data-testid="graficos">{resultado ? "con resultado" : "sin resultado"}</div>
) }));

const velas = Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]);
const antesFalso = (id: string) => ({
  v: 1, id, activo: "xauusd", nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
  unidad: "$", decimales: 2, stop: 4.2, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: velas },
}) as unknown as SetupAntes;
const SETUPS = ["aaaaaaaaaaa1", "aaaaaaaaaaa2", "aaaaaaaaaaa3", "aaaaaaaaaaa4", "aaaaaaaaaaa5"];
const estado = (o: Partial<EstadoDiario> = {}): EstadoDiario => ({
  fecha: hoyLocal(), numero: 6, setups: SETUPS, sesion: null, respondidos: 0, completado: false, racha: 0, rachaMaxima: 0, ...o,
});
const ponerEnLinea = (enLinea: boolean) => {
  Object.defineProperty(navigator, "onLine", { value: enLinea, configurable: true });
  window.dispatchEvent(new Event(enLinea ? "online" : "offline"));
};
afterEach(() => ponerEnLinea(true));

/** El cliente del reto: empezar devuelve la sesión «ses»; los «antes», los de prueba. */
function cliente(o: { estado?: Partial<EstadoDiario>; responder?: (setup: string) => Promise<{ completado: boolean }> } = {}) {
  return {
    diario: vi.fn(async () => estado(o.estado)),
    empezarDiario: vi.fn(async () => ({ sesion: "ses", setups: SETUPS })),
    antes: vi.fn(async (_s: string, setup: string) => antesFalso(setup)),
    responderDiario: vi.fn(async (_s: string, setup: string) => (o.responder ? o.responder(setup) : { completado: false })),
  };
}

describe("jugar el reto diario", () => {
  it("empieza la sesión de hoy y enseña «Reto #6 · Setup 1 de 5», como el ejercicio", async () => {
    const c = cliente();
    renderizar("/diario", { cliente: c });
    expect(await screen.findByText("Reto #6 · Setup 1 de 5")).toBeInTheDocument();
    expect(c.empezarDiario).toHaveBeenCalledWith(hoyLocal());
    expect(c.antes).toHaveBeenCalledWith("ses", SETUPS[0]);
    expect(screen.getByText("Stop", { selector: "dt" })).toBeInTheDocument();   // la tarjeta del setup
    expect(screen.getByTestId("graficos")).toHaveTextContent("sin resultado");
    expect(screen.getByRole("group", { name: "Tu decisión" })).toBeInTheDocument();
  });

  it("con 2 respondidos sigue por el 3.º", async () => {
    const c = cliente({ estado: { sesion: "ses", respondidos: 2 } });
    renderizar("/diario", { cliente: c });
    expect(await screen.findByText("Reto #6 · Setup 3 de 5")).toBeInTheDocument();
    expect(c.antes).toHaveBeenCalledWith("ses", SETUPS[2]);
  });

  it("decidir con las teclas manda la decisión y pasa al siguiente, sin enseñar ningún resultado", async () => {
    const c = cliente();
    renderizar("/diario", { cliente: c });
    await screen.findByText("Reto #6 · Setup 1 de 5");
    await userEvent.keyboard("s");
    expect(await screen.findByText("Reto #6 · Setup 2 de 5")).toBeInTheDocument();
    expect(c.responderDiario).toHaveBeenCalledWith("ses", SETUPS[0], "entraria");
    expect(screen.queryByText(/^Tocó el/)).not.toBeInTheDocument();
    expect(screen.getByTestId("graficos")).toHaveTextContent("sin resultado");
    await userEvent.keyboard("n");
    expect(await screen.findByText("Reto #6 · Setup 3 de 5")).toBeInTheDocument();
    expect(c.responderDiario).toHaveBeenLastCalledWith("ses", SETUPS[1], "no_entraria");
  });

  it("la 5.ª lleva a los resultados de hoy; un reto ya completado va directo", async () => {
    const c = cliente({ estado: { sesion: "ses", respondidos: 4 }, responder: async () => ({ completado: true }) });
    const { router } = renderizar("/diario", { cliente: c });
    await screen.findByText("Reto #6 · Setup 5 de 5");
    await userEvent.keyboard("d");
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/diario/${hoyLocal()}`));
    const otro = renderizar("/diario", { cliente: cliente({ estado: { sesion: "ses", respondidos: 5, completado: true } }) });
    await vi.waitFor(() => expect(otro.router.state.location.pathname).toBe(`/diario/${hoyLocal()}`));
  });

  it("409 fecha_pasada: enseña su aviso", async () => {
    const c = cliente();
    c.empezarDiario.mockRejectedValueOnce(new ErrorApi(409, "fecha_pasada", "Ya has empezado un reto posterior"));
    renderizar("/diario", { cliente: c });
    expect(await screen.findByText("Ya has empezado un reto posterior.")).toBeInTheDocument();
  });

  it("sin reto (503 sin_reto): «Hoy no hay reto. Vuelve mañana.»", async () => {
    const c = cliente();
    c.diario.mockRejectedValueOnce(new ErrorApi(503, "sin_reto", "no hay"));
    renderizar("/diario", { cliente: c });
    expect(await screen.findByText("Hoy no hay reto. Vuelve mañana.")).toBeInTheDocument();
  });

  it("si falla al responder, el setup se queda y se puede reintentar", async () => {
    const c = cliente();
    c.responderDiario.mockRejectedValueOnce(new ErrorApi(0, "red", "sin red"));
    renderizar("/diario", { cliente: c });
    await screen.findByText("Reto #6 · Setup 1 de 5");
    await userEvent.keyboard("s");
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Reto #6 · Setup 2 de 5")).toBeInTheDocument();
    expect(c.responderDiario).toHaveBeenCalledTimes(2);
  });

  it("sin conexión, la barra se desactiva", async () => {
    renderizar("/diario", { cliente: cliente() });
    await screen.findByText("Reto #6 · Setup 1 de 5");
    act(() => ponerEnLinea(false));
    for (const b of within(screen.getByRole("group", { name: "Tu decisión" })).getAllByRole("button")) expect(b).toBeDisabled();
  });

  it("el invitado también juega, sin candado", async () => {
    const c = cliente();
    renderizar("/diario", {
      cliente: { ...c, yo: async () => ({ id: "u", anonimo: true, respondidos: 20, mayorEdad: true }) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await screen.findByText("Reto #6 · Setup 1 de 5");
    expect(screen.queryByText(/Regístrate gratis para desbloquear/)).not.toBeInTheDocument();
    await userEvent.keyboard("s");
    await vi.waitFor(() => expect(c.responderDiario).toHaveBeenCalledWith("ses", SETUPS[0], "entraria"));
  });

  it("la ✕ sale a Inicio (lo respondido se queda: se puede seguir luego)", async () => {
    const { router } = renderizar("/diario", { cliente: cliente() });
    await userEvent.click(await screen.findByRole("button", { name: "Salir del reto" }));
    expect(router.state.location.pathname).toBe("/");
  });
});
