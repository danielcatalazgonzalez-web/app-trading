import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ClasificacionSemanal, EstadoSemanal } from "../api/tipos";
import { setupDeEjemplo } from "../graficos/ejemplo";
import { destinoVolver } from "../navegacion";
import { renderizar } from "../test/renderizar";

const HORA = 3_600_000;
const estado = (o: Partial<EstadoSemanal> = {}): EstadoSemanal => ({
  semana: "2026-11-02", cierra: new Date(Date.now() + 52 * HORA + 60_000).toISOString(), participantes: 37, terminados: 12,
  tuyo: { sesion: "s1", contestados: 12 }, anterior: null, bloqueo: null, ...o,
});
const SETUPS = Array.from({ length: 20 }, (_, i) => `setup${String(i).padStart(7, "0")}`);
const invitado = { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) };
const accesoInvitado = { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) };

describe("Competir", () => {
  it("la barra tiene Inicio, Entrenar, Competir, Rankings y Perfil", async () => {
    renderizar("/competir", { cliente: { semanal: async () => estado() } });
    const barra = await screen.findByRole("navigation", { name: "Principal" });
    expect(within(barra).getAllByRole("link").map((l) => l.textContent)).toEqual(["Inicio", "Entrenar", "Competir", "Rankings", "Perfil"]);
    expect(within(barra).getByRole("link", { name: "Competir" })).toHaveAttribute("href", "/competir");
  });

  it("enseña el torneo con su cierre, cuántos juegan y tu progreso, con «Seguir»; sin empezar, «Empezar»", async () => {
    renderizar("/competir", { cliente: { semanal: async () => estado() } });
    const tarjeta = (await screen.findByRole("heading", { name: "Torneo semanal" })).closest("section")!;
    expect(tarjeta).toHaveTextContent("Cierra en 2 d 4 h");
    expect(tarjeta).toHaveTextContent("37 juegan · 12 han terminado");
    expect(tarjeta).toHaveTextContent("Llevas 12 de 20");
    expect(within(tarjeta).getByRole("link", { name: "Seguir" })).toHaveAttribute("href", "/competir/semanal");
  });

  it("sin empezar dice «Empezar»; con los 20, que los resultados salen el lunes; con la semana pasada jugada, su puesto", async () => {
    const { unmount } = renderizar("/competir", { cliente: { semanal: async () => estado({ tuyo: null }) } });
    expect(await screen.findByRole("link", { name: "Empezar" })).toHaveAttribute("href", "/competir/semanal");
    unmount();
    renderizar("/competir", { cliente: { semanal: async () => estado({ tuyo: { sesion: "s1", contestados: 20 },
      anterior: { semana: "2026-10-26", puesto: 4, total: 37 } }) } });
    expect(await screen.findByText("Ya está: los resultados salen el lunes")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Seguir" })).toBeNull();
    expect(screen.getByRole("link", { name: "Semana pasada: 4.º de 37" })).toHaveAttribute("href", "/competir/semanal/2026-10-26");
  });

  it("sin apodo pide elegirlo; oculto, explica cómo jugar; el invitado ve el candado", async () => {
    const { unmount } = renderizar("/competir", { cliente: { semanal: async () => estado({ bloqueo: "sin_apodo", tuyo: null }) } });
    // un botón que abre la ventanita del apodo, ya no un enlace a Ajustes (arreglo 7)
    expect(await screen.findByRole("button", { name: "Elige un apodo para jugar el torneo" })).toBeInTheDocument();
    unmount();
    const segundo = renderizar("/competir", { cliente: { semanal: async () => estado({ bloqueo: "oculto", tuyo: null }) } });
    expect(await screen.findByText("Estás oculto en los rankings: deja de ocultarte en Ajustes para jugar el torneo.")).toBeInTheDocument();
    segundo.unmount();
    renderizar("/competir", { cliente: invitado, acceso: accesoInvitado });
    // sin repetir «Regístrate gratis» en el título y en el texto, y diciendo que un duelo sí se acepta sin cuenta
    // (auditoría del 2026-11-04, §3.4.5)
    expect(await screen.findByText(/El torneo semanal y los retos a tus amigos son para cuentas registradas/)).toHaveTextContent(/aceptar el duelo sin cuenta/);
    expect(screen.getAllByText(/Regístrate gratis/)).toHaveLength(1);
  });

  it("sin apodo, «Elige un apodo para jugar el torneo» abre la ventanita sin salir de Competir y, al guardarlo, el torneo queda listo para «Empezar» (arreglo 7)", async () => {
    let apodo: string | null = null;   // como el servidor: sin apodo, el torneo está bloqueado
    const cambiarApodo = vi.fn(async (nuevo: string) => {
      apodo = nuevo;
      return { apodo: nuevo, proximoCambio: "2099-11-24T10:00:00.000Z" };
    });
    const { router } = renderizar("/competir", { cliente: {
      semanal: async () => estado({ tuyo: null, bloqueo: apodo ? null : "sin_apodo" }),
      privacidad: async () => ({ apodo, proximoCambio: null, oculto: false, publica: false }), apodoLibre: async () => ({ libre: true }), cambiarApodo,
    } });
    const tarjeta = (await screen.findByRole("heading", { name: "Torneo semanal" })).closest("section")!;
    await userEvent.click(await within(tarjeta).findByRole("button", { name: "Elige un apodo para jugar el torneo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Elige un apodo para jugar el torneo" });
    await userEvent.type(await within(dialogo).findByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
    expect(cambiarApodo).toHaveBeenCalledWith("Lucia_FX");
    expect(await within(tarjeta).findByRole("link", { name: "Empezar" })).toHaveAttribute("href", "/competir/semanal");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/competir");
  });

  it("la ventanita pide la privacidad al abrirse, no antes, y mientras llega lo dice; al cerrarla, el foco vuelve al botón (arreglo 7)", async () => {
    const privacidad = vi.fn(() => new Promise<never>(() => {}));
    renderizar("/competir", { cliente: { semanal: async () => estado({ bloqueo: "sin_apodo", tuyo: null }), privacidad } });
    const boton = await screen.findByRole("button", { name: "Elige un apodo para jugar el torneo" });
    expect(privacidad).not.toHaveBeenCalled();
    await userEvent.click(boton);
    const dialogo = await screen.findByRole("dialog", { name: "Elige un apodo para jugar el torneo" });
    expect(within(dialogo).getByRole("status", { name: "Cargando el apodo" })).toBeInTheDocument();
    expect(privacidad).toHaveBeenCalledTimes(1);
    await userEvent.click(within(dialogo).getByRole("button", { name: "Ahora no" }));
    await waitFor(() => expect(boton).toHaveFocus());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("si la privacidad no llega, la ventanita lo dice y deja reintentar (arreglo 7)", async () => {
    const privacidad = vi.fn()
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValue({ apodo: null, proximoCambio: null, oculto: false, publica: false });
    renderizar("/competir", { cliente: { semanal: async () => estado({ bloqueo: "sin_apodo", tuyo: null }), privacidad } });
    await userEvent.click(await screen.findByRole("button", { name: "Elige un apodo para jugar el torneo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Elige un apodo para jugar el torneo" });
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("No se pudo cargar el apodo.");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Reintentar" }));
    expect(await within(dialogo).findByLabelText("Apodo")).toBeInTheDocument();
    expect(privacidad).toHaveBeenCalledTimes(2);
  });

  // Competir pide el apodo en dos tarjetas a la vez: el jugador nuevo que toca primero «Retar a alguien»
  const conDosTarjetas = async () => {
    const { ErrorApi } = await import("../api/cliente");
    let apodo: string | null = null;   // como el servidor: sin apodo, el torneo está bloqueado y no se puede retar
    const cambiarApodo = vi.fn(async (nuevo: string) => {
      apodo = nuevo;
      return { apodo: nuevo, proximoCambio: "2099-11-24T10:00:00.000Z" };
    });
    renderizar("/competir", { cliente: {
      semanal: async () => estado({ tuyo: null, bloqueo: apodo ? null : "sin_apodo" }),
      misDuelos: async () => ({ duelos: [], balance: { ganados: 0, empatados: 0, perdidos: 0 } }),
      crearDuelo: async () => { throw new ErrorApi(403, "sin_apodo", "Elige un apodo para retar a alguien"); },
      privacidad: async () => ({ apodo, proximoCambio: apodo ? "2099-11-24T10:00:00.000Z" : null, oculto: false, publica: false }),
      apodoLibre: async () => ({ libre: true }), cambiarApodo,
    } });
    const torneo = (await screen.findByRole("heading", { name: "Torneo semanal" })).closest("section")!;
    const duelos = (await screen.findByRole("heading", { name: "Duelos" })).closest("section")!;
    await userEvent.click(within(duelos).getByRole("button", { name: "Retar a alguien" }));
    expect(await within(duelos).findByRole("button", { name: "Elige un apodo para retar a alguien" })).toBeInTheDocument();
    expect(within(torneo).getByRole("button", { name: "Elige un apodo para jugar el torneo" })).toBeInTheDocument();
    return { torneo, duelos, cambiarApodo };
  };
  const guardarApodo = async (boton: HTMLElement) => {
    const titulo = boton.textContent!;   // la ventanita lleva el título del aviso que la abre
    await userEvent.click(boton);
    const dialogo = await screen.findByRole("dialog", { name: titulo });
    await userEvent.type(await within(dialogo).findByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
  };

  it("guardado el apodo desde los duelos, la tarjeta del torneo se pone al día sola: «Empezar», sin tocarla (revisión final)", async () => {
    const { torneo, duelos, cambiarApodo } = await conDosTarjetas();
    await guardarApodo(within(duelos).getByRole("button", { name: "Elige un apodo para retar a alguien" }));
    expect(await within(torneo).findByRole("link", { name: "Empezar" })).toHaveAttribute("href", "/competir/semanal");
    expect(within(torneo).queryByRole("button", { name: "Elige un apodo para jugar el torneo" })).toBeNull();
    expect(within(duelos).queryByRole("button", { name: "Elige un apodo para retar a alguien" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cambiarApodo).toHaveBeenCalledTimes(1);
  });

  it("y al revés: guardado desde el torneo, se va el aviso de los duelos y ya se puede retar (revisión final)", async () => {
    const { torneo, duelos } = await conDosTarjetas();
    await guardarApodo(within(torneo).getByRole("button", { name: "Elige un apodo para jugar el torneo" }));
    expect(await within(torneo).findByRole("link", { name: "Empezar" })).toBeInTheDocument();
    expect(within(duelos).queryByRole("button", { name: "Elige un apodo para retar a alguien" })).toBeNull();
    expect(within(duelos).getByRole("button", { name: "Retar a alguien" })).toBeEnabled();
  });

  it("si tras guardar el apodo no llega el torneo, el botón no pide otro: lo vuelve a pedir y sale «Empezar» (arreglo 7)", async () => {
    let apodo: string | null = null;
    let fallar = false;   // la red se cae justo al pedir el torneo después de guardar
    const semanal = vi.fn(async () => {
      if (fallar) {
        fallar = false;
        throw new Error("sin red");
      }
      return estado({ tuyo: null, bloqueo: apodo ? null : "sin_apodo" });
    });
    renderizar("/competir", { cliente: { semanal,
      privacidad: async () => ({ apodo, proximoCambio: apodo ? "2099-11-24T10:00:00.000Z" : null, oculto: false, publica: false }),
      apodoLibre: async () => ({ libre: true }),
      cambiarApodo: async (nuevo: string) => {
        apodo = nuevo;
        fallar = true;
        return { apodo: nuevo, proximoCambio: "2099-11-24T10:00:00.000Z" };
      },
    } });
    const torneo = (await screen.findByRole("heading", { name: "Torneo semanal" })).closest("section")!;
    await userEvent.click(await within(torneo).findByRole("button", { name: "Elige un apodo para jugar el torneo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Elige un apodo para jugar el torneo" });
    await userEvent.type(await within(dialogo).findByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
    await waitFor(() => expect(semanal).toHaveBeenCalledTimes(2));   // falló: la tarjeta sigue como estaba
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(within(torneo).getByRole("button", { name: "Elige un apodo para jugar el torneo" }));
    expect(await within(torneo).findByRole("link", { name: "Empezar" })).toHaveAttribute("href", "/competir/semanal");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Inicio enseña la tarjeta del torneo y ya no la sección «Próximamente»", async () => {
    renderizar("/", { cliente: { semanal: async () => estado() } });
    expect(await screen.findByRole("heading", { name: "Torneo semanal" })).toBeInTheDocument();
    expect(screen.queryByText("Próximamente")).toBeNull();
  });

  it("la flecha de volver: Competir es raíz; el torneo y su resultado vuelven a Competir; el repaso, al resultado", () => {
    expect(destinoVolver("/competir", false)).toBeNull();
    expect(destinoVolver("/competir/semanal", true)).toBe("/competir");
    expect(destinoVolver("/competir/semanal/2026-11-02", true)).toBe("/competir");
    expect(destinoVolver("/competir/semanal/2026-11-02/setup0000001", true)).toBe("/competir/semanal/2026-11-02");
  });
});

describe("jugar el torneo semanal", () => {
  it("antes del primero, el aviso; luego «Torneo semanal · Setup 1 de 20», sin nada del resultado", async () => {
    const responder = vi.fn(async () => ({ ok: true as const }));
    renderizar("/competir/semanal", { cliente: {
      semanal: async () => estado({ tuyo: null }), antes: async () => setupDeEjemplo(), responder,
      empezarSemanal: async () => ({ sesion: "s1", setups: SETUPS, respondidos: [] }),
    } });
    expect(await screen.findByText(/^Te comprometes a los 20: lo que no contestes antes del domingo/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Empezar el torneo" }));
    expect(await screen.findByText("Torneo semanal · Setup 1 de 20")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Comprar/ }));   // el nombre lleva también la tecla del atajo
    expect(await screen.findByText("Torneo semanal · Setup 2 de 20")).toBeInTheDocument();
    expect(responder).toHaveBeenCalledWith("s1", SETUPS[0], "compra");
    expect(screen.queryByText(/R\b.*(gana|pierde)|Resultado/)).toBeNull();
  });

  it("sigue por el primero sin contestar y, al acabar, «Ya está: los resultados salen el lunes»", async () => {
    const responder = vi.fn(async () => ({ ok: true as const }));
    renderizar("/competir/semanal", { cliente: {
      semanal: async () => estado({ tuyo: { sesion: "s1", contestados: 19 } }), antes: async () => setupDeEjemplo(), responder,
      empezarSemanal: async () => ({ sesion: "s1", setups: SETUPS, respondidos: SETUPS.slice(0, 19) }),
    } });
    expect(await screen.findByText("Torneo semanal · Setup 20 de 20")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^No operar/ }));
    expect(await screen.findByText("Ya está: los resultados salen el lunes")).toBeInTheDocument();
    expect(responder).toHaveBeenCalledWith("s1", SETUPS[19], "no_operar");
  });

  it("bloqueado sin apodo, «Elige tu apodo» abre la ventanita y, al guardarlo, sigue al aviso; oculto, «Ir a Ajustes» (arreglo 7)", async () => {
    let apodo: string | null = null;
    const { unmount } = renderizar("/competir/semanal", { cliente: {
      semanal: async () => estado({ tuyo: null, bloqueo: apodo ? null : "sin_apodo" }),
      privacidad: async () => ({ apodo, proximoCambio: null, oculto: false, publica: false }), apodoLibre: async () => ({ libre: true }),
      cambiarApodo: async (nuevo: string) => {
        apodo = nuevo;
        return { apodo: nuevo, proximoCambio: "2099-11-24T10:00:00.000Z" };
      },
    } });
    expect(await screen.findByText("Elige un apodo para jugar el torneo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ir a Ajustes" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Elige tu apodo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Elige tu apodo" });
    await userEvent.type(await within(dialogo).findByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
    expect(await screen.findByRole("heading", { name: "Antes de empezar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Empezar el torneo" })).toBeInTheDocument();
    unmount();
    renderizar("/competir/semanal", { cliente: { semanal: async () => estado({ tuyo: null, bloqueo: "oculto" }) } });
    expect(await screen.findByRole("link", { name: "Ir a Ajustes" })).toHaveAttribute("href", "/ajustes");
  });
});

describe("el resultado del torneo", () => {
  const clasificacion = (o: Partial<ClasificacionSemanal> = {}): ClasificacionSemanal => ({
    semana: "2026-11-02", azar: 0.6, total: 37,
    filas: [
      { puesto: 1, apodo: "Rey_FX", cifra: 9.8, medalla: 1 }, { puesto: 2, apodo: "Velas", cifra: 8.1, medalla: 2 },
      { puesto: 3, apodo: "Nacho", cifra: 7, medalla: 3 }, { puesto: 4, apodo: "Yo_Mismo", cifra: 6.4, medalla: null },
      { puesto: 5, apodo: null, cifra: -0.5, medalla: null },
    ],
    tu: { sesion: "s1", puesto: 4, cifra: 6.4, contestados: 20, buenas: 12, puntos: 31, medalla: null, decisiones: [
      { setup: "aaaa", decision: "compra", r: 1.2, acierto: true }, { setup: "bbbb", decision: null, r: 0, acierto: false },
      ...Array.from({ length: 18 }, (_, i) => ({ setup: `c${i}`, decision: null, r: 0, acierto: false })),
    ] },
    setups: [{ setup: "aaaa", orden: 0, compras: 2, ventas: 1, noOperar: 1 }, { setup: "bbbb", orden: 1, compras: 0, ventas: 0, noOperar: 0 }],
    anterior: "2026-10-26",
    ...o,
  });

  it("tu puesto, tus R, tus aciertos y tus puntos; la tabla con el azar sin número y las medallas", async () => {
    renderizar("/competir/semanal/2026-11-02", { cliente: { clasificacionSemanal: async () => clasificacion() } });
    expect(await screen.findByText("4.º de 37")).toBeInTheDocument();
    expect(screen.getByText(/^\+6,4\sR · 12 de 20 aciertos$/)).toBeInTheDocument();
    expect(screen.getByLabelText("+31 puntos")).toBeInTheDocument();
    expect(screen.getByText(/^Le ganaste al azar por 5,8\sR$/)).toBeInTheDocument();
    const filas = within(screen.getByRole("list", { name: "Clasificación" })).getAllByRole("listitem");
    expect(filas.map((f) => f.textContent?.replace(/\s+/g, " "))).toEqual([
      "1Rey_FX+9,8 R", "2Velas+8,1 R", "3Nacho+7,0 R", "4Yo_Mismo+6,4 R", "El azar+0,6 R", "5Cuenta borrada−0,5 R",
    ]);
    expect(within(filas[0]).getByLabelText("Oro")).toBeInTheDocument();
    expect(within(filas[2]).getByLabelText("Bronce")).toBeInTheDocument();
    expect(filas[3]).toHaveAttribute("aria-current", "true");
  });

  it("la revisión de los 20: tu decisión, tus R y lo que hizo la gente; los no contestados, sin enlace", async () => {
    renderizar("/competir/semanal/2026-11-02", { cliente: { clasificacionSemanal: async () => clasificacion() } });
    const revision = within(await screen.findByRole("list", { name: "Los 20 setups" }));
    const [primero, segundo] = revision.getAllByRole("listitem");
    expect(within(primero).getByRole("link")).toHaveAttribute("href", "/competir/semanal/2026-11-02/aaaa");
    expect(primero).toHaveTextContent(/Setup 1.*Comprar.*\+1,2\sR/);
    expect(primero).toHaveTextContent(/Compró 50\s% · vendió 25\s% · no operó 25\s%/);
    expect(within(segundo).queryByRole("link")).toBeNull();
    expect(segundo).toHaveTextContent("Sin contestar");
    expect(screen.getByRole("link", { name: "Semana anterior" })).toHaveAttribute("href", "/competir/semanal/2026-10-26");
  });

  it("un torneo que aún no ha cerrado lo dice", async () => {
    const { ErrorApi } = await import("../api/cliente");
    renderizar("/competir/semanal/2026-11-02", { cliente: { clasificacionSemanal: async () => { throw new ErrorApi(404, "no_encontrado", "No encontrado"); } } });
    expect(await screen.findByText("Este torneo aún no ha cerrado: los resultados salen el lunes.")).toBeInTheDocument();
  });

  it("«Semana anterior» lleva a la última que tuvo torneo y, si no la hay, no sale; una semana sin torneo lo dice (revisión final)", async () => {
    const { unmount } = renderizar("/competir/semanal/2026-11-02", { cliente: { clasificacionSemanal: async () => clasificacion({ anterior: "2026-10-12" }) } });
    expect(await screen.findByRole("link", { name: "Semana anterior" })).toHaveAttribute("href", "/competir/semanal/2026-10-12");
    unmount();
    const sinAnterior = renderizar("/competir/semanal/2026-11-02", { cliente: { clasificacionSemanal: async () => clasificacion({ anterior: null }) } });
    expect(await screen.findByText("4.º de 37")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Semana anterior" })).toBeNull();
    sinAnterior.unmount();
    const { ErrorApi } = await import("../api/cliente");
    renderizar("/competir/semanal/2026-10-19", { cliente: { clasificacionSemanal: async () => { throw new ErrorApi(404, "sin_semanal", "Esa semana no hubo torneo"); } } });
    expect(await screen.findByText("Esa semana no hubo torneo.")).toBeInTheDocument();
  });
});
