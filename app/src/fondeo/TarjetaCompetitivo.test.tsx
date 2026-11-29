import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MiFila, TuFila } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const fila = (tu: Partial<TuFila>): MiFila => ({ tipo: "torneo", periodo: "2026-T5", cierra: "2026-11-01T00:00:00.000Z",
  tu: { puesto: null, total: 41, cifra: null, motivo: "sin_participar", ...tu } });

describe("el competitivo en Inicio (spec del hito 8, §17)", () => {
  it("inscrito: el puesto, los puntos, la rentabilidad, la caída y lo que falta para clasificar; lleva a jugar", async () => {
    renderizar("/", { cliente: { miFila: async () => fila({ puesto: 3, cifra: 3.4, motivo: null, pct: 4.2, caida: 1.6, dias: 4, setups: 12 }) } });
    const tarjeta = await screen.findByRole("link", { name: /Competitivo/ });
    expect(tarjeta).toHaveAttribute("href", "/fondeo/competitivo");
    expect(tarjeta).toHaveTextContent("3.º de 41");
    expect(tarjeta).toHaveTextContent(/\+3,40 puntos · \+4,20\s% · caída 1,60\s%/);
    expect(tarjeta).toHaveTextContent(/Para clasificar: 4\/10 días · 12\/50 setups/);
  });

  it("sin apodo, el puesto que tendría; y si ya cumple, lo dice", async () => {
    renderizar("/", { cliente: { miFila: async () => fila({ puesto: 3, cifra: 3.4, motivo: "sin_apodo", pct: 4.2, caida: 1.6, dias: 11, setups: 70 }) } });
    const tarjeta = await screen.findByRole("link", { name: /Competitivo/ });
    expect(tarjeta).toHaveTextContent("Estarías el 3.º de 41");
    expect(tarjeta).toHaveTextContent("Ya cumples para clasificar");
  });

  it("sin participar, la invitación con el competitivo ya elegido; con la cuenta perdida, cuándo empieza la siguiente", async () => {
    renderizar("/", { cliente: { miFila: async () => fila({}) } });
    expect(await screen.findByRole("link", { name: /Competitivo/ })).toHaveAttribute("href", "/fondeo?modo=competitivo");
    renderizar("/", { cliente: { miFila: async () => fila({ motivo: "perdida", cifra: -15, pct: -10, caida: 10, dias: 1, setups: 1 }) } });
    expect((await screen.findAllByText(/Perdiste tu cuenta de esta temporada. La siguiente empieza el/)).length).toBeGreaterThan(0);
  });

  it("el invitado no la ve", async () => {
    renderizar("/", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }), miFila: async () => fila({}) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) } });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("link", { name: /Competitivo/ })).toBeNull();
  });
});
