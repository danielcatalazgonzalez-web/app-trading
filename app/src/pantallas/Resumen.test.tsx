import { type EntradaCatalogo, type SetupAntes, construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { ResultadoSetup } from "../api/tipos";
import { renderizar, botonEmpezar } from "../test/renderizar";

// Sin lienzo en jsdom: ni los gráficos ni la imagen de la tarjeta se dibujan de verdad (la imagen, en el e2e).
vi.mock("../graficos/PanelGraficos", async () => {
  const { useEffect } = await import("react");
  return {
    PanelGraficos: ({ resultado, animar, alTerminarAnimacion }: { resultado: unknown; animar: boolean; alTerminarAnimacion?: () => void }) => {
      useEffect(() => {
        if (resultado && animar) alTerminarAnimacion?.();
      }, [resultado, animar]);
      return <div data-testid="graficos" />;
    },
  };
});
const tarjeta = vi.hoisted(() => ({
  dibujar: vi.fn(async (_d: unknown) => new Blob(["png"], { type: "image/png" })),
  compartir: vi.fn(async (_b: Blob, _nombre: string): Promise<"compartida" | "descargada" | "cancelada"> => "descargada"),
}));
vi.mock("../compartir/tarjetaSesion", async (original) => ({
  ...(await original<typeof import("../compartir/tarjetaSesion")>()), dibujarTarjeta: tarjeta.dibujar,
}));
vi.mock("../compartir/compartirImagen", () => ({ compartirImagen: tarjeta.compartir }));

const IDS = ["aaaaaaaaaaa2", "aaaaaaaaaaa3"];
const antesFalso = (id: string, stop = 4.2, activo = "xauusd") => ({
  v: 1, id, activo, nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
  unidad: "$", decimales: 2, stop, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]) },
}) as unknown as SetupAntes;
// la estrategia compraba y ganó: «Entraría» acierta y «No entraría» falla
const resultadoFalso = (id: string, r = 1.17) => ({
  v: 1, id, direccion: "compra", velas: {}, compra: { r, toca: "objetivo", minutos: 47 }, venta: { r: -1.03, toca: "stop", minutos: 20 },
}) as unknown as ResultadoSetup;
const entrada = { id: "x", estrategia: "rebote_rsi", direccion: "compra", etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil", puntos_dificultad: 0, indicadores: [] } } as unknown as EntradaCatalogo;
const resumen = construirResumen([{ activo: "xauusd", estilo: "intradia", setups: [entrada, entrada] }], [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }]);

beforeEach(() => {
  vi.stubGlobal("fetch", async () => Response.json(resumen));
  localStorage.setItem("preferencias", JSON.stringify({ filtros: { activos: ["xauusd"] } }));
  tarjeta.dibujar.mockClear();
  tarjeta.compartir.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

/** Juega una sesión de Entrenar de dos setups con esas decisiones y llega al resumen. */
async function jugar(decisiones: RegExp[], cliente: NonNullable<Parameters<typeof renderizar>[1]>["cliente"] = {}) {
  renderizar("/entrenar", {
    cliente: { crearSesion: async () => ({ id: "s1", setups: IDS }), antes: async (_s, setup) => antesFalso(setup), responder: async (_s, setup) => resultadoFalso(setup), ...cliente },
  });
  await userEvent.click(await botonEmpezar());
  for (const [i, decision] of decisiones.entries()) {
    await userEvent.click(await screen.findByRole("button", { name: decision }));
    await userEvent.click(await screen.findByRole("button", { name: i < decisiones.length - 1 ? "Siguiente →" : "Ver resumen →" }));
  }
  await screen.findByRole("heading", { name: "Sesión terminada" });
}

/** «Compartir tarjeta», ya pulsable: espera al catálogo, que llega tras pintar, para empezar a dibujar la tarjeta. */
async function compartir() {
  const boton = screen.getByRole("button", { name: "Compartir tarjeta" });
  await vi.waitFor(() => expect(boton).toBeEnabled());
  return boton;
}

describe("las cifras del resumen", () => {
  // 1 lote: el primer setup vale 860 € por R (stop 10) y el segundo 86 € (stop 1); +0,89 R y −1,03 R: ganó en euros, perdió en R
  const clienteMixto = {
    antes: async (_s: string, setup: string) => antesFalso(setup, setup === IDS[0] ? 10 : 1),
    responder: async (_s: string, setup: string) => resultadoFalso(setup, setup === IDS[0] ? 0.89 : -1.03),
  };

  it("con euros, la cifra grande es la R total y los euros van debajo, pequeños: una ganancia cara no tapa las pérdidas", async () => {
    await jugar([/^Entraría/, /^Entraría/], clienteMixto);
    const tarjetaR = screen.getByText("R total").parentElement!;
    expect(within(tarjetaR).getByText("−0,14 R")).toBeInTheDocument();
    expect(within(tarjetaR).getByText("Con 1 lote en cada uno: +677 €")).toBeInTheDocument();
    expect(screen.queryByText("Total")).not.toBeInTheDocument();
  });

  it("sin euros (un activo sin lote), solo la R total", async () => {
    await jugar([/^Entraría/, /^Entraría/], { antes: async (_s, setup) => antesFalso(setup, 4.2, "activodesconocido") });
    const tarjetaR = screen.getByText("R total").parentElement!;
    expect(within(tarjetaR).getByText("+2,34 R")).toBeInTheDocument();
    expect(screen.queryByText(/Con 1 lote/)).not.toBeInTheDocument();
  });
});

describe("la tarjeta de la sesión en el resumen (spec del 2026-10-29, §4.6)", () => {
  it("«Compartir tarjeta» la dibuja con lo de la sesión y la comparte; si el navegador la descarga, lo dice", async () => {
    await jugar([/^Entraría/, /^No entraría/]);
    await userEvent.click(await compartir());
    expect(tarjeta.dibujar).toHaveBeenCalledWith(expect.objectContaining({
      eleccion: "Oro · Nivel 1", aciertos: 1, decisiones: 2, pct: 50, pctAzar: 50, casillas: ["acierto", "fallo"], entradas: 1,
    }), false);   // sin el preajuste para daltónicos
    expect(tarjeta.compartir).toHaveBeenCalledWith(await tarjeta.dibujar.mock.results[0].value, expect.stringMatching(/^tarjeta-entrenar-\d{4}-\d{2}-\d{2}\.png$/));
    expect(await screen.findByText("Tarjeta descargada")).toBeInTheDocument();
  });

  it("mientras no hay tarjeta que compartir (llega el catálogo), «Compartir tarjeta» espera: pulsarlo no se pierde", async () => {
    // Entrenar recibe el catálogo; el del resumen se queda en camino hasta que se suelta
    let soltar: (() => void) | null = null;
    let pedidas = 0;
    vi.stubGlobal("fetch", () => (++pedidas === 1 ? Promise.resolve(Response.json(resumen))
      : new Promise<Response>((r) => { soltar = () => r(Response.json(resumen)); })));
    await jugar([/^Entraría/, /^No entraría/]);
    const boton = screen.getByRole("button", { name: "Compartir tarjeta" });
    expect(boton).toBeDisabled();
    await vi.waitFor(() => expect(soltar).not.toBeNull());
    soltar!();
    await vi.waitFor(() => expect(boton).toBeEnabled());
    await userEvent.click(boton);
    expect(await screen.findByText("Tarjeta descargada")).toBeInTheDocument();
  });

  it("la imagen ya está dibujada al llegar al resumen: compartir no espera a dibujar y sale dentro del toque (iOS)", async () => {
    await jugar([/^Entraría/, /^No entraría/]);
    await vi.waitFor(() => expect(tarjeta.dibujar).toHaveBeenCalled());   // antes de pulsar
    const dibujadas = tarjeta.dibujar.mock.calls.length;
    await userEvent.click(await compartir());
    expect(tarjeta.dibujar).toHaveBeenCalledTimes(dibujadas);
    expect(tarjeta.compartir).toHaveBeenCalledWith(await tarjeta.dibujar.mock.results[dibujadas - 1].value, expect.any(String));
  });

  it("si no se puede crear la imagen, lo dice", async () => {
    tarjeta.dibujar.mockRejectedValueOnce(new Error("Sin lienzo"));
    await jugar([/^Entraría/, /^Entraría/]);
    await userEvent.click(await compartir());
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo crear la tarjeta.");
    expect(tarjeta.compartir).not.toHaveBeenCalled();
  });

  it("sin ninguna decisión que cuente (todo «Dudo»), no hay tarjeta que compartir", async () => {
    await jugar([/^Dudo/, /^Dudo/]);
    expect(screen.queryByRole("button", { name: "Compartir tarjeta" })).not.toBeInTheDocument();
    expect(tarjeta.dibujar).not.toHaveBeenCalled();
  });
});

describe("el invitado en el resumen (prueba en el navegador del 2026-12-07, punto 11)", () => {
  const invitado = (respondidos: number) => ({ yo: async () => ({ id: "u", anonimo: true, respondidos, mayorEdad: true }) });
  // empieza con setups de prueba (si no, Entrenar ni deja empezar) y gasta los últimos al responder: el contador del
  // invitado de la cabecera lo pone al día al abrir el resumen
  const gastaLosUltimos = () => {
    let gastados = false;
    return {
      yo: async () => ({ id: "u", anonimo: true, respondidos: gastados ? 20 : 18, mayorEdad: true }),
      responder: async (_s: string, setup: string) => { gastados = true; return resultadoFalso(setup); },
    };
  };

  it("sin setups de prueba, el botón principal es «Crea tu cuenta gratis» (no «Otra sesión») y abre la hoja con el motivo del muro", async () => {
    await jugar([/^Entraría/, /^Entraría/], gastaLosUltimos());
    expect(await screen.findByRole("button", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Otra sesión" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crea tu cuenta gratis" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Crea tu cuenta gratis para seguir entrenando: lo que has jugado se conserva.");
  });

  it("con setups de prueba, «Otra sesión» y la frase del veredicto pensada para el invitado", async () => {
    await jugar([/^Entraría/, /^Entraría/], invitado(10));
    expect(screen.getByRole("button", { name: "Otra sesión" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crea tu cuenta gratis" })).not.toBeInTheDocument();
    expect(screen.getByText("El veredicto frente al azar necesita al menos 30 decisiones: regístrate gratis para hacer el examen.")).toBeInTheDocument();
    expect(screen.queryByText(/lo verás en el modo Examen/)).not.toBeInTheDocument();
  });

  it("con cuenta, «Otra sesión» y la frase de siempre", async () => {
    await jugar([/^Entraría/, /^Entraría/]);
    expect(screen.getByRole("button", { name: "Otra sesión" })).toBeInTheDocument();
    expect(screen.getByText("El veredicto frente al azar necesita al menos 30 decisiones y lo verás en el modo Examen.")).toBeInTheDocument();
  });
});

describe("«Otra sesión» en el resumen", () => {
  it("si no se puede crear, Entrenar dice por qué: el error del motor es de Entrenamiento, el modo en que abre (revisión final)", async () => {
    let creadas = 0;
    await jugar([/^Entraría/, /^Entraría/], { crearSesion: async () => {
      if (creadas++ > 0) throw new ErrorApi(422, "sin_setups", "Ningún setup cumple esos filtros");
      return { id: "s1", setups: IDS };
    } });
    await userEvent.click(screen.getByRole("button", { name: "Otra sesión" }));
    expect(await screen.findByRole("heading", { name: "Filtros muy estrechos" })).toBeInTheDocument();
  });
});
