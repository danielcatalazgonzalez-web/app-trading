import type { SetupAntes } from "@app/nucleo";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { RespuestaReto } from "../api/tipos";
import { renderizar } from "../test/renderizar";
import { retoDePrueba } from "../test/reto";

// Sin lienzo: el panel dice qué indicadores dibujaría y, como el de verdad, avisa al terminar la animación del
// resultado (aquí, al momento; o cuando la prueba diga) y al saltarla.
const animacion = vi.hoisted(() => ({ alMomento: true, terminar: () => {} }));
vi.mock("../graficos/PanelGraficos", async () => {
  const { useEffect } = await import("react");
  return {
    PanelGraficos: ({ indicadores, resultado, animar, saltar, alTerminarAnimacion }: {
      indicadores: { tipo: string; periodo?: number }[]; resultado: unknown; animar: boolean; saltar: number; alTerminarAnimacion?: () => void;
    }) => {
      animacion.terminar = () => alTerminarAnimacion?.();
      useEffect(() => {
        if (resultado && animar && animacion.alMomento) alTerminarAnimacion?.();
      }, [resultado, animar]);
      useEffect(() => {
        if (saltar > 0) alTerminarAnimacion?.();
      }, [saltar]);
      return <div data-testid="graficos" data-indicadores={indicadores.map((i) => `${i.tipo}${i.periodo ?? ""}`).join(" ")} />;
    },
  };
});

const ID = retoDePrueba().id;
const velas = Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]);
const antesFalso = (id: string) => ({
  v: 1, id, activo: "xauusd", nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
  unidad: "$", decimales: 2, stop: 4.2, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: velas },
}) as unknown as SetupAntes;
const respuesta = (o: Partial<RespuestaReto> = {}): RespuestaReto => ({
  despues: { v: 1, id: "s7", velas: {}, direccion: "compra", resultado: { r: 1, toca: "objetivo", minutos: 47 } },
  r: 1, cambio: 5_210, reto: retoDePrueba({ saldo: 1_047_210, respondidos: 31, hoy: 4, setupActual: "s8" }), riesgo: 0.5, ...o,
});
const ponerEnLinea = (enLinea: boolean) => {
  Object.defineProperty(navigator, "onLine", { value: enLinea, configurable: true });
  window.dispatchEvent(new Event(enLinea ? "online" : "offline"));
};

afterEach(() => ponerEnLinea(true));
beforeEach(() => { animacion.alMomento = true; });

describe("jugar el reto", () => {
  it("enseña el saldo, el resultado del día, la barra, el día y el setup que toca", async () => {
    const antes = vi.fn(async (_s: string, setup: string) => antesFalso(setup));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes } });
    expect(await screen.findByText("Día 7 de 22 · 3 de 5 hoy")).toBeInTheDocument();
    expect(screen.getByText("10.420 $")).toBeInTheDocument();
    expect(screen.getByText("+420 $")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Saldo 10\.420\s\$: objetivo 11\.000\s\$, límite diario 9\.500\s\$, límite total 9\.000\s\$; si toca el stop/ })).toBeInTheDocument();
    expect(antes).toHaveBeenCalledWith(ID, "s7");
    const salir = screen.getByRole("button", { name: "Abandonar reto" });   // la ✕, en la fila del día, como en el ejercicio
    expect(salir).toHaveTextContent("");
    expect(salir.parentElement).toContainElement(screen.getByText("Día 7 de 22 · 3 de 5 hoy"));
    expect(screen.getByText("Oro")).toBeInTheDocument();
    expect(screen.getByText(/^Intradía · /)).toBeInTheDocument();
  });

  it("las 3 EMAs de la estrategia van en un chip «EMA 21 · 50 · 200», como en el ejercicio; al quitarlo se van las tres", async () => {
    renderizar("/fondeo/jugar", {
      cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => ({ ...antesFalso(id), estrategia: "retroceso_tendencia" }) as SetupAntes },
    });
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    const grupo = screen.getByRole("group", { name: "Indicadores" });
    expect(within(grupo).getAllByRole("button", { name: /^Quitar / }).map((b) => b.getAttribute("aria-label"))).toEqual(["Quitar EMA 21 · 50 · 200"]);
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "ema21 ema50 ema200");
    await userEvent.click(within(grupo).getByRole("button", { name: "Quitar EMA 21 · 50 · 200" }));
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "");
  });

  it("decidir con el teclado: ← baja el riesgo, Enter entra y enseña el resultado; «Siguiente» trae el siguiente", async () => {
    const decidirReto = vi.fn(async () => respuesta());
    const antes = vi.fn(async (_s: string, setup: string) => antesFalso(setup));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes, decidirReto } });
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    await userEvent.keyboard("{ArrowLeft}".repeat(10));   // de 1 % a 0,5 %, de 0,05 en 0,05
    await userEvent.keyboard("{Enter}");
    expect(decidirReto).toHaveBeenCalledWith(ID, "s7", 0.5);
    // como en el ejercicio: en grande lo que cambió el saldo, en $; debajo, la R y lo que se llevó el spread (0,2 R)
    const tarjeta = (await screen.findByText("Tocó el objetivo en 47 min")).closest("section")!;
    expect(await within(tarjeta).findByText("+52 $")).toBeInTheDocument();
    expect(within(tarjeta).getByText("+1,00 R")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Incluye el spread: −10 $")).toBeInTheDocument();
    expect(screen.getByText("Saldo 10.472 $")).toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();   // en el reto mandan los $ del saldo, no 1 lote en euros
    const arriba = vi.spyOn(window, "scrollTo");
    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await vi.waitFor(() => expect(antes).toHaveBeenLastCalledWith(ID, "s8"));
    await vi.waitFor(() => expect(arriba).toHaveBeenCalledWith({ top: 0 }));
    expect(await screen.findByRole("button", { name: /^No entrar/ })).toBeInTheDocument();
  });

  it("tras «Siguiente», el setup nuevo se puede decidir (la barra nueva empieza sin ninguna elegida) y recuerda el riesgo", async () => {
    const decidirReto = vi.fn(async () => respuesta());
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: "Subir el riesgo" }));
    await userEvent.click(screen.getByRole("button", { name: /^Entrar con 1,25\s%/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Siguiente" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1,25\s%/ }));   // el último que usó
    await vi.waitFor(() => expect(decidirReto).toHaveBeenCalledTimes(2));
    expect(decidirReto).toHaveBeenLastCalledWith(ID, "s8", 1.25);
  });

  it("tras decidir el último setup del día, la cabecera sigue en ese día con el saldo nuevo hasta «Siguiente»", async () => {
    const manana = retoDePrueba({ saldo: 1_047_210, saldoInicioDia: 1_047_210, dia: 8, hoy: 1, hoyTotal: 4, respondidos: 31, setupActual: "s8" });
    const decidirReto = vi.fn(async () => respuesta({ reto: manana }));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    await userEvent.keyboard("{Enter}");
    await screen.findByText("Saldo 10.472 $");
    const cabecera = screen.getAllByRole("banner").find((b) => b.textContent?.includes("Día"))!;
    expect(cabecera).toHaveTextContent("Día 7 de 22 · 3 de 5 hoy");
    expect(cabecera).toHaveTextContent("+472 $");   // lo ganado en el día 7, no los +0 $ del 8
    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Día 8 de 22 · 1 de 4 hoy")).toBeInTheDocument();
  });

  it("la tarjeta del setup, en $ con el riesgo elegido; al moverlo cambian la tarjeta, la barra del saldo y los lotes", async () => {
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id) } });
    const dato = async (nombre: string) => (await screen.findByText(nombre, { selector: "dt" })).nextElementSibling as HTMLElement;
    // 1 % de 10.420 $: 104,20 $ por R; el objetivo, a 1,2 R
    expect(await dato("Stop")).toHaveTextContent("−104 $ (−1 R)");
    expect(await dato("Objetivo")).toHaveTextContent("+125 $ (+1,2 R)");
    expect(screen.getByText(/^0,25 lotes/)).toHaveTextContent("0,25 lotes · margen ≈ 992 $");   // 104,20 $ ÷ (4,20 $ × 100 onzas)
    expect(screen.getByRole("img", { name: /si toca el stop, 10\.316\s\$; si toca el objetivo, 10\.545\s\$$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Subir el riesgo" }));
    expect(await dato("Stop")).toHaveTextContent("−130 $ (−1 R)");   // 1,25 %
    expect(screen.getByRole("img", { name: /si toca el stop, 10\.290\s\$/ })).toBeInTheDocument();
  });

  it("tras decidir, la barra del saldo deja de enseñar el stop y el objetivo", async () => {
    const decidirReto = vi.fn(async () => respuesta());
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1\s%/ }));
    await screen.findByText("Saldo 10.472 $");
    expect(screen.getByRole("img", { name: /^Saldo/ })).not.toHaveAccessibleName(/si toca el stop/);
  });

  it("N no entra", async () => {
    const decidirReto = vi.fn(async () => respuesta({ cambio: 0, riesgo: null, reto: retoDePrueba({ respondidos: 31, hoy: 4, setupActual: "s8" }) }));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    await userEvent.keyboard("n");
    expect(decidirReto).toHaveBeenCalledWith(ID, "s7", null);
    // sin entrar no había dinero en juego: la cifra grande, en R, como antes
    const tarjeta = (await screen.findByText("Tocó el objetivo en 47 min")).closest("section")!;
    expect(await within(tarjeta).findByText("+1,00 R")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Te has perdido +1,00 R")).toBeInTheDocument();
    expect(within(tarjeta).queryByText(/\$/)).not.toBeInTheDocument();
    expect(screen.getByText("Saldo 10.420 $")).toBeInTheDocument();
  });

  it("si la respuesta se perdió y se pulsa otra cosa, la tarjeta sigue la decisión guardada (el 409 respondido)", async () => {
    // pulsa «No entrar», pero el servidor ya tenía «Entraría» al 1 % de un intento cuya respuesta no llegó
    const decidirReto = vi.fn(async () => respuesta({ riesgo: 1 }));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    await userEvent.keyboard("n");
    expect(await screen.findByText("Saldo 10.472 $")).toBeInTheDocument();
    expect(await screen.findByText("+52 $")).toBeInTheDocument();   // lo que cambió el saldo, aunque el 1 % de 10.420 $ sean 104 $
    expect(screen.queryByText(/Te has perdido/)).not.toBeInTheDocument();
  });

  it("si abandonar falla, lo dice y sigue en el reto", async () => {
    const abandonarReto = vi.fn(async () => { throw new TypeError("sin red"); });
    const { router } = renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), abandonarReto } });
    await userEvent.click(await screen.findByRole("button", { name: "Abandonar reto" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abandonar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo abandonar el reto. Vuelve a intentarlo.");
    expect(router.state.location.pathname).toBe("/fondeo/jugar");
  });

  it("si el reto termina, «Ver el resultado» lleva al final", async () => {
    const decidirReto = async () => respuesta({ final: { motivo: "superado", pct: 10.41 }, reto: retoDePrueba({ setupActual: null }) });
    const { router } = renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Ver el resultado" }));
    expect(router.state.location.pathname).toBe(`/fondeo/${ID}`);
  });

  it("409 reto_cerrado al decidir: va al final; 409 fuera_de_turno: recarga el estado", async () => {
    const cerrado = renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id),
      decidirReto: async () => { throw new ErrorApi(409, "reto_cerrado", "cerrado"); } } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1\s%/ }));
    await vi.waitFor(() => expect(cerrado.router.state.location.pathname).toBe(`/fondeo/${ID}`));
    cerrado.unmount();

    const retoActual = vi.fn(async () => retoDePrueba());
    renderizar("/fondeo/jugar", { cliente: { retoActual, antes: async (_s, id) => antesFalso(id),
      decidirReto: async () => { throw new ErrorApi(409, "fuera_de_turno", "no toca"); } } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1\s%/ }));
    await vi.waitFor(() => expect(retoActual).toHaveBeenCalledTimes(2));
  });

  it("sin conexión, los botones se desactivan y el setup se queda", async () => {
    const decidirReto = vi.fn(async () => respuesta());
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    act(() => ponerEnLinea(false));
    const grupo = screen.getByRole("group", { name: "Tu decisión" });
    for (const boton of within(grupo).getAllByRole("button")) expect(boton).toBeDisabled();
    expect(within(grupo).getByRole("slider", { name: "Riesgo" })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(decidirReto).not.toHaveBeenCalled();
    act(() => ponerEnLinea(true));
    expect(within(grupo).getByRole("button", { name: /^Entrar con 1\s%/ })).not.toBeDisabled();
  });

  it("si falla la red al decidir, el setup se queda y se puede reintentar", async () => {
    const decidirReto = vi.fn().mockRejectedValueOnce(new ErrorApi(0, "red", "sin red")).mockResolvedValueOnce(respuesta());
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1\s%/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(decidirReto).toHaveBeenLastCalledWith(ID, "s7", 1);
    expect(await screen.findByText("Saldo 10.472 $")).toBeInTheDocument();
  });

  it("como en el ejercicio, la tarjeta y el saldo nuevo esperan a que acabe la animación; mientras, «Saltar animación»", async () => {
    animacion.alMomento = false;
    const decidirReto = vi.fn(async () => respuesta());
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1\s%/ }));
    expect(await screen.findByRole("button", { name: "Saltar animación" })).toBeInTheDocument();
    expect(screen.queryByText("Saldo 10.472 $")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Tocó el/)).not.toBeInTheDocument();
    const cabecera = screen.getAllByRole("banner").find((b) => b.textContent?.includes("Día"))!;
    expect(cabecera).toHaveTextContent("10.420 $");   // el saldo de arriba tampoco adelanta el resultado
    expect(cabecera).toHaveTextContent("+420 $");
    act(() => animacion.terminar());
    expect(await screen.findByText("Saldo 10.472 $")).toBeInTheDocument();
    expect(screen.getByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(cabecera).toHaveTextContent("10.472 $");
    expect(cabecera).toHaveTextContent("+472 $");
  });

  it("el spread de la tarjeta del setup: la estimación con «≈» hasta que se revela el resultado; luego, el exacto, el de «Incluye el spread» (revisión final)", async () => {
    animacion.alMomento = false;
    const decidirReto = vi.fn(async () => respuesta());
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    // 1 % de 10.420 $: 104,20 $ por R; el spread típico del oro, 0,30 ÷ 4,2 = 0,07 R
    expect(await screen.findByText("Spread ≈ −7,44 $ (0,07 R) al cerrar")).toBeInTheDocument();
    await userEvent.keyboard("{ArrowLeft}".repeat(10));   // 0,5 %: 52,10 $ por R
    expect(screen.getByText("Spread ≈ −3,72 $ (0,07 R) al cerrar")).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("button", { name: "Saltar animación" })).toBeInTheDocument();
    expect(screen.getByText("Spread ≈ −3,72 $ (0,07 R) al cerrar")).toBeInTheDocument();   // mientras se anima, aún nada
    act(() => animacion.terminar());
    // tocó el objetivo (1,2 R) y dio 1 R: 0,2 R × 52,10 $, en las dos tarjetas
    const tarjeta = (await screen.findByText("Tocó el objetivo en 47 min")).closest("section")!;
    expect(within(tarjeta).getByText("Incluye el spread: −10 $")).toBeInTheDocument();
    expect(screen.getByText("Spread −10 $ (0,2 R) al cerrar")).toBeInTheDocument();
    expect(screen.queryByText(/^Spread ≈/)).not.toBeInTheDocument();
  });

  it("revelado el resultado, el spread de la tarjeta del setup va con los $ de 1 R del resultado y cuadra al céntimo; el stop y el objetivo no se mueven (revisión final)", async () => {
    // al 0,1 %, 1 R son 10,42 $; tras +0,27 R el saldo cambia 2,81 $ (281,34 céntimos, redondeados): 10,4074 $ por R
    const decidirReto = vi.fn(async () => respuesta({
      despues: { v: 1, id: "s7", velas: {}, direccion: "compra", resultado: { r: 0.27, toca: "objetivo", minutos: 47 } },
      r: 0.27, cambio: 281, riesgo: 0.1, reto: retoDePrueba({ saldo: 1_042_281, respondidos: 31, hoy: 4, setupActual: "s8" }),
    }));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    const dato = (nombre: string) => screen.getByText(nombre, { selector: "dt" }).nextElementSibling as HTMLElement;
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    await userEvent.keyboard("{ArrowLeft}".repeat(18));   // de 1 % a 0,1 %
    expect(screen.getByText("Spread ≈ −0,74 $ (0,07 R) al cerrar")).toBeInTheDocument();
    expect(dato("Stop")).toHaveTextContent("−10 $ (−1 R)");
    expect(dato("Objetivo")).toHaveTextContent("+13 $ (+1,2 R)");   // 1,2 × 10,42 $
    await userEvent.keyboard("{Enter}");
    expect(decidirReto).toHaveBeenCalledWith(ID, "s7", 0.1);
    // 1,2 − 0,27 = 0,93 R de spread: × 10,4074 $ son 9,68 $ (con los 10,42 $ del riesgo saldrían 9,69 $)
    const tarjeta = (await screen.findByText("Tocó el objetivo en 47 min")).closest("section")!;
    expect(within(tarjeta).getByText("Incluye el spread: −9,68 $")).toBeInTheDocument();
    expect(screen.getByText("Spread −9,68 $ (0,9 R) al cerrar")).toBeInTheDocument();
    // lo que se jugó no cambia al revelarse (con los 10,4074 $ del cambio, el objetivo saldría +12 $)
    expect(dato("Stop")).toHaveTextContent("−10 $ (−1 R)");
    expect(dato("Objetivo")).toHaveTextContent("+13 $ (+1,2 R)");
  });

  it("cerrado por tiempo no hay spread exacto que cuadrar: la tarjeta del setup sigue con la estimación y los $ del riesgo (revisión final)", async () => {
    // al 0,1 %, +0,03 R por tiempo: el saldo cambia 0,31 $ (31,26 céntimos, redondeados), 10,33 $ por R en vez de 10,42 $
    const decidirReto = vi.fn(async () => respuesta({
      despues: { v: 1, id: "s7", velas: {}, direccion: "compra", resultado: { r: 0.03, toca: "tiempo", minutos: 240 } },
      r: 0.03, cambio: 31, riesgo: 0.1, reto: retoDePrueba({ saldo: 1_042_031, respondidos: 31, hoy: 4, setupActual: "s8" }),
    }));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    const dato = (nombre: string) => screen.getByText(nombre, { selector: "dt" }).nextElementSibling as HTMLElement;
    await screen.findByText("Día 7 de 22 · 3 de 5 hoy");
    await userEvent.keyboard("{ArrowLeft}".repeat(18));   // de 1 % a 0,1 %
    expect(dato("Objetivo")).toHaveTextContent("+13 $ (+1,2 R)");   // 1,2 × 10,42 $
    await userEvent.keyboard("{Enter}");
    const tarjeta = (await screen.findByText(/^Se cerró al agotarse el tiempo/)).closest("section")!;
    expect(within(tarjeta).queryByText(/Incluye el spread/)).not.toBeInTheDocument();
    expect(screen.getByText("Spread ≈ −0,74 $ (0,07 R) al cerrar")).toBeInTheDocument();
    expect(dato("Objetivo")).toHaveTextContent("+13 $ (+1,2 R)");   // con los 10,33 $ del cambio saldrían +12 $
  });

  it("si falla el servidor o un límite, no dice «no hay conexión»", async () => {
    const limite = "Has respondido muchos setups seguidos: espera un minuto";
    const decidirReto = vi.fn().mockRejectedValueOnce(new ErrorApi(429, "limite_minuto", limite))
      .mockRejectedValueOnce(new ErrorApi(500, "interno", "Error interno"));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: /^Entrar con 1\s%/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(limite);
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await vi.waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No se pudo enviar tu decisión. El setup sigue aquí."));
    expect(screen.getByRole("alert")).not.toHaveTextContent("no hay conexión");
  });

  it("con el diálogo de abandonar abierto, los atajos no deciden ni pasan al siguiente", async () => {
    const decidirReto = vi.fn(async () => respuesta());
    const antes = vi.fn(async (_s: string, setup: string) => antesFalso(setup));
    renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes, decidirReto } });
    await userEvent.click(await screen.findByRole("button", { name: "Abandonar reto" }));
    await userEvent.keyboard("n");
    expect(decidirReto).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Seguir" }));
    await userEvent.keyboard("n");
    await screen.findByText("Saldo 10.472 $");
    await userEvent.click(screen.getByRole("button", { name: "Abandonar reto" }));
    await userEvent.keyboard("{ArrowRight}");
    expect(antes).toHaveBeenCalledTimes(1);   // solo el primero: no pasó al siguiente
  });

  it("«Abandonar reto» pide confirmación y lleva al final", async () => {
    const abandonarReto = vi.fn(async () => ({ motivo: "abandonado" as const, pct: 4.2 }));
    const { router } = renderizar("/fondeo/jugar", { cliente: { retoActual: async () => retoDePrueba(), antes: async (_s, id) => antesFalso(id), abandonarReto } });
    await userEvent.click(await screen.findByRole("button", { name: "Abandonar reto" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Abandonar" }));
    expect(abandonarReto).toHaveBeenCalledWith(ID);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/fondeo/${ID}`));
  });

  it("sin reto abierto, vuelve a configurarlo", async () => {
    const { router } = renderizar("/fondeo/jugar");
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/fondeo"));
  });
});
