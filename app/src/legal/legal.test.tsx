import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";
import { PAGINAS_LEGALES } from "./contenido";
import { HUECOS, huecosPendientes } from "./huecos";

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Todas las cadenas de una página: título, resumen, títulos de sección, párrafos y listas. */
const cadenas = () => PAGINAS_LEGALES.flatMap((p) => [p.titulo, p.resumen, ...p.secciones.flatMap((s) => [s.titulo, ...s.parrafos, ...(s.lista ?? [])])]);

describe("huecos", () => {
  it("todo {clave} del contenido existe en HUECOS", () => {
    const claves = cadenas().flatMap((c) => [...c.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
    expect(claves.length).toBeGreaterThan(0);
    for (const clave of claves) expect(Object.keys(HUECOS), clave).toContain(clave);
  });

  it("no quedan llaves sueltas ni huecos sin usar", () => {
    const texto = cadenas().join("\n");
    expect(texto.replace(/\{\w+\}/g, "")).not.toMatch(/[{}]/);
    // la fecha va en la cabecera de cada página (PaginaLegal), no en el contenido
    for (const clave of Object.keys(HUECOS).filter((k) => k !== "actualizada")) expect(texto, clave).toContain(`{${clave}}`);
  });

  it("huecosPendientes lista los que siguen entre corchetes", () => {
    // dominio, fecha, ubicación y transferencias se rellenaron el 2026-12-07; quedan los datos del titular
    expect(huecosPendientes()).toEqual(["titular", "nif", "domicilio", "email", "nombreApp", "tribunal"]);
    expect(HUECOS.nif).toBe("[NIF]");
  });
});

describe("la privacidad dice lo que hace el código (revisión final)", () => {
  const privacidad = PAGINAS_LEGALES.find((p) => p.id === "privacidad")!;
  const texto = (id: string) => {
    const s = privacidad.secciones.find((x) => x.id === id)!;
    return [...s.parrafos, ...(s.lista ?? [])].join(" ");
  };

  it("los avisos del móvil los manda el servicio de avisos de cada navegador, no Firebase", () => {
    const firebase = privacidad.secciones.find((x) => x.id === "terceros")!.lista!.find((l) => l.startsWith("Google Firebase"))!;
    expect(firebase).not.toMatch(/avisos/);
    expect(texto("terceros")).toMatch(/Google, Apple, Mozilla y Microsoft/);
  });

  it("«Ocultarme» también te saca de las clasificaciones ya cerradas; las medallas se quedan", () => {
    expect(texto("apodos")).toMatch(/también de las ya cerradas/);
    expect(texto("apodos")).not.toMatch(/se quedan como estaban/);
  });

  it("la IP no está en la base de datos, pero sí unos días en el registro de peticiones rechazadas", () => {
    expect(texto("ip")).toMatch(/peticiones rechazadas/);
  });

  // auditoría del 2026-11-04, §3.5 (decisión del autor: código y texto)
  it("la IP solo se apunta en lo que puede ser un abuso: no en la primera visita, las reglas del juego ni un pase caducado (§3.1.2)", () => {
    expect(texto("ip")).toMatch(/primera visita, una regla del juego o un pase caducado, no la apuntan/);
    expect(texto("ip")).not.toMatch(/por ejemplo, porque pasa del límite\)/);
  });

  it("los días de las copias de seguridad son los del plan gratuito (7), el que se publica", () => {
    expect(texto("plazos")).toContain("Las copias de seguridad, {diasCopias} días.");
    expect(HUECOS.diasCopias).toBe("7");
    expect(huecosPendientes()).not.toContain("diasCopias");
  });

  it("«Borrar mi cuenta» limpia el dispositivo y antes pide confirmar que eres tú, con Google o con un enlace (§3.1.4; 3b)", () => {
    const condiciones = PAGINAS_LEGALES.find((p) => p.id === "condiciones")!.secciones.find((x) => x.id === "baja")!.parrafos.join(" ");
    for (const t of [texto("derechos"), condiciones]) expect(t).toMatch(/confirmar que eres tú.*con Google o con un enlace/);
    expect(texto("derechos")).toMatch(/en el dispositivo desde el que lo haces/);
  });

  it("con Google, Firebase guarda también tu nombre y tu foto", () => {
    expect(texto("datos")).toMatch(/también tu nombre y tu foto de Google/);
  });
});

describe("páginas legales", () => {
  it("/legal enseña las cinco páginas", async () => {
    renderizar("/legal");
    const indice = await screen.findByRole("navigation", { name: "Textos legales" });
    const enlaces = within(indice).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(enlaces).toEqual(["/legal/aviso-legal", "/legal/privacidad", "/legal/cookies", "/legal/condiciones", "/legal/competiciones"]);
    expect(screen.getByText(/TradingView Lightweight Charts/)).toBeInTheDocument();
  });

  it("/legal/privacidad enseña el hueco [EMAIL] resaltado y la fecha arriba", async () => {
    renderizar("/legal/privacidad");
    expect(await screen.findByRole("heading", { level: 1, name: "Privacidad" })).toBeInTheDocument();
    const email = screen.getAllByText("[EMAIL]");
    expect(email[0].tagName).toBe("MARK");
    expect(screen.getByText(/Última actualización/)).toHaveTextContent(HUECOS.actualizada);
  });

  it("/legal/otra es NoEncontrado", async () => {
    renderizar("/legal/otra");
    expect(await screen.findByRole("heading", { name: "Aquí no hay nada" })).toBeInTheDocument();
  });

  it("la privacidad dice 90 días y tiene la sección #apodos", async () => {
    const { container } = renderizar("/legal/privacidad");
    await screen.findByRole("heading", { level: 1, name: "Privacidad" });
    expect(container.textContent).toMatch(/90 días sin actividad/);
    expect(container.querySelector("#apodos")).not.toBeNull();
  });

  it("la página de cookies dice que no hay cookies con permiso y no ofrece cambiar nada, aunque la build traiga píxeles", async () => {
    vi.stubEnv("VITE_PIXEL_META", "111");   // ya no se leen: la app no tiene píxeles (auditoría del 2026-11-04, §3.1.1)
    const { container } = renderizar("/legal/cookies");
    expect(await screen.findByText(/no usa cookies de publicidad ni de terceros que necesiten tu permiso/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar tu elección" })).toBeNull();
    expect(container.textContent).not.toMatch(/Meta|TikTok|píxel/);
  });

  it("la privacidad ya no nombra a Meta ni a TikTok", async () => {
    const { container } = renderizar("/legal/privacidad");
    await screen.findByRole("heading", { level: 1, name: "Privacidad" });
    expect(container.textContent).not.toMatch(/Meta|TikTok|píxel/);
  });
});

describe("enlaces", () => {
  it("la bienvenida enlaza la privacidad sin marcarse como vista", async () => {
    const { router } = renderizar("/bienvenida", { bienvenida: true });
    const pie = await screen.findByRole("navigation", { name: "Legal" });
    expect(within(pie).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/legal/privacidad", "/legal/cookies", "/legal"]);
    await userEvent.click(within(pie).getByRole("link", { name: "Privacidad" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/legal/privacidad"));
    expect(localStorage.getItem("bienvenida-vista")).toBeNull();
  });

  it("el registro enlaza las condiciones y la privacidad; pulsar uno cierra el panel", async () => {
    const { router } = renderizar("/perfil", { cliente: { yo: vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 2, mayorEdad: true })) } });
    await userEvent.click(await screen.findByRole("button", { name: "Crea tu cuenta gratis" }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByRole("link", { name: "condiciones de uso" })).toHaveAttribute("href", "/legal/condiciones");
    await userEvent.click(within(panel).getByRole("link", { name: "privacidad" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/legal/privacidad"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Competir enlaza las bases", async () => {
    renderizar("/competir", { cliente: { semanal: () => new Promise(() => {}), rango: () => new Promise(() => {}), misDuelos: () => new Promise(() => {}) } });
    expect(await screen.findByRole("link", { name: "Bases de las competiciones" })).toHaveAttribute("href", "/legal/competiciones");
  });
});
