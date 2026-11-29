import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EstadoDiario } from "../api/tipos";
import { renderizar } from "../test/renderizar";
import { hoyLocal } from "./fecha";

const estado = (o: Partial<EstadoDiario> = {}): EstadoDiario => ({
  fecha: hoyLocal(), numero: 3, setups: ["a", "b", "c", "d", "e"], sesion: null, respondidos: 0, completado: false, racha: 2, rachaMaxima: 5, ...o,
});

describe("la tarjeta del reto diario en Inicio", () => {
  it("sin empezar: «Reto #3 · 5 setups», la racha y «Jugar» lleva a /diario", async () => {
    let pedida = "";
    renderizar("/", { cliente: { diario: async (f) => { pedida = f; return estado(); } } });
    expect(await screen.findByText("Reto #3 · 5 setups")).toBeInTheDocument();
    expect(pedida).toBe(hoyLocal());   // el de la fecha del dispositivo
    expect(screen.getByText("2 días")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jugar" })).toHaveAttribute("href", "/diario");
  });

  it("a medias: «Seguir · 4 de 5»", async () => {
    renderizar("/", { cliente: { diario: async () => estado({ sesion: "s", respondidos: 3, racha: 1 }) } });
    expect(await screen.findByRole("link", { name: "Seguir · 4 de 5" })).toHaveAttribute("href", "/diario");
    expect(screen.getByText("1 día")).toBeInTheDocument();
  });

  it("completado: «Hecho · ver resultados» lleva a los resultados de esa fecha", async () => {
    renderizar("/", { cliente: { diario: async () => estado({ sesion: "s", respondidos: 5, completado: true }) } });
    expect(await screen.findByRole("link", { name: "Hecho · ver resultados" })).toHaveAttribute("href", `/diario/${hoyLocal()}`);
  });

  it("mientras carga guarda su sitio (al llegar no empuja Inicio hacia abajo), sin nada que pulsar", async () => {
    renderizar("/", { cliente: { diario: () => new Promise<never>(() => {}) } });
    const tarjeta = await screen.findByRole("region", { name: "Reto diario" });
    expect(tarjeta).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("link", { name: "Jugar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Reto #/)).not.toBeInTheDocument();
  });

  it("si no se puede cargar (sin reto, sin red), Inicio sigue y la tarjeta no sale", async () => {
    renderizar("/", { cliente: { diario: async () => { throw new Error("sin red"); } } });
    expect(await screen.findByText("Haz un examen")).toBeInTheDocument();
    expect(screen.queryByText(/Reto #/)).not.toBeInTheDocument();
  });

  it("sale arriba, antes de «Haz un examen», también para el invitado", async () => {
    renderizar("/", {
      cliente: { diario: async () => estado(), yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    const reto = await screen.findByText("Reto #3 · 5 setups");
    const examen = screen.getByText("Haz un examen");
    expect(reto.compareDocumentPosition(examen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: "Jugar" })).toBeInTheDocument();
  });
});
