import { type SetupAntes } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ResultadoSetup, RevisionConPosicion } from "../api/tipos";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/PanelGraficos", () => ({ PanelGraficos: (p: { resultado: unknown }) => <div data-testid="graficos">{p.resultado ? "con resultado" : "sin resultado"}</div> }));

const velas = Array.from({ length: 60 }, (_, i) => [(i - 60) * 300, i, i + 1, i - 1, i, 0]);
const antes = { v: 1, id: "aaaaaaaaaaa2", activo: "xauusd", nombre: "Oro", familia: "metales", estilo: "intradia", estrategia: "rebote_rsi",
  direccion: "compra", unidad: "$", decimales: 2, stop: 4.2, objetivo: 5.04, ratio: 1.2, dia_semana: 2, hora_utc: "14:45",
  etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "nueva_york", dificultad: "facil", puntos_dificultad: 0, indicadores: ["RSI"] },
  velas: { M5: velas } } as unknown as SetupAntes;
const resultado = { v: 1, id: "aaaaaaaaaaa2", direccion: "compra", velas: {},
  compra: { r: 1.17, toca: "objetivo", minutos: 47 }, venta: { r: -1.03, toca: "stop", minutos: 20 } } as unknown as ResultadoSetup;
const revision = { id: "e1", nivel: 1, tamano: 30, respondidas: 1, completa: false, veredicto: { estado: "datos_insuficientes", ventaja: null, p: null, n: 1, operaciones: 1 },
  rMedia: 1.17, dudas: null, fuerte: null, debil: null, setups: [{ setup: "aaaaaaaaaaa2", decision: "entraria", r: 1.17, acierto: true }],
  posicion: { percentil: null, comparables: 0 } } as unknown as RevisionConPosicion;

describe("repaso de un setup del examen", () => {
  it("muestra sus gráficos con el resultado y la tarjeta, sin barra de decisión", async () => {
    renderizar("/examenes/e1/aaaaaaaaaaa2", { cliente: { revision: async () => revision, antes: async () => antes, resultado: async () => resultado } });
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(screen.getByTestId("graficos")).toHaveTextContent("con resultado");
    expect(screen.getByText("+1,17 R")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Tu decisión" })).not.toBeInTheDocument();
  });

  it("como en el ejercicio: «Setup 1 · Entraría», la tarjeta del setup y el resultado en euros con 1 lote", async () => {
    renderizar("/examenes/e1/aaaaaaaaaaa2", { cliente: { revision: async () => revision, antes: async () => antes, resultado: async () => resultado } });
    expect(await screen.findByText("Setup 1 · Entraría")).toBeInTheDocument();
    expect(screen.getByText("COMPRA")).toBeInTheDocument();
    expect(screen.getByText("Stop")).toBeInTheDocument();
    expect(screen.getByText("1:1,2")).toBeInTheDocument();
    expect(screen.getByText("−361 €")).toBeInTheDocument();     // stop de 4,20 $ con 100 onzas
    expect(screen.getByText("+423 €")).toBeInTheDocument();     // +1,17 R
    // ya resuelto, el spread exacto y sin «≈» (1,2 R − 1,17 R de 361 €): cuadra con el que incluye el resultado
    expect(screen.getByText("Spread −11 € (0,03 R) al cerrar")).toBeInTheDocument();
    expect(screen.getByText("Incluye el spread: −11 €")).toBeInTheDocument();
  });

  it("«Anterior» y «Siguiente» llevan a los setups de al lado; el primero no tiene anterior ni el último siguiente", async () => {
    const tres = { ...revision, setups: ["aaaaaaaaaaa1", "aaaaaaaaaaa2", "aaaaaaaaaaa3"].map((setup) => ({ setup, decision: "entraria", r: 1.17, acierto: true })) };
    const cliente = { revision: async () => tres as unknown as RevisionConPosicion, antes: async () => antes, resultado: async () => resultado };
    const { unmount } = renderizar("/examenes/e1/aaaaaaaaaaa2", { cliente });
    expect(await screen.findByText("Setup 2 · Entraría")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Anterior/ })).toHaveAttribute("href", "/examenes/e1/aaaaaaaaaaa1");
    expect(screen.getByRole("link", { name: /Siguiente/ })).toHaveAttribute("href", "/examenes/e1/aaaaaaaaaaa3");
    unmount();
    const ultimo = renderizar("/examenes/e1/aaaaaaaaaaa3", { cliente });
    expect(await screen.findByText("Setup 3 · Entraría")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Siguiente/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Anterior/ })).toBeInTheDocument();
    ultimo.unmount();
    renderizar("/examenes/e1/aaaaaaaaaaa1", { cliente });
    expect(await screen.findByText("Setup 1 · Entraría")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Anterior/ })).not.toBeInTheDocument();
  });
});

describe("repaso de un setup del reto de fondeo", () => {
  it("el invitado ve el candado, no un error (revisión final, 10)", async () => {
    renderizar("/fondeo/r1/aaaaaaaaaaa2", {
      cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    expect(await screen.findByText("Regístrate gratis para desbloquear")).toBeInTheDocument();
  });

  it("carga el final, el antes y el resultado recortado", async () => {
    const final = { id: "r1", capital: 1_000_000, estilo: "intradia", activos: ["xauusd"], desde: "2023-03-14", hasta: "2023-04-12",
      motivo: "abandonado", pct: 1, saldo: 1_010_000, curva: [1_010_000],
      revision: { ...revision, setups: [{ setup: "aaaaaaaaaaa2", decision: "entraria", r: 1.17, acierto: true, riesgo: 1, cambio: 11_700 }] } };
    const resultadoReto = vi.fn(async () => ({ v: 1 as const, id: "aaaaaaaaaaa2", velas: {}, direccion: "compra" as const,
      resultado: { r: 1.17, toca: "objetivo" as const, minutos: 47 } }));
    renderizar("/fondeo/r1/aaaaaaaaaaa2", { cliente: { finalReto: async () => final as never, antes: async () => antes, resultadoReto } });
    expect(await screen.findByText("Tocó el objetivo en 47 min")).toBeInTheDocument();
    expect(screen.getByTestId("graficos")).toHaveTextContent("con resultado");
    expect(screen.getByText("+1,17 R")).toBeInTheDocument();
    expect(resultadoReto).toHaveBeenCalledWith("r1", "aaaaaaaaaaa2");
  });

  it("como en el reto: «Setup 1 · Entraría · 1 %», el setup y la tarjeta en los $ de ese riesgo, sin euros", async () => {
    const final = { id: "r1", capital: 1_000_000, estilo: "intradia", activos: ["xauusd"], desde: "2023-03-14", hasta: "2023-04-12",
      motivo: "abandonado", pct: 1, saldo: 1_010_000, curva: [1_010_000],
      revision: { ...revision, setups: [{ setup: "aaaaaaaaaaa2", decision: "entraria", r: 1.17, acierto: true, riesgo: 1, cambio: 11_700 }] } };
    const resultadoReto = async () => ({ v: 1 as const, id: "aaaaaaaaaaa2", velas: {}, direccion: "compra" as const,
      resultado: { r: 1.17, toca: "objetivo" as const, minutos: 47 } });
    renderizar("/fondeo/r1/aaaaaaaaaaa2", { cliente: { finalReto: async () => final as never, antes: async () => antes, resultadoReto } });
    expect(await screen.findByText("Setup 1 · Entraría · 1 %")).toBeInTheDocument();
    const dato = (nombre: string) => screen.getByText(nombre, { selector: "dt" }).nextElementSibling as HTMLElement;
    expect(dato("Stop")).toHaveTextContent("−100 $ (−1 R)");      // 1 R = 117 $ ÷ 1,17 R
    expect(dato("Objetivo")).toHaveTextContent("+120 $ (+1,2 R)");
    const tarjeta = screen.getByText("Tocó el objetivo en 47 min").closest("section")!;
    expect(within(tarjeta).getByText("+117 $")).toBeInTheDocument();   // el cambio del saldo en ese setup
    expect(within(tarjeta).getByText("+1,17 R")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Incluye el spread: −3,00 $")).toBeInTheDocument();   // 1,2 R − 1,17 R, a 100 $ la R
    expect(screen.getByText("Spread −3,00 $ (0,03 R) al cerrar")).toBeInTheDocument();   // el mismo en la tarjeta del setup
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Anterior|Siguiente/ })).not.toBeInTheDocument();   // es el único
  });

  it("un setup del reto sin entrar: la tarjeta en R, como al jugarlo", async () => {
    const final = { id: "r1", capital: 1_000_000, estilo: "intradia", activos: ["xauusd"], desde: "2023-03-14", hasta: "2023-04-12",
      motivo: "abandonado", pct: 0, saldo: 1_000_000, curva: [1_000_000],
      revision: { ...revision, setups: [{ setup: "aaaaaaaaaaa2", decision: "no_entraria", r: 1.17, acierto: false, riesgo: null, cambio: 0 }] } };
    const resultadoReto = async () => ({ v: 1 as const, id: "aaaaaaaaaaa2", velas: {}, direccion: "compra" as const,
      resultado: { r: 1.17, toca: "objetivo" as const, minutos: 47 } });
    renderizar("/fondeo/r1/aaaaaaaaaaa2", { cliente: { finalReto: async () => final as never, antes: async () => antes, resultadoReto } });
    const tarjeta = (await screen.findByText("Tocó el objetivo en 47 min")).closest("section")!;
    expect(screen.getByText("Stop", { selector: "dt" }).nextElementSibling).toHaveTextContent("−1 R (−4,20 $)");   // sin riesgo, en R
    expect(within(tarjeta).getByText("+1,17 R")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Te has perdido +1,17 R")).toBeInTheDocument();
    expect(within(tarjeta).queryByText(/\$/)).not.toBeInTheDocument();
  });
});

describe("repaso de un setup del reto diario", () => {
  const diario = { fecha: "2026-10-17", numero: 6, sesion: "ses", casillas: [], rTotal: 0, racha: 1, rachaMaxima: 1, texto: "",
    setups: ["aaaaaaaaaaa1", "aaaaaaaaaaa2", "aaaaaaaaaaa3"].map((setup) => ({ setup, decision: "entraria", casilla: "acierto", r: 1.17, entraron: 1, jugadores: 1 })) };
  const resultadoReto = vi.fn(async () => ({ v: 1 as const, id: "aaaaaaaaaaa2", velas: {}, direccion: "compra" as const,
    resultado: { r: 1.17, toca: "objetivo" as const, minutos: 47 } }));

  it("como al jugarlo, en euros con 1 lote: «Setup 2 · Entraría», sus gráficos y la tarjeta; el anterior y el siguiente", async () => {
    const antesDe = vi.fn(async () => antes);
    renderizar("/diario/2026-10-17/aaaaaaaaaaa2", { cliente: { resultadoDiario: async () => diario as never, antes: antesDe, resultadoReto } });
    expect(await screen.findByText("Setup 2 · Entraría")).toBeInTheDocument();
    expect(antesDe).toHaveBeenCalledWith("ses", "aaaaaaaaaaa2");
    expect(resultadoReto).toHaveBeenCalledWith("ses", "aaaaaaaaaaa2");
    expect(screen.getByTestId("graficos")).toHaveTextContent("con resultado");
    expect(screen.getByText("+423 €")).toBeInTheDocument();   // 1,17 R con 1 lote de oro, como el ejercicio
    expect(screen.getByRole("link", { name: /Anterior/ })).toHaveAttribute("href", "/diario/2026-10-17/aaaaaaaaaaa1");
    expect(screen.getByRole("link", { name: /Siguiente/ })).toHaveAttribute("href", "/diario/2026-10-17/aaaaaaaaaaa3");
  });
});
