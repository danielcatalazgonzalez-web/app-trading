import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div /> }));   // Ajustes dibuja un gráfico que jsdom no pinta

/**
 * La visita del día (medición del hito 11) sale de GET /api/yo. Quien deja la app abierta y vuelve otro día sin
 * recargar también cuenta (revisión final): al volver a primer plano con otra fecha UTC, se pide «yo» otra vez.
 */
const volverAPrimerPlano = () => document.dispatchEvent(new Event("visibilitychange"));

afterEach(() => {
  vi.useRealTimers();
});

describe("la visita del día con la app ya abierta", () => {
  it("al volver otro día (UTC) se pide yo otra vez; el mismo día, no", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-04T23:50:00Z"));
    const yo = vi.fn(async () => ({ id: "u", anonimo: false, respondidos: 0, mayorEdad: true }));
    renderizar("/ajustes", { cliente: { yo } });
    await screen.findByRole("heading", { level: 1, name: "Ajustes" });
    const antes = yo.mock.calls.length;

    vi.setSystemTime(new Date("2026-11-04T23:59:00Z"));
    volverAPrimerPlano();
    await new Promise((r) => setTimeout(r, 20));
    expect(yo.mock.calls.length).toBe(antes);

    vi.setSystemTime(new Date("2026-11-05T08:00:00Z"));
    volverAPrimerPlano();
    await vi.waitFor(() => expect(yo.mock.calls.length).toBe(antes + 1));
    volverAPrimerPlano();
    await new Promise((r) => setTimeout(r, 20));
    expect(yo.mock.calls.length).toBe(antes + 1);
  });
});
