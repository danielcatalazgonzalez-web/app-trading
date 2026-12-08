import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";

describe("bienvenida", () => {
  it("la primera vez, / lleva a la bienvenida; «Entrar sin cuenta» la marca y vuelve a Inicio", async () => {
    const { router } = renderizar("/", { bienvenida: true, cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
    expect(await screen.findByText("20 setups de prueba · Nivel 1 · Filtros básicos")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Crea tu cuenta gratis" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(localStorage.getItem("bienvenida-vista")).toBe("1");
  });

  it("«Entrar sin cuenta» al pasar el ratón solo ilumina el texto: sin recuadro de fondo", async () => {
    renderizar("/bienvenida", { bienvenida: true });
    const boton = await screen.findByRole("button", { name: "Entrar sin cuenta →" });
    expect(boton.className).toMatch(/hover:text-tinta/);
    expect(boton.className).not.toMatch(/hover:bg-/);
  });

  it("vista una vez, / ya no redirige", async () => {
    const { router } = renderizar("/");
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
    await screen.findByRole("heading", { level: 1, name: "¿Le ganas al azar?" });
    expect(router.state.location.pathname).toBe("/");
  });

  it("«¿Ya tienes cuenta? Entrar» abre el panel en modo entrar", async () => {
    renderizar("/bienvenida", { bienvenida: true });
    await userEvent.click(await screen.findByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("dialog", { name: "Entra en tu cuenta" })).toBeInTheDocument();
  });

  // Prueba en el navegador del 2026-12-07, punto 8: cada visita que solo miraba creaba un invitado (11 filas escritas).
  describe("el invitado nace al entrar, no al abrir la app", () => {
    const invitado = { id: "u", anonimo: true, respondidos: 0, mayorEdad: false };

    it("quien solo mira la bienvenida no crea la cuenta; «Entrar sin cuenta» la prepara, confirma la edad y va a Inicio", async () => {
      const yo = vi.fn(async () => invitado);
      const confirmarEdad = vi.fn(async () => {});
      const { router } = renderizar("/", { bienvenida: true, cliente: { yo, confirmarEdad } });
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
      const casilla = await screen.findByRole("checkbox", { name: "Tengo 18 años o más" });
      await new Promise((r) => setTimeout(r, 50));   // pasado el primer pintado, cuando antes ya la creaba
      expect(yo).not.toHaveBeenCalled();
      await userEvent.click(casilla);
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
      expect(confirmarEdad).toHaveBeenCalledTimes(1);
      expect(yo).toHaveBeenCalled();
      expect(yo.mock.invocationCallOrder[0]).toBeLessThan(confirmarEdad.mock.invocationCallOrder[0]);   // la cuenta, antes
    });

    it("mientras entra (la cuenta y la edad), el botón dice «Entrando…»", async () => {
      const confirmarEdad = vi.fn(() => new Promise<void>(() => {}));   // la API aún no contesta
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado, confirmarEdad } });
      await userEvent.click(await screen.findByRole("checkbox", { name: "Tengo 18 años o más" }));
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      const entrando = await screen.findByRole("button", { name: "Entrando…" });
      expect(entrando).toHaveAttribute("aria-busy", "true");
      expect(entrando).toBeDisabled();
    });

    it("leer la privacidad tampoco la crea: el contador del invitado no pide su «yo»", async () => {
      const yo = vi.fn(async () => invitado);
      renderizar("/legal/privacidad", { bienvenida: true, cliente: { yo } });
      await screen.findByRole("heading", { level: 1, name: "Privacidad" });
      expect(screen.getByRole("link", { name: "Te quedan 20 de 20 setups de prueba" })).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 50));
      expect(yo).not.toHaveBeenCalled();
    });
  });

  describe("la edad del invitado", () => {
    const invitado = (mayorEdad = false) => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad });

    // Prueba en el navegador del 2026-12-07, punto 9: el botón estaba gris hasta marcar la casilla, y quien lo tocaba no
    // sabía por qué no pasaba nada.
    it("sin la casilla, «Entrar sin cuenta» no está gris: dice qué falta debajo, resalta la casilla y le da el foco, sin preparar la cuenta; marcada, entra y lo confirma en la API", async () => {
      const yo = vi.fn(async () => invitado());
      const confirmarEdad = vi.fn(async () => {});
      const { router } = renderizar("/bienvenida", { bienvenida: true, cliente: { yo, confirmarEdad } });
      const entrar = await screen.findByRole("button", { name: "Entrar sin cuenta →" });
      expect(entrar).toBeEnabled();
      await userEvent.click(entrar);
      const aviso = screen.getByRole("alert");
      expect(aviso).toHaveTextContent("Marca que tienes 18 años o más");
      expect(entrar.nextElementSibling).toBe(aviso);   // justo debajo del botón
      const casilla = screen.getByRole("checkbox", { name: "Tengo 18 años o más" });
      expect(casilla).toHaveAttribute("aria-invalid", "true");
      expect(casilla).toHaveAccessibleDescription("Marca que tienes 18 años o más");
      expect(casilla.closest("label")).toHaveClass("bg-aviso-suave", "text-aviso");
      expect(casilla).toHaveFocus();
      await new Promise((r) => setTimeout(r, 50));
      expect(yo).not.toHaveBeenCalled();   // ni se prepara la cuenta (la puerta del punto 8) ni se confirma nada
      expect(confirmarEdad).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/bienvenida");

      await userEvent.click(casilla);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(casilla).not.toHaveAttribute("aria-invalid");
      expect(casilla.closest("label")).not.toHaveClass("bg-aviso-suave");
      await userEvent.click(entrar);
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
      expect(confirmarEdad).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem("edad-pendiente")).toBeNull();
    });

    it("la casilla de la bienvenida es la misma que la del registro", async () => {
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado() } });
      const casilla = await screen.findByRole("checkbox", { name: "Tengo 18 años o más" });
      await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
      const panel = await screen.findByRole("dialog", { name: "Entra en tu cuenta" });
      const delRegistro = within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" });
      expect(casilla.className).toBe(delRegistro.className);
      expect(casilla.closest("label")!.className).toBe(delRegistro.closest("label")!.className);
    });

    it("sin conexión entra igual y la confirmación queda pendiente hasta la próxima vez que abra", async () => {
      const confirmarEdad = vi.fn().mockRejectedValueOnce(new TypeError("red")).mockResolvedValue(undefined);
      const { router, unmount } = renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado(), confirmarEdad } });
      await userEvent.click(await screen.findByRole("checkbox", { name: "Tengo 18 años o más" }));
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
      expect(localStorage.getItem("edad-pendiente")).toBe("1");
      unmount();
      // al volver a abrir, la API aún no la tiene: se reintenta y, mientras tanto, no se le vuelve a pedir
      const otra = renderizar("/examenes", { cliente: { yo: async () => invitado(confirmarEdad.mock.calls.length > 1), confirmarEdad } });
      await vi.waitFor(() => expect(confirmarEdad).toHaveBeenCalledTimes(2));
      await vi.waitFor(() => expect(localStorage.getItem("edad-pendiente")).toBeNull());
      expect(otra.router.state.location.pathname).toBe("/examenes");
    });

    it("si sale de la pantalla antes de que la API conteste, la bienvenida ya cuenta como vista y la edad queda pendiente", async () => {
      const confirmarEdad = vi.fn(() => new Promise<void>(() => {}));   // la petición no acaba nunca (se cortó)
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado(), confirmarEdad } });
      await userEvent.click(await screen.findByRole("checkbox", { name: "Tengo 18 años o más" }));
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      await vi.waitFor(() => expect(confirmarEdad).toHaveBeenCalled());
      expect(localStorage.getItem("bienvenida-vista")).toBe("1");
      expect(localStorage.getItem("edad-pendiente")).toBe("1");
    });

    it("un invitado sin la edad que abre otra pantalla (un enlace de duelo, por ejemplo) pasa antes por la bienvenida y vuelve", async () => {
      const { router } = renderizar("/examenes?nivel=1", { cliente: { yo: async () => invitado() } });
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
      await userEvent.click(await screen.findByRole("checkbox", { name: "Tengo 18 años o más" }));
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes"));
      expect(router.state.location.search).toBe("?nivel=1");
    });

    it("las páginas legales se leen sin confirmar la edad", async () => {
      const { router } = renderizar("/legal/privacidad", { cliente: { yo: async () => invitado() } });
      await screen.findByRole("heading", { level: 1 });
      expect(router.state.location.pathname).toBe("/legal/privacidad");
    });

    // En un dispositivo nuevo la app se pinta antes de saber de quién es la cuenta (como invitado sin la edad, así que
    // en la bienvenida); cuando la API dice que no falta, vuelve a la pantalla a la que iba.
    it("el invitado que ya la confirmó juega sin más", async () => {
      const { router } = renderizar("/examenes", { cliente: { yo: async () => invitado(true) } });
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes"));
      expect(await screen.findByRole("heading", { level: 1, name: "Historial de exámenes" })).toBeInTheDocument();
    });

    it("una cuenta registrada (ya confirmó al crearla) no pasa por la barrera aunque la API aún no tenga la fecha", async () => {
      const { router } = renderizar("/examenes", { cliente: { yo: async () => ({ id: "u", anonimo: false, respondidos: 0, mayorEdad: false }) } });
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes"));
      expect(await screen.findByRole("heading", { level: 1, name: "Historial de exámenes" })).toBeInTheDocument();
    });

    it("con el último «yo» guardado (quien vuelve), ni se pasa por la bienvenida", async () => {
      localStorage.setItem("cuenta-preparada", "1");
      localStorage.setItem("cuenta-yo", JSON.stringify(invitado(true)));
      const { router } = renderizar("/examenes", { cliente: { yo: async () => invitado(true) } });
      expect(await screen.findByRole("heading", { level: 1, name: "Historial de exámenes" })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/examenes");
      expect(screen.queryByRole("checkbox", { name: "Tengo 18 años o más" })).not.toBeInTheDocument();
    });
  });
});
