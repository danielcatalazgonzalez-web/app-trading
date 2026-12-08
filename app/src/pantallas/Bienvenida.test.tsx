import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorCancelado } from "../acceso/acceso";
import { renderizar } from "../test/renderizar";

/**
 * La casilla de edad, en reposo o resaltada (punto 9). Sin franja de fondo (revisión final de los arreglos 9 a 15): la fila
 * es la de antes del punto 9 y, resaltada, solo cambia el color del texto y sale un anillo en la casilla, sin fondo,
 * relleno ni márgenes que la muevan o la saquen de la columna.
 */
function esperarCasilla(casilla: HTMLElement, resaltada: boolean) {
  expect(casilla.closest("label")).toHaveClass(`flex items-center gap-3 text-sm${resaltada ? " text-aviso" : ""}`, { exact: true });
  if (resaltada) expect(casilla).toHaveClass("ring-2", "ring-aviso");
  else expect(casilla).not.toHaveClass("ring-aviso");
}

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

  it("«¿Ya tienes cuenta? Entrar» abre el panel en modo entrar, con la casilla marcada si estaba marcada en la bienvenida", async () => {
    renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } });
    await userEvent.click(await screen.findByRole("button", { name: "Entrar" }));
    let hoja = await screen.findByRole("dialog", { name: "Entra en tu cuenta" });
    expect(within(hoja).getByRole("checkbox", { name: "Tengo 18 años o más" })).not.toBeChecked();
    await userEvent.click(within(hoja).getByRole("button", { name: "Cerrar" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    hoja = await screen.findByRole("dialog", { name: "Entra en tu cuenta" });
    expect(within(hoja).getByRole("checkbox", { name: "Tengo 18 años o más" })).toBeChecked();
  });

  // Prueba en el navegador del 2026-12-07, punto 8: cada visita que solo miraba creaba un invitado (11 filas escritas).
  describe("el invitado nace al entrar, no al abrir la app", () => {
    const invitado = { id: "u", anonimo: true, respondidos: 0, mayorEdad: false };

    it("quien solo mira la bienvenida no crea la cuenta; marcar la casilla la prepara (una vez: desmarcarla no deshace nada) y «Entrar sin cuenta» confirma la edad y va a Inicio", async () => {
      const yo = vi.fn(async () => invitado);
      const confirmarEdad = vi.fn(async () => {});
      const { router } = renderizar("/", { bienvenida: true, cliente: { yo, confirmarEdad } });
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
      const casilla = await screen.findByRole("checkbox", { name: "Tengo 18 años o más" });
      await new Promise((r) => setTimeout(r, 50));   // pasado el primer pintado, cuando antes ya la creaba
      expect(yo).not.toHaveBeenCalled();
      // marcarla es un toque: prepara la cuenta, para que Google pueda abrir su ventana en el toque siguiente (punto 10)
      await userEvent.click(casilla);
      await vi.waitFor(() => expect(yo).toHaveBeenCalledTimes(1));
      expect(confirmarEdad).not.toHaveBeenCalled();
      await userEvent.click(casilla);
      await userEvent.click(casilla);
      await new Promise((r) => setTimeout(r, 50));
      expect(yo).toHaveBeenCalledTimes(1);
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
      expect(confirmarEdad).toHaveBeenCalledTimes(1);
      expect(yo).toHaveBeenCalled();
      expect(yo.mock.invocationCallOrder[0]).toBeLessThan(confirmarEdad.mock.invocationCallOrder[0]);   // la cuenta, antes
    });

    it("mientras entra (la cuenta y la edad), el botón dice «Entrando…» y «¿Ya tienes cuenta? Entrar» también espera", async () => {
      const confirmarEdad = vi.fn(() => new Promise<void>(() => {}));   // la API aún no contesta
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado, confirmarEdad } });
      await userEvent.click(await screen.findByRole("checkbox", { name: "Tengo 18 años o más" }));
      await userEvent.click(screen.getByRole("button", { name: "Entrar sin cuenta →" }));
      const entrando = await screen.findByRole("button", { name: "Entrando…" });
      expect(entrando).toHaveAttribute("aria-busy", "true");
      expect(entrando).toBeDisabled();
      // como los demás botones (revisión final de los arreglos 9 a 15): ni abre la hoja a la vez
      const entrar = screen.getByRole("button", { name: "Entrar" });
      expect(entrar).toBeDisabled();
      expect(entrar).toHaveClass("disabled:opacity-50");   // con el mismo aspecto de espera que los demás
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
      esperarCasilla(casilla, true);
      expect(casilla).toHaveFocus();
      await new Promise((r) => setTimeout(r, 50));
      expect(yo).not.toHaveBeenCalled();   // ni se prepara la cuenta (la puerta del punto 8) ni se confirma nada
      expect(confirmarEdad).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/bienvenida");

      await userEvent.click(casilla);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(casilla).not.toHaveAttribute("aria-invalid");
      esperarCasilla(casilla, false);
      await userEvent.click(entrar);
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
      expect(confirmarEdad).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem("edad-pendiente")).toBeNull();
    });

    it("la casilla de la bienvenida es la misma que la del registro", async () => {
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado() } });
      const casilla = await screen.findByRole("checkbox", { name: "Tengo 18 años o más" });
      esperarCasilla(casilla, false);   // en reposo, alineada con el texto y las tarjetas, como antes del punto 9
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

  // Prueba en el navegador del 2026-12-07, punto 10: «Continuar con Google» abría una hoja con otra casilla y otro
  // «Continuar con Google» (tres toques), y quien ya había marcado la casilla la volvía a encontrar sin marcar.
  describe("registrarse desde la bienvenida", () => {
    const invitado = { id: "u", anonimo: true, respondidos: 0, mayorEdad: false };
    const registrado = { id: "u", anonimo: false, respondidos: 0, mayorEdad: true };
    /** La API: el invitado nuevo al preparar la cuenta y, una vez registrado, la cuenta con Google. */
    const yoQueSeRegistra = () => vi.fn().mockResolvedValueOnce(invitado).mockResolvedValue(registrado);
    const casilla = () => screen.findByRole("checkbox", { name: "Tengo 18 años o más" });

    it("una sola casilla «Tengo 18 años o más», arriba de los dos caminos: antes de «Crea tu cuenta gratis», y la tarjeta del invitado ya no la lleva", async () => {
      renderizar("/bienvenida", { bienvenida: true });
      const titulo = await screen.findByRole("heading", { name: "Crea tu cuenta gratis" });
      const casillas = screen.getAllByRole("checkbox", { name: "Tengo 18 años o más" });
      expect(casillas).toHaveLength(1);
      expect(casillas[0].compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(screen.getByRole("region", { name: "Probar como invitado" })).queryByRole("checkbox")).not.toBeInTheDocument();
    });

    it("con la casilla, «Continuar con Google» registra en el mismo toque y sin hoja: «Cuenta creada», a Inicio y la bienvenida vista", async () => {
      const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
      const { router } = renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: { yo: yoQueSeRegistra() } });
      await userEvent.click(await casilla());
      const google = await screen.findByRole("button", { name: "Continuar con Google" });   // con la cuenta ya preparada
      expect(google).toBeEnabled();
      fireEvent.click(google);
      expect(registrarConGoogle).toHaveBeenCalledTimes(1);   // sin esperar nada tras el toque: el navegador no bloquea la ventana
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
      expect(localStorage.getItem("bienvenida-vista")).toBe("1");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("llegando por la barrera del Marco (un enlace a otra pantalla), al registrarse con Google vuelve directamente a donde iba", async () => {
      const { router } = renderizar("/examenes?nivel=1", { bienvenida: true, cliente: { yo: yoQueSeRegistra() } });
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bienvenida"));
      const visitadas: string[] = [];
      router.subscribe(({ location }) => visitadas.push(location.pathname + location.search));
      await userEvent.click(await casilla());
      await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));
      expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/examenes"));
      expect(router.state.location.search).toBe("?nivel=1");
      expect(visitadas).not.toContain("/");   // sin pasar por Inicio
    });

    it("sin la casilla, «Continuar con Google» y «Continuar con email» dicen qué falta debajo (un aviso: el del último), resaltan la casilla y le dan el foco, sin llamar a nada", async () => {
      const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
      const yo = vi.fn(async () => invitado);
      renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: { yo } });
      const google = await screen.findByRole("button", { name: "Continuar con Google" });
      expect(google).toBeEnabled();
      await userEvent.click(google);
      const aviso = screen.getByRole("alert");
      expect(aviso).toHaveTextContent("Marca que tienes 18 años o más");
      expect(google.nextElementSibling).toBe(aviso);   // justo debajo del botón pulsado
      const marca = screen.getByRole("checkbox", { name: "Tengo 18 años o más" });
      expect(marca).toHaveAttribute("aria-invalid", "true");
      expect(marca).toHaveAccessibleDescription("Marca que tienes 18 años o más");
      esperarCasilla(marca, true);
      expect(marca).toHaveFocus();

      const email = screen.getByRole("button", { name: "Continuar con email" });
      expect(email).toBeEnabled();
      await userEvent.click(email);
      expect(email.nextElementSibling).toBe(screen.getByRole("alert"));   // getByRole: uno solo, ahora debajo del email
      expect(marca).toHaveFocus();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 50));
      expect(registrarConGoogle).not.toHaveBeenCalled();
      expect(yo).not.toHaveBeenCalled();   // ni prepara la cuenta: eso lo hace marcar la casilla (la puerta del punto 8)
    });

    it("con la casilla y la cuenta aún preparándose, Google espera y lo dice («Preparando…»: su ventana tiene que salir del mismo toque)", async () => {
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: () => new Promise<never>(() => {}) } });
      const google = await screen.findByRole("button", { name: "Continuar con Google" });
      await userEvent.click(await casilla());
      expect(google).toHaveAccessibleName("Preparando…");
      expect(google).toBeDisabled();
      expect(google).toHaveAttribute("aria-busy", "true");
    });

    it("mientras registra con Google (su ventana abierta), Google espera y lo dice, y el email y «¿Ya tienes cuenta? Entrar» también esperan", async () => {
      const registrarConGoogle = vi.fn(() => new Promise<never>(() => {}));
      renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: { yo: async () => invitado } });
      await userEvent.click(await casilla());
      const google = await screen.findByRole("button", { name: "Continuar con Google" });
      await userEvent.click(google);
      expect(registrarConGoogle).toHaveBeenCalledTimes(1);
      expect(google).toBeDisabled();
      expect(google).toHaveAttribute("aria-busy", "true");
      const email = screen.getByRole("button", { name: "Continuar con email" });
      expect(email).toBeDisabled();   // ni otro registro a la vez
      expect(email).not.toHaveAttribute("aria-busy", "true");
      expect(screen.getByRole("button", { name: "Entrar" })).toBeDisabled();   // ni la hoja encima de la ventana de Google
    });

    it("cancelado (cerró la ventana de Google): ni aviso ni alerta, y sigue en la bienvenida", async () => {
      const registrarConGoogle = vi.fn(async () => { throw new ErrorCancelado(); });
      const { router } = renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: { yo: async () => invitado } });
      await userEvent.click(await casilla());
      const google = await screen.findByRole("button", { name: "Continuar con Google" });
      await userEvent.click(google);
      await vi.waitFor(() => expect(google).toBeEnabled());   // acabó
      expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();   // ya no espera nada
      expect(registrarConGoogle).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText("Cuenta creada")).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/bienvenida");
      expect(localStorage.getItem("bienvenida-vista")).toBeNull();
    });

    it("un fallo lo dice debajo de los botones de la cuenta, sin detalles técnicos; un aviso nuevo no lo deja al lado", async () => {
      renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle: async () => { throw new Error("auth/internal-error"); } }, cliente: { yo: async () => invitado } });
      const marca = await casilla();
      await userEvent.click(marca);
      await userEvent.click(await screen.findByRole("button", { name: "Continuar con Google" }));
      const alerta = await screen.findByRole("alert");
      expect(alerta).toHaveTextContent("No se pudo completar el registro. Inténtalo de nuevo.");
      expect(within(screen.getByRole("region", { name: "Crea tu cuenta gratis" })).getByRole("alert")).toBe(alerta);
      const email = screen.getByRole("button", { name: "Continuar con email" });
      expect(email.compareDocumentPosition(alerta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();   // debajo de los dos

      await userEvent.click(marca);   // desmarcada, Google pide la casilla: su aviso sustituye al error
      await userEvent.click(screen.getByRole("button", { name: "Continuar con Google" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Marca que tienes 18 años o más");
    });

    it("sin conexión con el servidor, lo dice (no el mensaje general); otro intento lo quita", async () => {
      const registrarConGoogle = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockImplementation(() => new Promise<never>(() => {}));
      renderizar("/bienvenida", { bienvenida: true, acceso: { registrarConGoogle }, cliente: { yo: async () => invitado } });
      await userEvent.click(await casilla());
      const google = await screen.findByRole("button", { name: "Continuar con Google" });
      await userEvent.click(google);
      expect(await screen.findByRole("alert")).toHaveTextContent("No hay conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.");
      await userEvent.click(google);   // otra vez (con su ventana abierta): el error de antes ya no vale
      expect(registrarConGoogle).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("«Continuar con email» con la casilla abre la hoja para crear la cuenta, ya marcada: el email se escribe allí", async () => {
      renderizar("/bienvenida", { bienvenida: true, cliente: { yo: async () => invitado } });
      await userEvent.click(await casilla());
      await userEvent.click(screen.getByRole("button", { name: "Continuar con email" }));
      const hoja = await screen.findByRole("dialog", { name: "Crea tu cuenta gratis" });
      expect(within(hoja).getByRole("checkbox", { name: "Tengo 18 años o más" })).toBeChecked();
      expect(within(hoja).getByLabelText("Tu email")).toBeInTheDocument();
    });

    it("las condiciones que se aceptan al crear la cuenta se ven en su tarjeta, debajo de los dos botones (Google entra desde aquí)", async () => {
      renderizar("/bienvenida", { bienvenida: true });
      const tarjeta = await screen.findByRole("region", { name: "Crea tu cuenta gratis" });
      const condiciones = within(tarjeta).getByRole("link", { name: "condiciones de uso" });
      expect(condiciones).toHaveAttribute("href", "/legal/condiciones");
      expect(within(tarjeta).getByRole("link", { name: "privacidad" })).toHaveAttribute("href", "/legal/privacidad");
      const email = within(tarjeta).getByRole("button", { name: "Continuar con email" });
      expect(email.compareDocumentPosition(condiciones) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });
});
