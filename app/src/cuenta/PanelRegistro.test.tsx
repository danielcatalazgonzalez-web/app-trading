import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorCancelado } from "../acceso/acceso";
import { renderizar } from "../test/renderizar";

const invitado = () => ({ yo: vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 2, mayorEdad: true })) });

async function abrirYMarcar(boton: string) {
  await userEvent.click(await screen.findByRole("button", { name: boton }));
  const panel = await screen.findByRole("dialog");
  await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
  return panel;
}

describe("panel de registro", () => {
  it("sin la casilla de edad no se puede continuar; con ella, registra con Google, avisa y sale de la bienvenida", async () => {
    const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
    const { router } = renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: invitado() });
    await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));   // el de la tarjeta abre el panel
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    expect(google).toBeDisabled();
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await userEvent.click(google);
    expect(registrarConGoogle).toHaveBeenCalled();
    expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(localStorage.getItem("bienvenida-vista")).toBe("1");
  });

  it("en un dispositivo nuevo, abrir el panel prepara la cuenta: tras marcar la edad, Google ya se puede pulsar", async () => {
    const yo = vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }));
    renderizar("/bienvenida", { bienvenida: true, cliente: { yo } });
    const abrir = await screen.findByRole("button", { name: "Continuar con Google" });
    await new Promise((r) => setTimeout(r, 50));   // solo mirando la bienvenida, nada (prueba en el navegador, punto 8)
    expect(yo).not.toHaveBeenCalled();
    await userEvent.click(abrir);
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await vi.waitFor(() => expect(within(panel).getByRole("button", { name: "Continuar con Google" })).toBeEnabled());
    expect(yo).toHaveBeenCalledTimes(1);
  });

  it("mientras la cuenta nueva se prepara, Google y email esperan (la ventana de Google tiene que salir del mismo toque)", async () => {
    renderizar("/bienvenida", { bienvenida: true, cliente: { yo: () => new Promise<never>(() => {}) } });
    await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await userEvent.type(within(panel).getByLabelText("Tu email"), "yo@prueba.local");
    expect(within(panel).getByRole("button", { name: "Continuar con Google" })).toBeDisabled();
    expect(within(panel).getByRole("button", { name: "Continuar con email" })).toBeDisabled();
  });

  it("si la cuenta ya existía: «Has entrado en tu cuenta»", async () => {
    renderizar("/perfil", { acceso: { registrarConGoogle: async () => ({ tipo: "existente", paseInvitado: "p" }) }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con Google" }));
    expect(await screen.findByText("Has entrado en tu cuenta")).toBeInTheDocument();
  });

  it("con email en producción: dice que ha enviado el enlace", async () => {
    renderizar("/perfil", { acceso: { enviarEnlaceEmail: async () => null }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    await userEvent.type(within(panel).getByLabelText("Tu email"), "yo@prueba.local");
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con email" }));
    expect(await within(panel).findByText("Te hemos enviado un enlace a yo@prueba.local")).toBeInTheDocument();
  });

  it("cancelado: sin avisos ni errores, y el panel sigue abierto", async () => {
    renderizar("/perfil", { acceso: { registrarConGoogle: async () => { throw new ErrorCancelado(); } }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con Google" }));
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("sin conexión con el servidor, lo dice (no el mensaje general)", async () => {
    renderizar("/perfil", { acceso: { registrarConGoogle: async () => { throw new TypeError("Failed to fetch"); } }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con Google" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No hay conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.");
  });

  it("un fallo lo dice sin detalles técnicos", async () => {
    renderizar("/perfil", { acceso: { registrarConGoogle: async () => { throw new Error("auth/network-request-failed"); } }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con Google" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No se pudo completar el registro. Inténtalo de nuevo.");
  });
});
