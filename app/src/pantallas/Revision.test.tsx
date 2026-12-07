import { construirResumen } from "@app/nucleo";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RevisionConPosicion } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const resumen = construirResumen([], [{ id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" }]);
beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

const revision = (o: Partial<RevisionConPosicion> = {}): RevisionConPosicion => ({
  id: "e1", nivel: 1, tamano: 30, respondidas: 30, completa: true,
  veredicto: { estado: "rojo", ventaja: -0.05, p: 0.6, n: 30, operaciones: 12 }, rMedia: 0.1,
  dudas: { total: 4, ganaron: 1, perdieron: 3 }, fuerte: null, debil: null,
  setups: [{ setup: "aaaaaaaaaaa2", decision: "entraria", r: 1.17, acierto: true }, { setup: "aaaaaaaaaaa3", decision: "dudo", r: -1, acierto: null }],
  posicion: { percentil: null, comparables: 3 }, ...o,
});

describe("al volver del repaso de un setup", () => {
  const desplazar = vi.fn();
  beforeEach(() => {
    desplazar.mockClear();
    Element.prototype.scrollIntoView = desplazar;   // jsdom no lo trae
  });

  it("la lista se abre con ese setup a la vista, no arriba del todo", async () => {
    renderizar("/examenes/e1/aaaaaaaaaaa3", { cliente: { revision: async () => revision() } });
    await userEvent.click(await screen.findByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("heading", { name: "Revisión del examen" })).toBeInTheDocument();
    await vi.waitFor(() => expect(desplazar).toHaveBeenCalledTimes(1));
    expect(desplazar.mock.contexts[0]).toHaveTextContent("Setup 2 · Dudo");
  });

  it("abierta desde el historial, empieza arriba", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision() } });
    expect(await screen.findByRole("list", { name: "Repaso" })).toBeInTheDocument();
    expect(desplazar).not.toHaveBeenCalled();
  });
});

describe("revisión del examen", () => {
  it("verde con su frase, posición, puntos fuertes con «Practicar esto» y repaso", async () => {
    const { router } = renderizar("/examenes/e1", { cliente: { revision: async () => revision({
      veredicto: { estado: "verde", ventaja: 0.21, p: 0.08, n: 30, operaciones: 14 }, posicion: { percentil: 64, comparables: 80 },
      fuerte: { dimension: "activo", valor: "xauusd", decisiones: 9, ventaja: 0.5 } }) } });
    expect(await screen.findByText("Ventaja sólida")).toBeInTheDocument();
    expect(screen.getByText("+0,21 R por operación frente al azar · si fuera azar, saldría algo así 8 de cada 100 veces")).toBeInTheDocument();
    expect(screen.getByText("Mejor que el 64 % de los exámenes de 30 setups de nivel 1")).toBeInTheDocument();
    expect(await screen.findByText("Activo: Oro")).toBeInTheDocument();
    const repaso = screen.getByRole("list", { name: "Repaso" });
    expect(within(repaso).getAllByRole("link")[0]).toHaveAttribute("href", "/examenes/e1/aaaaaaaaaaa2");
    await userEvent.click(screen.getByRole("button", { name: /Practicar esto/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/entrenar"));
    // solo cambia los filtros: Entrenar ya abre en Entrenamiento, y el modo no se guarda (arreglo 6)
    expect(JSON.parse(localStorage.getItem("preferencias")!)).toMatchObject({ filtros: { activos: ["xauusd"] } });
    expect(JSON.parse(localStorage.getItem("preferencias")!)).not.toHaveProperty("modoSesion");
    expect(await screen.findByRole("radio", { name: /^Entrenamiento/ })).toBeChecked();
  });

  it("sin 50 comparables, datos insuficientes y las dudas; nunca «eres rentable»", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({
      veredicto: { estado: "datos_insuficientes", ventaja: null, p: null, n: 5, operaciones: 1 }, completa: false, respondidas: 5 }) } });
    expect(await screen.findByText("Aún no hay datos suficientes")).toBeInTheDocument();
    expect(screen.getByText("Aparecerá cuando haya 50 exámenes comparables")).toBeInTheDocument();
    expect(screen.getByText("Dudaste en 4: 1 habría ganado y 3 habrían perdido.")).toBeInTheDocument();
    // los que faltaban cuentan como fallados en el % y la puntuación (decidido el 2026-10-31)
    expect(screen.getByText("Examen incompleto: respondiste 5 de 30; los 25 que faltaban cuentan como fallados.")).toBeInTheDocument();
    expect(screen.getByText(/No es asesoramiento financiero/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/eres rentable/i);
  });

  it("si no se puede cargar, lo dice y deja reintentar", async () => {
    const revisionFalla = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(revision());
    renderizar("/examenes/e1", { cliente: { revision: revisionFalla } });
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Aún no se distingue del azar")).toBeInTheDocument();
  });

  it("en un examen incompleto, los puntos incluyen lo restado por los que faltaban, y lo desglosa (auditoría del 2026-11-04, §6.3)", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({ completa: false, respondidas: 3,
      puntos: { aaaaaaaaaaa2: -100, aaaaaaaaaaa3: -30, aaaaaaaaaaa4: -20 }, puntosSinRespuesta: { setups: 27, puntos: -305 } }) } });
    // antes: «−150», y el cambio real era −455
    const linea = await screen.findByText(/Puntos de este examen/);
    expect(linea).toHaveTextContent("−455");
    expect(linea).toHaveTextContent("−150 por tus respuestas y −305 por las 27 que faltaban");
  });

  it("con 0 respondidas, la línea de puntos sale igual, con lo restado por todas (auditoría del 2026-11-04, §6.3)", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({ completa: false, respondidas: 0, puntos: {},
      puntosSinRespuesta: { setups: 30, puntos: -480 } }) } });
    expect(await screen.findByText(/Puntos de este examen/)).toHaveTextContent("−480");
  });

  it("con puntuación: el cambio de cada setup y el total del examen (spec del hito 8, §9)", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({ puntos: { aaaaaaaaaaa2: 12, aaaaaaaaaaa3: -3 } }) } });
    expect(await screen.findByText(/Puntos de este examen/)).toHaveTextContent("+9");
    expect(screen.getByLabelText("+12 puntos")).toBeInTheDocument();
    expect(screen.getByLabelText("−3 puntos")).toBeInTheDocument();
  });

  it("los puntos de cada setup del repaso llevan su unidad: «+12 pts», «−3 pts» (arreglo 3)", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({ puntos: { aaaaaaaaaaa2: 12, aaaaaaaaaaa3: -3 } }) } });
    const repaso = await screen.findByRole("list", { name: "Repaso" });
    expect(within(repaso).getByLabelText("+12 puntos")).toHaveTextContent("+12 pts");
    expect(within(repaso).getByLabelText("−3 puntos")).toHaveTextContent("−3 pts");
  });

  it("dice cuánto sacó el azar en los mismos setups: R media menos ventaja (arreglo 3)", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({ rMedia: -0.17,
      veredicto: { estado: "rojo", ventaja: 0.13, p: 0.3, n: 30, operaciones: 12 } }) } });
    expect(await screen.findByText("El azar, en los mismos setups: −0,30 R por operación")).toBeInTheDocument();
  });

  it("sin ventaja (datos insuficientes), no hay línea del azar", async () => {
    renderizar("/examenes/e1", { cliente: { revision: async () => revision({ rMedia: -0.17,
      veredicto: { estado: "datos_insuficientes", ventaja: null, p: null, n: 5, operaciones: 1 } }) } });
    expect(await screen.findByText("Aún no hay datos suficientes")).toBeInTheDocument();
    expect(screen.queryByText(/El azar, en los mismos setups/)).not.toBeInTheDocument();
  });
});
