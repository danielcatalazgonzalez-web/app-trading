import { type SetupAntes } from "@app/nucleo";
import { screen } from "@testing-library/react";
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
});

describe("repaso de un setup del reto de fondeo", () => {
  it("el invitado ve el candado, no un error (revisión final, 10)", async () => {
    renderizar("/fondeo/r1/aaaaaaaaaaa2", {
      cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null }) },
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
});
