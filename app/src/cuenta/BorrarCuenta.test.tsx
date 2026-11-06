import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

afterEach(() => vi.unstubAllGlobals());

function vigilarSalida() {
  const asignar = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign: asignar });
  return asignar;
}

describe("borrar la cuenta", () => {
  it("solo con BORRAR exacto; borra en el servidor, en el acceso y en el dispositivo", async () => {
    const asignar = vigilarSalida();
    const borrarCuenta = vi.fn(async () => {});
    const borrarAcceso = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { borrarAcceso } });
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
    const dialogo = await screen.findByRole("dialog");
    const boton = within(dialogo).getByRole("button", { name: "Borrar para siempre" });
    const campo = within(dialogo).getByLabelText("Escribe BORRAR para confirmar");
    await userEvent.type(campo, "borrar");
    expect(boton).toBeDisabled();
    await userEvent.clear(campo);
    await userEvent.type(campo, "BORRAR");
    await userEvent.click(boton);
    await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
    expect(borrarCuenta).toHaveBeenCalled();
    expect(borrarAcceso).toHaveBeenCalled();
    expect(borrarCuenta.mock.invocationCallOrder[0]).toBeLessThan(borrarAcceso.mock.invocationCallOrder[0]);
    expect(localStorage.getItem("preferencias")).toBeNull();
    expect(localStorage.getItem("bienvenida-vista")).toBeNull();
  });

  it("el invitado no puede borrar (empezaría otra cuenta con 20 setups de prueba)", async () => {
    renderizar("/perfil", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    expect(await screen.findByText("Te quedan 20 de 20 setups de prueba")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Borrar/ })).not.toBeInTheDocument();
  });

  it("si el servidor falla no se borra nada más y lo dice", async () => {
    const asignar = vigilarSalida();
    const borrarAcceso = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta: async () => { throw new Error("x"); } }, acceso: { borrarAcceso } });
    await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.type(within(dialogo).getByLabelText("Escribe BORRAR para confirmar"), "BORRAR");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Borrar para siempre" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("No se pudo borrar la cuenta");
    expect(borrarAcceso).not.toHaveBeenCalled();
    expect(asignar).not.toHaveBeenCalled();
  });

  it("con email y Firebase pidiendo volver a entrar, el dispositivo se limpia igual y lo dice (auditoría del 2026-11-04, §3.1.4)", async () => {
    const asignar = vigilarSalida();
    const { ErrorAccesoReciente } = await import("../acceso/acceso");
    const borrarCuenta = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { borrarAcceso: async () => { throw new ErrorAccesoReciente(); } } });
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.type(within(dialogo).getByLabelText("Escribe BORRAR para confirmar"), "BORRAR");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Borrar para siempre" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Tus datos ya están borrados, también los de este dispositivo");
    expect(borrarCuenta).toHaveBeenCalled();
    expect(localStorage.getItem("preferencias")).toBeNull();   // antes se quedaba la copia local
    expect(asignar).not.toHaveBeenCalled();
  });

  it("cerrar sesión también deja el dispositivo como nuevo", async () => {
    const asignar = vigilarSalida();
    renderizar("/perfil");
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
    expect(localStorage.getItem("preferencias")).toBeNull();
  });
});
