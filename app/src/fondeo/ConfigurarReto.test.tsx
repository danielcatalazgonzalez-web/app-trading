import { type EntradaCatalogo, construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { EstadoReto } from "../api/tipos";
import { renderizar } from "../test/renderizar";
import { retoDePrueba } from "../test/reto";

const entrada = { id: "x", estrategia: "rebote_rsi", direccion: "compra",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", puntos_dificultad: 0, indicadores: [] } } as unknown as EntradaCatalogo;
const resumen = construirResumen([
  { activo: "xauusd", estilo: "swing", setups: Array.from({ length: 30 }, () => entrada) },
  { activo: "eurusd", estilo: "intradia", setups: Array.from({ length: 30 }, () => entrada) },
], [
  { id: "eurusd", nombre: "EUR/USD", familia: "divisas", unidad: "pips" },
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" },
]);

const comoInvitado = {
  cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) },
  acceso: { datos: () => ({ anonimo: true, email: null, nombre: null }) },
};

beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

describe("configurar el reto", () => {
  it("el invitado ve el candado y el registro, nunca el formulario (Review Focus 5)", async () => {
    renderizar("/fondeo", comoInvitado);
    const principal = await screen.findByRole("main");
    expect(await within(principal).findByText("Regístrate gratis para desbloquear")).toBeInTheDocument();
    expect(within(principal).getByRole("button", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Empezar reto" })).not.toBeInTheDocument();
  });

  it("con un reto abierto, lo enseña con Continuar y Abandonar", async () => {
    const abandonarReto = vi.fn(async () => ({ motivo: "abandonado" as const, pct: 4.2 }));
    const { router } = renderizar("/fondeo", { cliente: { retoActual: async () => retoDePrueba(), abandonarReto } });
    expect(await screen.findByText("Tienes un reto a medias")).toBeInTheDocument();
    expect(screen.getByText(/10\.420 \$/)).toBeInTheDocument();
    expect(screen.getByText(/Día 7 de 22/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Abandonar" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abandonar" }));
    expect(abandonarReto).toHaveBeenCalledWith(retoDePrueba().id);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/fondeo/${retoDePrueba().id}`));
  });

  it("si abandonar falla, lo dice y sigue el reto a medias", async () => {
    const abandonarReto = vi.fn(async () => { throw new TypeError("sin red"); });
    const { router } = renderizar("/fondeo", { cliente: { retoActual: async () => retoDePrueba(), abandonarReto } });
    await userEvent.click(await screen.findByRole("button", { name: "Abandonar" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abandonar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo abandonar el reto. Vuelve a intentarlo.");
    expect(router.state.location.pathname).toBe("/fondeo");
  });

  it("Continuar lleva a jugar", async () => {
    const { router } = renderizar("/fondeo", { cliente: { retoActual: async () => retoDePrueba() } });
    await userEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    expect(router.state.location.pathname).toBe("/fondeo/jugar");
  });

  it("configurar y empezar: llama a crearReto con lo elegido y va a jugar", async () => {
    // como el servidor: sin reto hasta crearlo y, después, el creado (si no, jugar vuelve a /fondeo)
    let creado: EstadoReto | null = null;
    const crearReto = vi.fn(async () => (creado = retoDePrueba({ respondidos: 0 })));
    const antes = vi.fn(() => new Promise<never>(() => {}));
    const { router } = renderizar("/fondeo", { cliente: { crearReto, retoActual: async () => creado, antes } });
    await userEvent.click(await screen.findByRole("button", { name: "25.000\u00a0$" }));
    await userEvent.click(screen.getByRole("radio", { name: "Swing" }));
    await userEvent.click(await screen.findByRole("button", { name: "Oro" }));
    await userEvent.click(screen.getByRole("button", { name: "Empezar reto" }));
    expect(crearReto).toHaveBeenCalledWith({ capital: 25_000, estilo: "swing", activos: ["xauusd"] });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/fondeo/jugar"));
    // jugar encontró el reto creado y pide su primer setup: se queda jugando, no vuelve a configurar
    await vi.waitFor(() => expect(antes).toHaveBeenCalledWith(retoDePrueba().id, retoDePrueba({ respondidos: 0 }).setupActual));
    expect(router.state.location.pathname).toBe("/fondeo/jugar");
  });

  it("sin activos no se puede empezar; enseña las reglas", async () => {
    renderizar("/fondeo");
    expect(await screen.findByRole("button", { name: "Empezar reto" })).toBeDisabled();
    expect(screen.getByText("El mes es real y no sabrás cuál hasta el final.")).toBeInTheDocument();
  });

  it("si no cargan los activos, lo dice y deja reintentar (revisión final, 10)", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("sin red"); });
    renderizar("/fondeo");
    expect(await screen.findByText("No se pudieron cargar los activos.")).toBeInTheDocument();
    vi.stubGlobal("fetch", async () => Response.json(resumen));
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: "Oro" })).toBeInTheDocument();
  });

  it("sin meses: enseña el mensaje del servidor", async () => {
    const mensaje = "No quedan meses con setups sin ver para esos activos; prueba con otros";
    renderizar("/fondeo", { cliente: { crearReto: async () => { throw new ErrorApi(422, "sin_meses", mensaje); } } });
    await userEvent.click(await screen.findByRole("button", { name: "Oro" }));
    await userEvent.click(screen.getByRole("button", { name: "Empezar reto" }));
    expect(await screen.findByText(mensaje)).toBeInTheDocument();
  });
});
