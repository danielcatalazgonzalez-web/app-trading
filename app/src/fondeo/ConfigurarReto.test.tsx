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
    const { router } = renderizar("/fondeo", { cliente: { retoActual: async (modo?: string) => (modo === "torneo" ? null : retoDePrueba()), abandonarReto } });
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
    const { router } = renderizar("/fondeo", { cliente: { retoActual: async (modo?: string) => (modo === "torneo" ? null : retoDePrueba()), abandonarReto } });
    await userEvent.click(await screen.findByRole("button", { name: "Abandonar" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abandonar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo abandonar el reto. Vuelve a intentarlo.");
    expect(router.state.location.pathname).toBe("/fondeo");
  });

  it("Continuar lleva a jugar", async () => {
    const { router } = renderizar("/fondeo", { cliente: { retoActual: async (modo?: string) => (modo === "torneo" ? null : retoDePrueba()) } });
    await userEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    expect(router.state.location.pathname).toBe("/fondeo/jugar");
  });

  it("configurar y empezar: llama a crearReto con lo elegido y va a jugar", async () => {
    // como el servidor: sin reto hasta crearlo y, después, el creado (si no, jugar vuelve a /fondeo)
    let creado: EstadoReto | null = null;
    const crearReto = vi.fn(async () => (creado = retoDePrueba({ respondidos: 0 })));
    const antes = vi.fn(() => new Promise<never>(() => {}));
    const { router } = renderizar("/fondeo", { cliente: { crearReto, retoActual: async (modo?: string) => (modo === "torneo" ? null : creado), antes } });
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

describe("el torneo de fondeo (spec del hito 8, §8)", () => {
  it("sin capital que elegir, con el aviso antes de inscribirse; cancelar no crea nada", async () => {
    let creado: EstadoReto | null = null;
    const crearReto = vi.fn(async () => (creado = retoDePrueba({ respondidos: 0, modo: "torneo" })));
    const { router } = renderizar("/fondeo", { cliente: { crearReto, retoActual: async (modo?: string) => (modo === "torneo" ? creado : null),
      antes: () => new Promise<never>(() => {}) } });
    await userEvent.click(await screen.findByRole("radio", { name: "Torneo ranked" }));
    expect(screen.getByText(/Una cuenta para toda la temporada/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "25.000 $" })).toBeNull();
    expect(screen.getByText(/el mismo para todos/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Oro" }));
    await userEvent.click(screen.getByRole("button", { name: "Empezar reto" }));
    const aviso = await screen.findByRole("dialog", { name: "¿Te inscribes en el torneo?" });
    expect(aviso).toHaveTextContent(/no podrás apuntarte a otro hasta que acabe, el .+\. ¿Estás seguro\?/);
    await userEvent.click(within(aviso).getByRole("button", { name: "Cancelar" }));
    expect(crearReto).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Empezar reto" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Inscribirme" }));
    expect(crearReto).toHaveBeenCalledWith({ modo: "torneo", estilo: "intradia", activos: ["xauusd"], zona: expect.any(String) });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/fondeo/torneo"));
  });

  it("con la cuenta del torneo y un libre abiertos, salen las dos; y si ya participaste, lo dice", async () => {
    const torneo = retoDePrueba({ id: "t".repeat(8) + "-0000-4000-8000-000000000000", modo: "torneo",
      torneo: { temporada: "2026-T5", cierra: "2026-11-01T00:00:00.000Z", dias: 4, diasMinimos: 10, puesto: 3, total: 41 } });
    renderizar("/fondeo", { cliente: { retoActual: async (modo?: string) => (modo === "torneo" ? torneo : retoDePrueba()) } });
    expect(await screen.findByText("Tu cuenta del torneo")).toBeInTheDocument();
    expect(screen.getByText("Tu reto libre")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Continuar" })).toHaveLength(2);
    expect(screen.getByText(/Día 4 de 10/)).toBeInTheDocument();

    const ya = vi.fn(async () => { throw new ErrorApi(409, "ya_inscrito", "x"); });
    renderizar("/fondeo", { cliente: { crearReto: ya, retoActual: async () => null } });
    await userEvent.click((await screen.findAllByRole("radio", { name: "Torneo ranked" })).at(-1)!);
    await userEvent.click((await screen.findAllByRole("button", { name: "Oro" })).at(-1)!);
    await userEvent.click(screen.getAllByRole("button", { name: "Empezar reto" }).at(-1)!);
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Inscribirme" }));
    expect(await screen.findByText("Ya participas en el torneo de esta temporada.")).toBeInTheDocument();
  });

  it("los pasos del riesgo del torneo van del 0,25 % al 2 %", async () => {
    const { PASOS_TORNEO, indiceRiesgo } = await import("./riesgo");
    expect([PASOS_TORNEO[0], PASOS_TORNEO.at(-1)]).toEqual([0.25, 2]);
    expect(PASOS_TORNEO[indiceRiesgo(5, PASOS_TORNEO)]).toBe(2);   // un 5 % guardado del libre empieza en el 2 %
  });
});
