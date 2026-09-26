import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div /> }));

describe("preferencias en la cuenta", () => {
  it("al entrar aplica las de la cuenta", async () => {
    renderizar("/ajustes", { cliente: { preferencias: async () => JSON.stringify({ modo: "claro", tamano: 50 }) } });
    await vi.waitFor(() => expect(document.documentElement).toHaveClass("claro"));
    expect(JSON.parse(localStorage.getItem("preferencias")!).tamano).toBe(50);
  });

  it("si la cuenta no tiene, sube las del dispositivo", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    const guardarPreferencias = vi.fn(async (_json: string) => {});
    renderizar("/ajustes", { cliente: { preferencias: async () => null, guardarPreferencias } });
    await vi.waitFor(() => expect(guardarPreferencias).toHaveBeenCalled());
    expect(JSON.parse(guardarPreferencias.mock.calls[0][0]).modo).toBe("claro");
  });

  it("un cambio se guarda en la cuenta a los 2 s", async () => {
    const guardarPreferencias = vi.fn(async (_json: string) => {});
    renderizar("/ajustes", { cliente: { preferencias: async () => "{}", guardarPreferencias } });
    await userEvent.click(await screen.findByRole("radio", { name: "Claro" }));
    expect(guardarPreferencias).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(guardarPreferencias).toHaveBeenCalled(), { timeout: 3500 });
    expect(JSON.parse(guardarPreferencias.mock.calls.at(-1)![0]).modo).toBe("claro");
  });

  it("al recargar con la misma cuenta ya sincronizada, las del dispositivo mandan (no se pisan)", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    localStorage.setItem("preferencias-sincronizadas", "u");
    const preferencias = vi.fn(async () => JSON.stringify({ modo: "oscuro" }));
    renderizar("/ajustes", { cliente: { preferencias } });
    await screen.findByRole("heading", { name: "Ajustes", level: 1 });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.documentElement).toHaveClass("claro");
    expect(preferencias).not.toHaveBeenCalled();
  });

  it("si cambias algo mientras llegan las de la cuenta, gana tu cambio", async () => {
    let soltar!: (v: string) => void;
    const guardarPreferencias = vi.fn(async (_json: string) => {});
    renderizar("/ajustes", { cliente: { preferencias: () => new Promise<string>((r) => { soltar = r; }), guardarPreferencias } });
    await userEvent.click(await screen.findByRole("radio", { name: "Claro" }));
    soltar(JSON.stringify({ modo: "oscuro" }));
    await vi.waitFor(() => expect(guardarPreferencias).toHaveBeenCalled());
    expect(document.documentElement).toHaveClass("claro");
    expect(JSON.parse(guardarPreferencias.mock.calls[0][0]).modo).toBe("claro");
  });

  it("el invitado no sincroniza", async () => {
    const preferencias = vi.fn(async () => null);
    renderizar("/ajustes", { cliente: { preferencias, yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    await screen.findByRole("heading", { name: "Ajustes", level: 1 });
    expect(preferencias).not.toHaveBeenCalled();
  });
});
