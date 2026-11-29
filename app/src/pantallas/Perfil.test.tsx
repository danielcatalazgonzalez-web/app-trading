import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

const comoInvitado = (respondidos = 0) => ({
  cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos, mayorEdad: true }) },
  acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
});

describe("perfil", () => {
  it("invitado: contador, «Crea tu cuenta gratis» y candado en Progreso y en el historial; sin «Cerrar sesión» ni «Borrar mis datos»", async () => {
    renderizar("/perfil", comoInvitado(6));
    expect(await screen.findByText("Te quedan 14 de 20 setups de prueba")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Progreso/ })).toHaveAccessibleDescription(/Regístrate gratis/);
    expect(screen.getByRole("link", { name: /Historial de exámenes/ })).toHaveAccessibleDescription(/Regístrate gratis/);
    expect(screen.getByRole("link", { name: /Retos de fondeo/ })).toHaveAccessibleDescription(/Regístrate gratis/);
    expect(screen.getByRole("link", { name: /Ajustes/ })).not.toHaveAccessibleDescription(/Regístrate/);
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
    // borrar le daría otra cuenta de invitado con 20 setups de prueba nuevos: solo para quien tiene cuenta
    expect(screen.queryByRole("button", { name: /^Borrar/ })).not.toBeInTheDocument();
  });

  it("registrado: su email, enlaces sin candado y «Cerrar sesión»", async () => {
    const asignar = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: asignar });
    const cerrarSesion = vi.fn(async () => {});
    renderizar("/perfil", { acceso: { cerrarSesion } });
    expect(await screen.findByText("yo@prueba.local")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Progreso/ })).not.toHaveAccessibleDescription(/Regístrate/);
    expect(screen.getByRole("link", { name: /Retos de fondeo/ })).toHaveAttribute("href", "/fondeos");
    expect(screen.getByRole("button", { name: "Borrar mi cuenta" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(cerrarSesion).toHaveBeenCalled();
    await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
    vi.unstubAllGlobals();
  });

  it("«Retos diarios» lleva a su historial, también para el invitado (sin candado), con la racha", async () => {
    const estado = { fecha: "2026-10-17", numero: 6, setups: [], sesion: null, respondidos: 0, completado: true, racha: 4, rachaMaxima: 4 };
    const invitado = comoInvitado();
    renderizar("/perfil", { ...invitado, cliente: { ...invitado.cliente, diario: async () => estado } });
    const enlace = await screen.findByRole("link", { name: /Retos diarios/ });
    expect(enlace).toHaveAttribute("href", "/diarios");
    expect(enlace).not.toHaveAccessibleDescription(/Regístrate/);
    expect(await screen.findByText("4 días")).toBeInTheDocument();
  });

  it("un enlace con candado no navega", async () => {
    const { router } = renderizar("/perfil", comoInvitado(0));
    await userEvent.click(await screen.findByRole("link", { name: /Progreso/ }));
    expect(router.state.location.pathname).toBe("/perfil");
  });
});
