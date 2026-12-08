import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorCancelado } from "../acceso/acceso";
import type { Yo } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const invitado = () => ({ yo: vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 2, mayorEdad: true })) });

/** Abre la hoja con la casilla marcada: la de un invitado que ya confirmó la edad ya viene así, y un clic la desmarcaría. */
async function abrirYMarcar(boton: string) {
  await userEvent.click(await screen.findByRole("button", { name: boton }));
  const panel = await screen.findByRole("dialog");
  const casilla = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
  if (!(casilla as HTMLInputElement).checked) await userEvent.click(casilla);
  return panel;
}

describe("panel de registro", () => {
  // Prueba en el navegador del 2026-12-07, punto 9: Google estaba gris sin la casilla, y quien lo tocaba no sabía por qué.
  // Desde el punto 10, el Google de la bienvenida ya no abre la hoja: en ella, la abre «¿Ya tienes cuenta? Entrar».
  it("sin la casilla de edad, Google dice qué falta debajo, resalta la casilla y le da el foco, sin registrar; con ella, registra en el mismo toque, avisa y sale de la bienvenida", async () => {
    const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
    const { router } = renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: invitado() });
    await userEvent.click(await screen.findByRole("button", { name: "Entrar" }));
    const panel = await screen.findByRole("dialog", { name: "Entra en tu cuenta" });
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    expect(google).toBeEnabled();
    await userEvent.click(google);
    const aviso = within(panel).getByRole("alert");
    expect(aviso).toHaveTextContent("Marca que tienes 18 años o más");
    expect(google.nextElementSibling).toBe(aviso);   // justo debajo del botón pulsado
    const casilla = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
    expect(casilla).toHaveAttribute("aria-invalid", "true");
    expect(casilla).toHaveAccessibleDescription("Marca que tienes 18 años o más");
    // resaltada sin franja de fondo (revisión final de los arreglos 9 a 15): el texto de aviso y un anillo en la casilla;
    // la fila, sin fondo, relleno ni márgenes, no sobresale de los botones ni se mueve
    expect(casilla.closest("label")).toHaveClass("flex items-center gap-3 text-sm text-aviso", { exact: true });
    expect(casilla).toHaveClass("ring-2", "ring-aviso");
    expect(casilla).toHaveFocus();
    expect(registrarConGoogle).not.toHaveBeenCalled();

    await userEvent.click(casilla);
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(casilla).not.toHaveAttribute("aria-invalid");
    expect(casilla.closest("label")).toHaveClass("flex items-center gap-3 text-sm", { exact: true });
    expect(casilla).not.toHaveClass("ring-aviso");
    // la cuenta de un dispositivo nuevo se prepara al abrir el panel: Google, en cuanto lo está
    await vi.waitFor(() => expect(google).toBeEnabled());
    fireEvent.click(google);
    expect(registrarConGoogle).toHaveBeenCalledTimes(1);   // sin esperar nada tras el toque: el navegador no bloquea la ventana
    expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(localStorage.getItem("bienvenida-vista")).toBe("1");
  });

  it("en un dispositivo nuevo, abrir el panel prepara la cuenta: tras marcar la edad, Google ya se puede pulsar", async () => {
    const yo = vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }));
    renderizar("/bienvenida", { bienvenida: true, cliente: { yo } });
    const abrir = await screen.findByRole("button", { name: "Entrar" });
    await new Promise((r) => setTimeout(r, 50));   // solo mirando la bienvenida, nada (prueba en el navegador, punto 8)
    expect(yo).not.toHaveBeenCalled();
    await userEvent.click(abrir);
    const panel = await screen.findByRole("dialog", { name: "Entra en tu cuenta" });
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await vi.waitFor(() => expect(within(panel).getByRole("button", { name: "Continuar con Google" })).toBeEnabled());
    expect(yo).toHaveBeenCalledTimes(1);
  });

  it("mientras la cuenta nueva se prepara, Google espera y lo dice («Preparando…»: su ventana tiene que salir del mismo toque); el email se pulsa una vez y sale en cuanto la cuenta está, sin alertas", async () => {
    const enviarEnlaceEmail = vi.fn(async (_email: string) => null);
    let soltarYo: ((yo: Yo) => void) | null = null;
    renderizar("/bienvenida", { bienvenida: true, acceso: { enviarEnlaceEmail }, cliente: { yo: () => new Promise<Yo>((r) => { soltarYo = r; }) } });
    await userEvent.click(await screen.findByRole("button", { name: "Entrar" }));
    const panel = await screen.findByRole("dialog", { name: "Entra en tu cuenta" });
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
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // la cuenta llega: el email sale solo, sin otro toque
    await vi.waitFor(() => expect(soltarYo).not.toBeNull());
    act(() => soltarYo!({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }));
    await vi.waitFor(() => expect(enviarEnlaceEmail).toHaveBeenCalledTimes(1));
    expect(enviarEnlaceEmail).toHaveBeenCalledWith("yo@prueba.local");
    expect(await within(panel).findByText("Te hemos enviado un enlace a yo@prueba.local")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(enviarEnlaceEmail).toHaveBeenCalledTimes(1);
  });

  it("con email: sin la casilla, el aviso de la casilla (uno solo: el del último botón); con ella y sin un email, «Escribe un email válido» y el foco al campo; con él, lo envía", async () => {
    const enviarEnlaceEmail = vi.fn(async (_email: string) => null);
    renderizar("/perfil", { acceso: { enviarEnlaceEmail }, cliente: invitado() });
    await userEvent.click(await screen.findByRole("button", { name: "Crea tu cuenta gratis" }));
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    const casilla = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
    const campo = within(panel).getByLabelText("Tu email");
    const email = within(panel).getByRole("button", { name: "Continuar con email" });
    expect(email).toBeEnabled();
    expect(casilla).toBeChecked();   // un invitado que ya confirmó la edad: viene marcada, y se puede desmarcar
    await userEvent.click(casilla);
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
    expect(avisoEmail).toHaveTextContent("Escribe un email válido");
    expect(email.nextElementSibling).toBe(avisoEmail);
    expect(campo).toHaveFocus();
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo).toHaveAccessibleDescription("Escribe un email válido");
    expect(casilla).not.toHaveAttribute("aria-invalid");

    // con «@» pero sin dominio tampoco es un email: lo dice la app, no el globo del navegador
    await userEvent.type(campo, "yo@");
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(email);
    expect(within(panel).getByRole("alert")).toHaveTextContent("Escribe un email válido");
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

  it("un fallo lo dice sin detalles técnicos; un aviso nuevo no lo deja al lado", async () => {
    renderizar("/perfil", { acceso: { registrarConGoogle: async () => { throw new Error("auth/network-request-failed"); } }, cliente: invitado() });
    const panel = await abrirYMarcar("Crea tu cuenta gratis");
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    await userEvent.click(google);
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No se pudo completar el registro. Inténtalo de nuevo.");
    // desmarcada, Google pide la casilla: su aviso sustituye al error, que ya no vale
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await userEvent.click(google);
    expect(within(panel).getByRole("alert")).toHaveTextContent("Marca que tienes 18 años o más");   // getByRole: uno solo
  });

  // Prueba en el navegador del 2026-12-07, punto 10: quien ya había marcado «Tengo 18 años o más» la volvía a encontrar sin
  // marcar al registrarse.
  it("un invitado que ya confirmó la edad abre la hoja (desde Perfil) con la casilla marcada, y puede desmarcarla", async () => {
    renderizar("/perfil", { cliente: invitado() });
    await userEvent.click(await screen.findByRole("button", { name: "Crea tu cuenta gratis" }));
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    const casilla = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
    expect(casilla).toBeChecked();
    await userEvent.click(casilla);
    expect(casilla).not.toBeChecked();
  });

  it("un invitado sin la edad en la API (la confirmó sin conexión: pendiente) abre la hoja sin marcar", async () => {
    localStorage.setItem("edad-pendiente", "1");   // lo pendiente cuenta como hecho: la barrera del Marco no lo para
    renderizar("/perfil", { cliente: {
      yo: vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 2, mayorEdad: false })),
      confirmarEdad: async () => { throw new TypeError("Failed to fetch"); },   // sigue sin conexión: sigue pendiente
    } });
    await userEvent.click(await screen.findByRole("button", { name: "Crea tu cuenta gratis" }));
    const panel = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
    expect(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" })).not.toBeChecked();
  });

  it("en la bienvenida a la que llegó por la barrera del Marco (un enlace a otra pantalla), registrarse en la hoja vuelve directamente a donde iba", async () => {
    const yo = vi.fn().mockResolvedValueOnce({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false })
      .mockResolvedValue({ id: "u", anonimo: false, respondidos: 0, mayorEdad: true });   // ya registrado
    const { router } = renderizar("/examenes?nivel=1", { bienvenida: true, cliente: { yo } });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
    const visitadas: string[] = [];
    router.subscribe(({ location }) => visitadas.push(location.pathname + location.search));
    const panel = await abrirYMarcar("Entrar");
    const google = within(panel).getByRole("button", { name: "Continuar con Google" });
    await vi.waitFor(() => expect(google).toBeEnabled());
    await userEvent.click(google);
    expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes"));
    expect(router.state.location.search).toBe("?nivel=1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // sin pasar por Inicio: antes, la hoja iba a «/» y solo la barrera de la bienvenida, si llegaba a tiempo, lo arreglaba
    expect(visitadas).not.toContain("/");
  });
});
