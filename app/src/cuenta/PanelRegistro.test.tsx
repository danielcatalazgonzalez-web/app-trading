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
  // Prueba en el navegador del 2026-12-07, punto 9: Google estaba gris sin la casilla, y quien lo tocaba no sabía por qué.
  it("sin la casilla de edad, Google dice qué falta debajo, resalta la casilla y le da el foco, sin registrar; con ella, registra, avisa y sale de la bienvenida", async () => {
    const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
    const { router } = renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: invitado() });
    await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));   // el de la tarjeta abre el panel
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    expect(google).toBeEnabled();
    await userEvent.click(google);
    const aviso = within(panel).getByRole("alert");
    expect(aviso).toHaveTextContent("Marca que tienes 18 años o más");
    expect(google.nextElementSibling).toBe(aviso);   // justo debajo del botón pulsado
    const casilla = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
    expect(casilla).toHaveAttribute("aria-invalid", "true");
    expect(casilla).toHaveAccessibleDescription("Marca que tienes 18 años o más");
    expect(casilla.closest("label")).toHaveClass("bg-aviso-suave", "text-aviso");
    expect(casilla).toHaveFocus();
    expect(registrarConGoogle).not.toHaveBeenCalled();

    await userEvent.click(casilla);
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(casilla).not.toHaveAttribute("aria-invalid");
    expect(casilla.closest("label")).not.toHaveClass("bg-aviso-suave");
    // la cuenta de un dispositivo nuevo se prepara al abrir el panel: Google, en cuanto lo está
    await vi.waitFor(() => expect(google).toBeEnabled());
    await userEvent.click(google);
    expect(registrarConGoogle).toHaveBeenCalledTimes(1);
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

  it("mientras la cuenta nueva se prepara, Google espera y lo dice («Preparando…»: su ventana tiene que salir del mismo toque); el email se pulsa y no se envía hasta que esté", async () => {
    const enviarEnlaceEmail = vi.fn(async (_email: string) => null);
    renderizar("/bienvenida", { bienvenida: true, acceso: { enviarEnlaceEmail }, cliente: { yo: () => new Promise<never>(() => {}) } });
    await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    expect(google).toBeEnabled();   // sin la casilla, aunque la cuenta aún se prepare: su toque pide la casilla
    expect(google).not.toHaveAttribute("aria-busy", "true");
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    expect(google).toHaveAccessibleName("Preparando…");
    expect(google).toBeDisabled();
    expect(google).toHaveAttribute("aria-busy", "true");

    await userEvent.type(within(panel).getByLabelText("Tu email"), "yo@prueba.local");
    const email = within(panel).getByRole("button", { name: "Continuar con email" });
    expect(email).toBeEnabled();
    await userEvent.click(email);
    expect(email).toHaveAttribute("aria-busy", "true");
    expect(email).toBeDisabled();
    await new Promise((r) => setTimeout(r, 50));
    expect(enviarEnlaceEmail).not.toHaveBeenCalled();   // registrar espera a la cuenta él solo
  });

  it("con email: sin la casilla, el aviso de la casilla (uno solo: el del último botón); con ella y sin un email, «Escribe tu email» y el foco al campo; con él, lo envía", async () => {
    const enviarEnlaceEmail = vi.fn(async (_email: string) => null);
    renderizar("/perfil", { acceso: { enviarEnlaceEmail }, cliente: invitado() });
    await userEvent.click(await screen.findByRole("button", { name: "Crea tu cuenta gratis" }));
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    const casilla = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
    const campo = within(panel).getByLabelText("Tu email");
    const email = within(panel).getByRole("button", { name: "Continuar con email" });
    expect(email).toBeEnabled();
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con Google" }));
    await userEvent.click(email);
    const avisoEdad = within(panel).getByRole("alert");   // getByRole: uno solo
    expect(avisoEdad).toHaveTextContent("Marca que tienes 18 años o más");
    expect(email.nextElementSibling).toBe(avisoEdad);
    expect(casilla).toHaveAttribute("aria-invalid", "true");
    expect(casilla).toHaveFocus();

    await userEvent.click(casilla);
    await userEvent.click(email);
    const avisoEmail = within(panel).getByRole("alert");
    expect(avisoEmail).toHaveTextContent("Escribe tu email");
    expect(email.nextElementSibling).toBe(avisoEmail);
    expect(campo).toHaveFocus();
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo).toHaveAccessibleDescription("Escribe tu email");
    expect(casilla).not.toHaveAttribute("aria-invalid");

    // con «@» pero sin dominio tampoco es un email: lo dice la app, no el globo del navegador
    await userEvent.type(campo, "yo@");
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(email);
    expect(within(panel).getByRole("alert")).toHaveTextContent("Escribe tu email");
    expect(enviarEnlaceEmail).not.toHaveBeenCalled();

    await userEvent.clear(campo);
    await userEvent.type(campo, "yo@prueba.local");
    await userEvent.click(email);
    expect(await within(panel).findByText("Te hemos enviado un enlace a yo@prueba.local")).toBeInTheDocument();
    expect(enviarEnlaceEmail).toHaveBeenCalledWith("yo@prueba.local");
  });

  it("mientras registra con Google (su ventana abierta), los dos botones esperan y el de Google lo dice", async () => {
    const registrarConGoogle = vi.fn(() => new Promise<never>(() => {}));
    renderizar("/perfil", { acceso: { registrarConGoogle }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    await userEvent.click(google);
    expect(registrarConGoogle).toHaveBeenCalledTimes(1);
    expect(google).toBeDisabled();
    expect(google).toHaveAttribute("aria-busy", "true");
    const email = within(panel).getByRole("button", { name: "Continuar con email" });
    expect(email).toBeDisabled();   // ni un segundo registro a la vez
    expect(email).not.toHaveAttribute("aria-busy", "true");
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
