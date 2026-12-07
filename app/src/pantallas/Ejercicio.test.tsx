import { type EntradaCatalogo, type SetupAntes, construirResumen } from "@app/nucleo";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { ResultadoSetup } from "../api/tipos";
import { simularPantalla } from "../test/preparar";
import { renderizar, botonEmpezar } from "../test/renderizar";

// Sin lienzo en jsdom: el panel solo dice qué indicadores dibujaría y de qué color (índice en la paleta). Como el de
// verdad, avisa al terminar la animación del resultado (aquí, al momento; o cuando la prueba diga) y al saltarla.
const animacion = vi.hoisted(() => ({ alMomento: true, terminar: () => {} }));
vi.mock("../graficos/PanelGraficos", async () => {
  const { useEffect } = await import("react");
  return {
    PanelGraficos: ({ indicadores, tonos, resultado, animar, saltar, alTerminarAnimacion }: {
      indicadores: { tipo: string; periodo?: number }[]; tonos?: Record<string, number[]>; resultado: unknown; animar: boolean; saltar: number;
      alTerminarAnimacion?: () => void;
    }) => {
      animacion.terminar = () => alTerminarAnimacion?.();
      useEffect(() => {
        if (resultado && animar && animacion.alMomento) alTerminarAnimacion?.();
      }, [resultado, animar]);
      useEffect(() => {
        if (saltar > 0) alTerminarAnimacion?.();
      }, [saltar]);
      return <div data-testid="graficos" data-indicadores={indicadores.map((i) => `${i.tipo}${i.periodo ?? ""}`).join(" ")} data-tonos={JSON.stringify(tonos ?? null)} />;
    },
  };
});

const IDS = ["aaaaaaaaaaa2", "aaaaaaaaaaa3"];
const velas = Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]);
const antesFalso = (id: string) => ({
  v: 1, id, activo: "xauusd", nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
  unidad: "$", decimales: 2, stop: 4.2, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: velas },
}) as unknown as SetupAntes;
const resultadoFalso = (id: string) => ({
  v: 1, id, direccion: "compra", velas: {},
  compra: { r: 1.17, toca: "objetivo", minutos: 47 }, venta: { r: -1.03, toca: "stop", minutos: 20 },
}) as unknown as ResultadoSetup;
const entrada = { id: "x", estrategia: "rebote_rsi", direccion: "compra", etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", puntos_dificultad: 0, indicadores: [] } } as unknown as EntradaCatalogo;
const resumen = construirResumen([{ activo: "xauusd", estilo: "intradia", setups: [entrada, entrada] }], [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }]);

beforeEach(() => {
  vi.stubGlobal("fetch", async () => Response.json(resumen));
  animacion.alMomento = true;
});
afterEach(() => vi.unstubAllGlobals());

describe("sesión de entrenamiento", () => {
  it("de principio a fin en el nivel 1: decidir, ver el resultado, pasar y ver el resumen", async () => {
    const responder = vi.fn(async (_s: string, setup: string, _decision: string) => resultadoFalso(setup));
    const { router } = renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),
        responder,
      },
    });
    await userEvent.click(await botonEmpezar());

    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    const salir = screen.getByRole("button", { name: "Abandonar sesión" });   // la ✕, en la fila del contador
    expect(salir).toHaveTextContent("");
    expect(salir.parentElement).toContainElement(screen.getByText("1 / 2"));
    expect(screen.getByText(/ · \d{2}:45$/)).toBeInTheDocument();   // la hora, sin día de la semana (fijo en el catálogo)
    expect(screen.queryByText(/Tocó/)).not.toBeInTheDocument();       // nada del resultado antes de responder
    await userEvent.keyboard("s");                                      // «Entraría»
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(screen.getByText("+423 €")).toBeInTheDocument();   // 1,17 R × 1 lote de oro (4,20 $ × 100 onzas × 0,86)
    expect(screen.getByText("+1,17 R")).toBeInTheDocument();
    // tocó el objetivo (5,04 / 4,2 = 1,2 R) y dio 1,17 R: 0,03 R de spread × 361,2 € por R
    expect(screen.getByText("Incluye el spread: −11 €")).toBeInTheDocument();
    expect(screen.getByText(/El RSI 14 volvió a subir/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Tu decisión" })).not.toBeInTheDocument();   // definitiva

    const arriba = vi.spyOn(window, "scrollTo");
    await userEvent.click(screen.getByRole("button", { name: "Siguiente →" }));
    expect(await screen.findByText("2 / 2")).toBeInTheDocument();
    expect(arriba).toHaveBeenCalledWith({ top: 0 });   // el setup nuevo empieza arriba, con su cabecera a la vista
    await userEvent.click(screen.getByRole("button", { name: /^No entraría/ }));
    expect(await screen.findByText("Te has perdido +423 € (+1,17 R)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver resumen →" }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/sesion/resumen"));
    expect(await screen.findByRole("heading", { name: "Sesión terminada" })).toBeInTheDocument();
    // el total en euros, como cada resultado: entró en el primero (+1,17 R × 361,2 €); el segundo lo descartó
    const total = screen.getByText("R total").parentElement!;
    expect(within(total).getByText("+1,17 R")).toBeInTheDocument();
    expect(within(total).getByText("Con 1 lote en cada uno: +423 €")).toBeInTheDocument();
    expect(screen.getByText("De los setups que descartaste, 1 habría ganado y 0 habrían perdido.")).toBeInTheDocument();
    expect(responder.mock.calls.map((c) => c[2])).toEqual(["entraria", "no_entraria"]);
  });

  it("al responder no salen puntos, aunque la respuesta los traiga: Entrenar no puntúa (spec del 2026-10-29, §4.6)", async () => {
    const vista = { puntuacion: 1500, rango: "intermedio", division: 2, calibrando: null, leyenda: false };
    const conPuntos = (setup: string) => ({ ...resultadoFalso(setup), puntos: 12,
      puntuacion: { cambio: 12, antes: vista, despues: { ...vista, puntuacion: 1512 } } }) as unknown as ResultadoSetup;
    renderizar("/entrenar", {
      cliente: { crearSesion: async () => ({ id: "s1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup), responder: async (_s, setup) => conPuntos(setup) },
    });
    await userEvent.click(await botonEmpezar());
    await screen.findByText("COMPRA");
    await userEvent.keyboard("s");
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(screen.queryByLabelText("+12 puntos")).toBeNull();
  });

  it("invitado que se queda sin setups de prueba a mitad: aviso con «Crea tu cuenta gratis», sin error ni botones", async () => {
    renderizar("/entrenar", {
      cliente: {
        yo: async () => ({ id: "u", anonimo: true, respondidos: 19, mayorEdad: true }),
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),
        responder: async () => {
          throw new ErrorApi(403, "limite_invitado", "Has usado tus 20 setups de prueba");
        },
      },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    await userEvent.keyboard("s");
    expect(await screen.findByText("Has usado tus 20 setups de prueba")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
    expect(screen.queryByText(/No se ha podido resolver/)).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Tu decisión" })).not.toBeInTheDocument();
  });

  it("un resultado que llega cuando ya está en el siguiente setup avisa con sus euros y su R", async () => {
    let llegar: () => void = () => {};
    const responder = vi.fn((_s: string, setup: string) => new Promise<ResultadoSetup>((ok) => { llegar = () => ok(resultadoFalso(setup)); }));
    renderizar("/entrenar", {
      cliente: { crearSesion: async () => ({ id: "s1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup), responder },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
    await userEvent.keyboard("s");
    expect(screen.queryByText(/Resultado pendiente/)).not.toBeInTheDocument();   // no parpadea mientras el servidor contesta
    expect(await screen.findByText(/Resultado pendiente/, {}, { timeout: 3000 })).toBeInTheDocument();   // solo si tarda
    await userEvent.click(screen.getByRole("button", { name: "Siguiente →" }));
    expect(await screen.findByText("2 / 2")).toBeInTheDocument();
    llegar();
    expect(await screen.findByText("Setup 1: +423 € (+1,17 R)")).toBeInTheDocument();
  });

  it("invitado: ve un indicador; si elige otro, ve solo ese; si lo quita, vuelve el de la estrategia", async () => {
    renderizar("/entrenar", {
      cliente: {
        yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }),
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),
      },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar RSI 14" })).toBeInTheDocument();   // el de la estrategia
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    await userEvent.click(await screen.findByRole("button", { name: "MACD 12-26-9" }));
    await userEvent.click(screen.getByRole("button", { name: "ATR 14" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Quitar ATR 14" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar MACD 12-26-9" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar RSI 14" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Quitar ATR 14" }));
    expect(screen.getByRole("button", { name: "Quitar RSI 14" })).toBeInTheDocument();
  });

  it("invitado en «Retroceso en tendencia»: sus 3 EMAs son un indicador, un chip «EMA 21 · 50 · 200» con una sola ×", async () => {
    renderizar("/entrenar", {
      cliente: {
        yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }),
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => ({ ...antesFalso(setup), estrategia: "retroceso_tendencia" }) as SetupAntes,
      },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    const grupo = screen.getByRole("group", { name: "Indicadores" });
    expect(within(grupo).getAllByRole("button", { name: /^Quitar / }).map((b) => b.getAttribute("aria-label"))).toEqual(["Quitar EMA 21 · 50 · 200"]);
    const graficos = screen.getByTestId("graficos");
    expect(graficos).toHaveAttribute("data-indicadores", "ema21 ema50 ema200");
    expect(JSON.parse(graficos.dataset.tonos!)).toEqual({ "ema-21": [0], "ema-50": [1], "ema-200": [2] });
    // elegir otro lo sustituye; quitarlo devuelve las 3 EMAs
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    await userEvent.click(await screen.findByRole("button", { name: "RSI 14" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "rsi14");
    await userEvent.click(screen.getByRole("button", { name: "Quitar RSI 14" }));
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "ema21 ema50 ema200");
    // y su × las quita las tres a la vez
    await userEvent.click(screen.getByRole("button", { name: "Quitar EMA 21 · 50 · 200" }));
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "");
    expect(screen.queryByRole("button", { name: /^Quitar / })).not.toBeInTheDocument();
  });

  it("registrado: si quita las EMAs de la estrategia, el color de los que añadió no cambia", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ indicadoresExtra: [{ tipo: "rsi", periodo: 14 }] }));
    renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => ({ ...antesFalso(setup), estrategia: "retroceso_tendencia" }) as SetupAntes,
      },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    const tonos = () => JSON.parse(screen.getByTestId("graficos").dataset.tonos!);
    expect(tonos()["rsi-14"]).toEqual([3]);
    await userEvent.click(screen.getByRole("button", { name: "Quitar EMA 21 · 50 · 200" }));
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "rsi14");
    expect(tonos()["rsi-14"]).toEqual([3]);
  });

  it("invitado: lo que elige vale solo para ese setup; el siguiente empieza con el de su estrategia y no se guarda nada", async () => {
    renderizar("/entrenar", {
      cliente: {
        yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }),
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => (setup === IDS[0] ? antesFalso(setup) : { ...antesFalso(setup), estrategia: "retroceso_tendencia" }) as SetupAntes,
        responder: async (_s: string, setup: string) => resultadoFalso(setup),
      },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    await userEvent.click(await screen.findByRole("button", { name: "MACD 12-26-9" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "macd");
    await userEvent.keyboard("s");
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Siguiente →" }));
    expect(await screen.findByText("2 / 2")).toBeInTheDocument();
    // el segundo es un «Retroceso en tendencia»: sus 3 EMAs, no el MACD del anterior
    expect(screen.getByTestId("graficos")).toHaveAttribute("data-indicadores", "ema21 ema50 ema200");
    expect(screen.queryByRole("button", { name: "Quitar MACD 12-26-9" })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("preferencias") ?? "{}").indicadoresExtra ?? []).toEqual([]);
  });

  it("invitado con indicadores guardados (de otra versión): no cuentan, ve el de la estrategia", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ indicadoresExtra: [{ tipo: "macd", rapida: 12, lenta: 26, senal: 9 }, { tipo: "atr", periodo: 14 }] }));
    renderizar("/entrenar", {
      cliente: {
        yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }),
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),
      },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    const grupo = screen.getByRole("group", { name: "Indicadores" });
    expect(within(grupo).getAllByRole("button", { name: /^Quitar / }).map((b) => b.getAttribute("aria-label"))).toEqual(["Quitar RSI 14"]);
  });

  it("en un activo sin datos de volumen, «Volumen» no se puede elegir y uno guardado no cuenta", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ indicadoresExtra: [{ tipo: "volumen" }] }));
    renderizar("/entrenar", {
      cliente: {
        yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }),
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),   // sus velas traen volumen 0
      },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar RSI 14" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar Volumen" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    const volumen = await screen.findByRole("button", { name: "Volumen" });
    expect(volumen).toBeDisabled();
    expect(volumen).toHaveAccessibleDescription("Este activo no trae datos de volumen.");
  });

  it("registrado: puede añadir varios indicadores", async () => {
    renderizar("/entrenar", {
      cliente: { crearSesion: async () => ({ id: "s1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup) },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    await userEvent.click(await screen.findByRole("button", { name: "MACD 12-26-9" }));
    await userEvent.click(screen.getByRole("button", { name: "ATR 14" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Quitar MACD 12-26-9" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar ATR 14" })).toBeInTheDocument();
  });

  it("el ejercicio no enseña el identificador del setup", async () => {
    renderizar("/entrenar", { cliente: { crearSesion: async () => ({ id: "s1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup) } });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(IDS[0]))).not.toBeInTheDocument();
  });

  it("sin sesión, el ejercicio lleva a Entrenar", async () => {
    const { router } = renderizar("/sesion");
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
  });
});

describe("sesión: estados atascados (revisión final)", () => {
  it("si no se puede descargar el setup, lo dice y ofrece «Reintentar»", async () => {
    let fallos = 0;
    renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async (_s, setup) => {
          if (fallos++ < 1) throw new ErrorApi(0, "red", "No hay conexión con el servidor");
          return antesFalso(setup);
        },
      },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByRole("heading", { name: "Sin conexión" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("COMPRA")).toBeInTheDocument();
  });

  it("si el servidor pide ir más despacio (límite por minuto), dice «Un momento» en vez de «Sin conexión» o siluetas sin fin", async () => {
    renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => ({ id: "s1", setups: IDS }),
        antes: async () => { throw new ErrorApi(429, "limite_minuto", "…", 30); },
      },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByRole("heading", { name: "Un momento" })).toBeInTheDocument();
    expect(screen.getByText(/el siguiente setup llega solo en menos de un minuto/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sin conexión" })).not.toBeInTheDocument();
  });

  it("con el límite diario, al acabarse los descargados lo dice en vez de quedarse cargando", async () => {
    const seis = ["aaaaaaaaaaa2", "aaaaaaaaaaa3", "aaaaaaaaaaa4", "aaaaaaaaaaa5", "aaaaaaaaaaa6", "aaaaaaaaaaa7"];
    renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => ({ id: "s1", setups: seis }),
        antes: async (_s, setup) => antesFalso(setup),
        responder: async () => { throw new ErrorApi(429, "limite_dia", "…", 3600); },
      },
    });
    await userEvent.click(await botonEmpezar());
    for (let i = 0; i < 5; i++) {
      await screen.findByText(`${i + 1} / 6`);
      await userEvent.click(screen.getByRole("button", { name: /^Dudo/ }));
      // con el límite, la respuesta se queda pendiente: «Siguiente» llega con el aviso, que espera 1,5 s
      await userEvent.click(await screen.findByRole("button", { name: /Siguiente/ }, { timeout: 3000 }));
    }
    expect(await screen.findByRole("heading", { name: "Límite de hoy" })).toBeInTheDocument();
  });

  it("con el límite diario, al volver a la app se prueba otra vez a enviar: el tope pasa con las horas", async () => {
    let conTope = true;
    const responder = vi.fn(async (_s: string, setup: string) => {
      if (conTope) throw new ErrorApi(429, "limite_dia", "…", 3600);
      return resultadoFalso(setup);
    });
    renderizar("/entrenar", {
      cliente: { crearSesion: async () => ({ id: "s1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup), responder },
    });
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^Dudo/ }));
    expect(await screen.findByText(/Has llegado al máximo de 200 setups de hoy/)).toBeInTheDocument();
    conTope = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(screen.queryByText(/Has llegado al máximo de 200 setups de hoy/)).not.toBeInTheDocument());
    expect(responder).toHaveBeenCalledTimes(2);
  });

  it("«Otra sesión» no se puede pulsar dos veces mientras se crea", async () => {
    let llamadas = 0;
    renderizar("/entrenar", {
      cliente: {
        crearSesion: async () => (++llamadas === 1 ? { id: "s1", setups: [IDS[0]] } : new Promise<never>(() => {})),
        antes: async (_s, setup) => antesFalso(setup),
        responder: async (_s, setup) => resultadoFalso(setup),
      },
    });
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^Dudo/ }));
    await screen.findByText(/^Tocó el/);   // el resultado ya llegó (el botón del estado «pendiente» se sustituye)
    await userEvent.click(screen.getByRole("button", { name: "Ver resumen →" }));
    const otra = await screen.findByRole("button", { name: "Otra sesión" });
    await userEvent.click(otra);
    await userEvent.click(otra);
    expect(llamadas).toBe(2);
  });
});

describe("animación del resultado y «Quitar animaciones» del móvil", () => {
  const unSetup = (): Parameters<typeof renderizar>[1] => ({
    cliente: {
      crearSesion: async () => ({ id: "s1", setups: [IDS[0]] }),
      antes: async (_s, setup) => antesFalso(setup),
      responder: async (_s, setup) => resultadoFalso(setup),
    },
  });

  it("si el móvil pide menos animaciones, el resultado sale de golpe (sin «Saltar animación»)", async () => {
    simularPantalla({ sinAnimaciones: true });
    renderizar("/entrenar", unSetup());
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^Dudo/ }));
    await screen.findByText(/^Tocó el/);
    expect(screen.queryByRole("button", { name: "Saltar animación" })).not.toBeInTheDocument();
  });

  it("con «Animación del resultado: Siempre» en Ajustes, se anima aunque el móvil pida menos animaciones", async () => {
    animacion.alMomento = false;
    simularPantalla({ sinAnimaciones: true });
    localStorage.setItem("preferencias", JSON.stringify({ animacion: "siempre" }));
    renderizar("/entrenar", unSetup());
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^Dudo/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Saltar animación" }));
    expect(await screen.findByText(/^Tocó el/)).toBeInTheDocument();
  });

  it("con animación, la tarjeta del resultado espera a que acabe (no chafa el final); al acabar, entra y cuenta", async () => {
    animacion.alMomento = false;
    renderizar("/entrenar", unSetup());
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^Entraría/ }));
    expect(await screen.findByRole("button", { name: "Saltar animación" })).toBeInTheDocument();
    expect(screen.queryByText(/^Tocó el/)).not.toBeInTheDocument();
    act(() => animacion.terminar());
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(await screen.findByText("+423 €")).toBeInTheDocument();   // la cifra, ya contada
    expect(screen.queryByRole("button", { name: "Saltar animación" })).not.toBeInTheDocument();
  });

  it("el spread de la tarjeta del setup: la estimación con «≈» hasta que se revela el resultado; luego, el exacto, el de «Incluye el spread» (revisión final)", async () => {
    animacion.alMomento = false;
    renderizar("/entrenar", unSetup());
    await userEvent.click(await botonEmpezar());
    // el spread típico del oro con 1 lote (0,30 $ × 100 onzas × 0,86) y entre su stop (0,30 ÷ 4,2 = 0,07 R)
    expect(await screen.findByText("Spread ≈ −26 € (0,07 R) al cerrar")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Entraría/ }));
    expect(await screen.findByRole("button", { name: "Saltar animación" })).toBeInTheDocument();
    expect(screen.getByText("Spread ≈ −26 € (0,07 R) al cerrar")).toBeInTheDocument();   // mientras se anima, aún nada
    act(() => animacion.terminar());
    // tocó el objetivo (5,04 ÷ 4,2 = 1,2 R) y dio 1,17 R: 0,03 R × 361,2 € de stop, en las dos tarjetas
    expect(await screen.findByText("Incluye el spread: −11 €")).toBeInTheDocument();
    expect(screen.getByText("Spread −11 € (0,03 R) al cerrar")).toBeInTheDocument();
    expect(screen.queryByText(/^Spread ≈/)).not.toBeInTheDocument();
  });
});

// Entrenar en Examen, como al llegar de «Haz un examen» (el modo ya no se guarda: arreglo 6).
const ENTRENAR_EN_EXAMEN = { pathname: "/entrenar", state: { modo: "examen" } };

describe("ejercicio en modo examen", () => {
  it("sin resultado entre setups; «Terminar ahora» confirma y lleva a la revisión", async () => {
    const terminarExamen = vi.fn(async () => ({ id: "e1" }) as never);
    const { router } = renderizar(ENTRENAR_EN_EXAMEN, {
      cliente: {
        crearSesion: async () => ({ id: "e1", setups: IDS }),
        antes: async (_s, setup) => antesFalso(setup),
        responder: async () => ({ ok: true as const }),
        terminarExamen,
      },
    });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByText("Examen · 1 / 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Comprar/ }));
    expect(await screen.findByText("Examen · 2 / 2")).toBeInTheDocument();
    expect(screen.queryByText(/^Tocó el/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Terminar ahora" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent("Los setups que no hayas respondido cuentan como fallados.");   // decidido el 2026-10-31
    await userEvent.click(within(dialogo).getByRole("button", { name: "Terminar el examen" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes/e1"));
    expect(terminarExamen).toHaveBeenCalledWith("e1");
  });

  it("si el tope del día no deja enviar las respuestas, al cerrar lo dice en vez de quedarse cargando", async () => {
    const terminarExamen = vi.fn(async () => ({ id: "e1" }) as never);
    renderizar(ENTRENAR_EN_EXAMEN, {
      cliente: {
        crearSesion: async () => ({ id: "e1", setups: [IDS[0]] }),
        antes: async (_s, setup) => antesFalso(setup),
        responder: async () => { throw new ErrorApi(429, "limite_dia", "…", 3600); },
        terminarExamen,
      },
    });
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^No operar/ }));
    expect(await screen.findByRole("heading", { name: "Límite de hoy" })).toBeInTheDocument();
    expect(screen.getByText(/mañana podrás terminar el examen/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(terminarExamen).not.toHaveBeenCalled();
  });

  it("al responder el último, se cierra solo y lleva a la revisión", async () => {
    const { router } = renderizar(ENTRENAR_EN_EXAMEN, {
      cliente: {
        crearSesion: async () => ({ id: "e1", setups: [IDS[0]] }),
        antes: async (_s, setup) => antesFalso(setup),
        responder: async () => ({ ok: true as const }),
        terminarExamen: async () => ({ id: "e1" }) as never,
      },
    });
    await userEvent.click(await botonEmpezar());
    await userEvent.click(await screen.findByRole("button", { name: /^No operar/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes/e1"));
  });
});

describe("la barra de decisión en el examen", () => {
  it("entre setups no se anima: nunca hay dos barras a la vez (la del siguiente sale enseguida)", async () => {
    MotionGlobalConfig.skipAnimations = false;   // con las animaciones de verdad: una barra saliendo se vería junto a la nueva
    onTestFinished(() => { MotionGlobalConfig.skipAnimations = true; });
    renderizar(ENTRENAR_EN_EXAMEN, {
      cliente: { crearSesion: async () => ({ id: "e1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup), responder: async () => ({ ok: true as const }) },
    });
    await userEvent.click(await botonEmpezar());
    await screen.findByText("Examen · 1 / 2");
    await userEvent.click(screen.getByRole("button", { name: /^No operar/ }));
    await screen.findByText("Examen · 2 / 2");
    expect(screen.getAllByRole("group", { name: "Tu decisión" })).toHaveLength(1);
  });
});
