import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { leerPreferencias } from "../preferencias";
import { renderizar } from "../test/renderizar";
import { ESPERA_GUARDAR } from "./SincronizarPreferencias";

vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div /> }));

const EN_LA_CUENTA = "preferencias-en-la-cuenta";
const pasaElPlazo = () => new Promise((r) => setTimeout(r, ESPERA_GUARDAR + 300));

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

  // cada guardado es una escritura en la base de datos, y el plan gratis da 100.000 al día (simulación de carga del
  // 2026-12-07): abrir la app sin cambiar nada no escribe
  it("abrir la app con la cuenta ya sincronizada no vuelve a subir lo que la cuenta ya tiene", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    localStorage.setItem("preferencias-sincronizadas", "u");
    localStorage.setItem(EN_LA_CUENTA, JSON.stringify({ cuenta: "u", json: JSON.stringify(leerPreferencias()) }));
    const guardarPreferencias = vi.fn(async (_json: string) => {});
    renderizar("/ajustes", { cliente: { guardarPreferencias } });
    await screen.findByRole("heading", { name: "Ajustes", level: 1 });
    await pasaElPlazo();
    expect(guardarPreferencias).not.toHaveBeenCalled();
  });

  it("al aplicar las de la cuenta no las vuelve a subir", async () => {
    const guardarPreferencias = vi.fn(async (_json: string) => {});
    renderizar("/ajustes", { cliente: { preferencias: async () => JSON.stringify({ modo: "claro", tamano: 50 }), guardarPreferencias } });
    await vi.waitFor(() => expect(document.documentElement).toHaveClass("claro"));
    await pasaElPlazo();
    expect(guardarPreferencias).not.toHaveBeenCalled();
  });

  it("si no sabe qué tiene esta cuenta (lo apuntado es de otra), las sube una vez y lo apunta", async () => {
    localStorage.setItem("preferencias-sincronizadas", "u");
    localStorage.setItem(EN_LA_CUENTA, JSON.stringify({ cuenta: "otra", json: JSON.stringify(leerPreferencias()) }));
    const guardarPreferencias = vi.fn(async (_json: string) => {});
    renderizar("/ajustes", { cliente: { guardarPreferencias } });
    await vi.waitFor(() => expect(guardarPreferencias).toHaveBeenCalledTimes(1), { timeout: ESPERA_GUARDAR + 1500 });
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem(EN_LA_CUENTA)!)).toEqual({ cuenta: "u", json: guardarPreferencias.mock.calls[0][0] }));
  });

  it("si no se pudo guardar, no lo apunta: se reintenta al volver a abrir la app", async () => {
    localStorage.setItem("preferencias-sincronizadas", "u");
    const guardarPreferencias = vi.fn(async (_json: string) => { throw new Error("sin conexión"); });
    renderizar("/ajustes", { cliente: { guardarPreferencias } });
    await vi.waitFor(() => expect(guardarPreferencias).toHaveBeenCalled(), { timeout: ESPERA_GUARDAR + 1500 });
    await new Promise((r) => setTimeout(r, 50));
    expect(localStorage.getItem(EN_LA_CUENTA)).toBeNull();
  });

  it("el invitado no sincroniza", async () => {
    const preferencias = vi.fn(async () => null);
    renderizar("/ajustes", { cliente: { preferencias, yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) } });
    await screen.findByRole("heading", { name: "Ajustes", level: 1 });
    expect(preferencias).not.toHaveBeenCalled();
  });
});
