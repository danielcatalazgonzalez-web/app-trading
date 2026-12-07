import { type EntradaCatalogo, construirResumen } from "@app/nucleo";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import { renderizar, botonEmpezar } from "../test/renderizar";

const entrada = (estrategia: string, dificultad: string, tendencia: string) =>
  ({ id: "x", estrategia, direccion: "compra", etiquetas: { tendencia, volatilidad: "normal", sesion: "londres", dificultad, puntos_dificultad: 0, indicadores: [] } }) as unknown as EntradaCatalogo;
const resumen = construirResumen([
  { activo: "xauusd", estilo: "intradia", setups: Array.from({ length: 30 }, () => entrada("rebote_rsi", "facil", "alcista")) },
  { activo: "btcusd", estilo: "swing", setups: Array.from({ length: 10 }, () => entrada("cruce_macd", "media", "rango")) },
], [
  { id: "xauusd", nombre: "Oro", familia: "metales", unidad: "$" },
  { id: "btcusd", nombre: "Bitcoin", familia: "cripto", unidad: "$" },
]);

beforeEach(() => vi.stubGlobal("fetch", async () => Response.json(resumen)));
afterEach(() => vi.unstubAllGlobals());

describe("pantalla Entrenar", () => {
  it("con muchos activos, el aviso de sesión corta cuenta solo los activos elegidos", async () => {
    // 24 activos de 600 setups (100 por estrategia): «act01» + RSI son 100 de 14.400.
    // Con la cuenta de todo el catálogo, 100 × 2000 / 14.400 = 13,9 < 20 avisaría; la API recorre solo «act01».
    const estrategias = ["cruce_medias", "rebote_rsi", "cruce_macd", "bollinger", "ruptura_rango", "retroceso_tendencia"];
    const ids = Array.from({ length: 24 }, (_, i) => `act${String(i).padStart(2, "0")}`);
    const grande = construirResumen(
      ids.map((activo) => ({ activo, estilo: "intradia", setups: estrategias.flatMap((e) => Array.from({ length: 100 }, () => entrada(e, "facil", "alcista"))) })),
      ids.map((id) => ({ id, nombre: id.toUpperCase(), familia: "divisas", unidad: "pips" })),
    );
    vi.stubGlobal("fetch", async () => Response.json(grande));
    localStorage.setItem("preferencias", JSON.stringify({ filtros: { activos: ["act01"], indicadores: ["RSI"] }, tamano: 20 }));
    renderizar("/entrenar");
    expect(await screen.findByText("Unos 100 setups cumplen estos filtros")).toBeInTheDocument();
    expect(screen.queryByText("Con tan pocos setups, la sesión puede salir más corta.")).not.toBeInTheDocument();
  });

  it("mientras llega el catálogo la pantalla ya se ve: solo el contador espera, y «Empezar» está en su sitio sin poder pulsarse", async () => {
    let llegar: (() => void) | undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => { llegar = () => r(Response.json(resumen)); }));
    renderizar("/entrenar");
    expect(await screen.findByRole("heading", { level: 1, name: "Entrenar" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Nivel" })).toBeInTheDocument();
    expect(screen.getByText("Cargando el catálogo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Empezar/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Añadir activo" })).toBeDisabled();
    await vi.waitFor(() => expect(llegar).toBeDefined());   // se pide tras el primer pintado
    llegar!();
    expect(await screen.findByText("Unos 40 setups cumplen estos filtros")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Empezar/ })).toBeEnabled();
  });

  it("muestra el contador con todo el catálogo", async () => {
    renderizar("/entrenar");
    expect(await screen.findByText("Unos 40 setups cumplen estos filtros")).toBeInTheDocument();
  });

  it("elegir un estilo cambia el contador y se recuerda", async () => {
    renderizar("/entrenar");
    await userEvent.click(await screen.findByRole("button", { name: /Estilo/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Swing" }));
    expect(await screen.findByText("Unos 10 setups cumplen estos filtros")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("preferencias")!).filtros.estilos).toEqual(["swing"]);
  });

  it("con filtros imposibles lo dice y no deja empezar", async () => {
    renderizar("/entrenar");
    await userEvent.click(await screen.findByRole("button", { name: /Más filtros/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Fácil" }));
    await userEvent.click(screen.getByRole("button", { name: "Rango" }));
    expect(await screen.findByText(/Ningún setup cumple todos estos filtros/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Empezar/ })).not.toBeInTheDocument();
  });

  it("el buscador y «toda la familia» eligen activos", async () => {
    renderizar("/entrenar");
    await userEvent.click(await screen.findByRole("button", { name: "Añadir activo" }));
    await userEvent.type(await screen.findByRole("searchbox", { name: "Buscar activo" }), "btc");
    expect(screen.queryByRole("button", { name: "Oro" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Toda la familia/ }));
    expect(await screen.findByRole("button", { name: "Quitar Bitcoin" })).toBeInTheDocument();
  });

  it("empezar crea la sesión con los filtros y lleva al ejercicio", async () => {
    const crearSesion = vi.fn(async () => ({ id: "s1", setups: ["aaaaaaaaaaaa"] }));
    const { router } = renderizar("/entrenar", { cliente: { crearSesion } });
    const empezar = await botonEmpezar();
    expect(empezar).toHaveAccessibleName(/Empezar · 20 setups/);
    await userEvent.click(empezar);
    expect(crearSesion).toHaveBeenCalledWith({ tipo: "entrenamiento", nivel: 1, tamano: 20, filtros: {} });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));
  });

  it("si la API no encuentra setups, lo explica", async () => {
    const crearSesion = vi.fn(async () => { throw new ErrorApi(422, "sin_setups", "Ningún setup cumple esos filtros"); });
    renderizar("/entrenar", { cliente: { crearSesion } });
    await userEvent.click(await botonEmpezar());
    const aviso = await screen.findByRole("heading", { name: "Filtros muy estrechos" });
    expect(within(aviso.parentElement!).getByText(/Quita alguno/)).toBeInTheDocument();
  });
});

describe("setups por sesión (registrado)", () => {
  it("se elige entre 10, 15, 20, 30 y 50, sin candados, y la sesión es de los elegidos", async () => {
    const crearSesion = vi.fn(async () => ({ id: "s1", setups: ["aaaaaaaaaaa2"] }));
    renderizar("/entrenar", { cliente: { crearSesion } });
    await screen.findByRole("radio", { name: "15" });
    expect(screen.getAllByRole("radio", { name: /^(10|15|20|30|50)$/ }).map((r) => r.textContent)).toEqual(["10", "15", "20", "30", "50"]);
    await userEvent.click(screen.getByRole("radio", { name: "15" }));
    await userEvent.click(screen.getByRole("button", { name: "Empezar · 15 setups" }));
    expect(crearSesion).toHaveBeenCalledWith(expect.objectContaining({ tipo: "entrenamiento", tamano: 15 }));
  });
});

describe("Entrenar para el invitado", () => {
  const comoInvitado = (respondidos = 0, extra: Record<string, unknown> = {}) => ({
    cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos, mayorEdad: true }), ...extra },
    acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
  });

  it("nivel 2 con candado (abre el registro con su motivo) y contador", async () => {
    renderizar("/entrenar", comoInvitado(6));
    expect(await screen.findByText("Te quedan 14 de 20 setups de prueba")).toBeInTheDocument();
    const nivel2 = screen.getByRole("radio", { name: /Dirección/ });
    expect(nivel2).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(nivel2);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Regístrate gratis para usar el nivel 2");
    expect(JSON.parse(localStorage.getItem("preferencias") ?? "{}").nivel ?? 1).toBe(1);
  });

  it("setups por sesión: 15, 20, 30 y 50 con candado; juega de 10 en 10 aunque tuviera guardado otro tamaño", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ tamano: 50 }));
    renderizar("/entrenar", comoInvitado(0));
    const quince = await screen.findByRole("radio", { name: /^15/ });
    for (const n of ["15", "20", "30", "50"]) {
      expect(screen.getByRole("radio", { name: new RegExp(`^${n}`) })).toHaveAccessibleDescription(/Regístrate gratis/);
    }
    expect(screen.getByRole("radio", { name: /^10/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Empezar · 10 setups" })).toBeInTheDocument();
    await userEvent.click(quince);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Regístrate gratis para sesiones de más de 10 setups");
  });

  it("con 5 setups de prueba restantes, la sesión es de 5", async () => {
    renderizar("/entrenar", comoInvitado(15));
    expect(await screen.findByRole("button", { name: "Empezar · 5 setups" })).toBeInTheDocument();
  });

  it("elegir otro estilo sustituye al anterior (una opción por filtro)", async () => {
    renderizar("/entrenar", comoInvitado(0));
    await userEvent.click(await screen.findByRole("button", { name: /Estilo/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Intradía" }));
    await userEvent.click(screen.getByRole("button", { name: "Swing" }));
    expect(JSON.parse(localStorage.getItem("preferencias")!).filtros.estilos).toEqual(["swing"]);
  });

  it("filtros avanzados, indicadores y «Difícil» con candado", async () => {
    renderizar("/entrenar", comoInvitado(0));
    expect(await screen.findByRole("button", { name: /Indicadores/ })).toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(screen.getByRole("button", { name: /Más filtros/ }));
    expect(await screen.findByRole("button", { name: /Difícil/ })).toHaveAccessibleDescription(/Regístrate gratis/);
    expect(screen.queryByRole("button", { name: "Alcista" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tendencia, volatilidad y sesión/ })).toHaveAccessibleDescription(/Regístrate gratis/);
  });

  it("empezar manda nivel 1 y los filtros recortados aunque hubiera otros guardados", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ nivel: 2, filtros: { estilos: ["intradia", "swing"], tendencias: ["alcista"] } }));
    const crearSesion = vi.fn(async () => ({ id: "s1", setups: ["aaaaaaaaaaa2"] }));
    renderizar("/entrenar", comoInvitado(0, { crearSesion }));
    await userEvent.click(await botonEmpezar());
    expect(crearSesion).toHaveBeenCalledWith(expect.objectContaining({ tipo: "entrenamiento", nivel: 1, filtros: { estilos: ["intradia"] } }));
  });

  it("con 20: «Has usado tus 20 setups de prueba» arriba, sin filtros ni «Empezar» (en el móvil se ve sin bajar)", async () => {
    renderizar("/entrenar", comoInvitado(20));
    const aviso = await screen.findByRole("heading", { name: "Has usado tus 20 setups de prueba" });
    const [titulo] = screen.getAllByRole("heading");
    expect(titulo).toHaveTextContent("Entrenar");
    expect(screen.getAllByRole("heading")[1]).toBe(aviso);   // justo debajo del título
    expect(screen.queryByRole("button", { name: /Empezar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();          // ni modo, ni nivel, ni tamaño
    expect(screen.queryByRole("button", { name: /Estilo/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Te quedan 0 de 20 setups de prueba")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crea tu cuenta gratis" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Crea tu cuenta gratis");
  });
});

describe("Entrenar en modo examen", () => {
  it("no se elige nivel, tamaño ni filtros: salen las reglas y «Empezar examen de 30» pide { tipo: \"examen\" } (spec del 2026-10-29, §4.3)", async () => {
    // lo elegido para Entrenar no cuenta en el examen
    localStorage.setItem("preferencias", JSON.stringify({ nivel: 1, tamano: 50, filtros: { activos: ["xauusd"], dificultades: ["facil"] } }));
    const crearSesion = vi.fn(async () => ({ id: "e1", setups: ["aaaaaaaaaaa2"] }));
    const { router } = renderizar("/entrenar", { cliente: { crearSesion } });
    await userEvent.click(await screen.findByRole("radio", { name: /Examen/ }));
    expect(screen.getByText("30 setups difíciles de nivel 2, de cualquier activo. Los indicadores, a tu gusto.")).toBeInTheDocument();
    // lo que mueve el examen, sin prometer los rankings: el Competitivo sale del torneo de fondeo
    expect(screen.getByText("Es lo único que mueve tu puntuación y tu % de aciertos.")).toBeInTheDocument();
    expect(screen.getByText("Si lo terminas antes, los que falten cuentan como fallados.")).toBeInTheDocument();
    expect(screen.queryByText(/los rankings/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([expect.stringMatching(/^Entrenamiento/), expect.stringMatching(/^Examen/)]);
    for (const filtro of ["Añadir activo", /Estilo/, /Indicadores/, /Más filtros/]) expect(screen.queryByRole("button", { name: filtro })).not.toBeInTheDocument();
    expect(screen.queryByText(/cumplen estos filtros/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Empezar examen de 30" }));
    expect(crearSesion).toHaveBeenCalledWith({ tipo: "examen" });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/sesion"));
    expect(JSON.parse(localStorage.getItem("preferencias")!)).not.toHaveProperty("modoSesion");   // elegir el modo no se guarda (arreglo 6)
  });

  it("abre siempre en Entrenamiento, aunque se guardara Examen de antes (arreglo 6)", async () => {
    localStorage.setItem("preferencias", JSON.stringify({ modoSesion: "examen" }));   // de cuando el modo se guardaba
    renderizar("/entrenar");
    expect(await screen.findByRole("radio", { name: /^Entrenamiento/ })).toBeChecked();
    expect(await botonEmpezar()).toHaveAccessibleName("Empezar · 20 setups");
  });

  it("llegando con el estado de ruta del examen (desde «Haz un examen») abre en Examen solo esa vez: volver atrás o recargar abre en Entrenamiento", async () => {
    const { router } = renderizar({ pathname: "/entrenar", state: { modo: "examen" } });
    expect(await screen.findByRole("radio", { name: /^Examen/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Empezar examen de 30" })).toBeInTheDocument();
    // se quita de esa entrada del historial (lo que leería una recarga), sin cambiar el modo que se ve
    await vi.waitFor(() => expect(router.state.location.state).toBeNull());
    expect(router.state.location.pathname).toBe("/entrenar");
    expect(screen.getByRole("radio", { name: /^Examen/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Empezar examen de 30" })).toBeInTheDocument();
    // a otra pantalla y atrás (como desde la revisión del examen): esa entrada ya abre en Entrenamiento
    await act(() => router.navigate("/"));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe("/entrenar");
    expect(await screen.findByRole("radio", { name: /^Entrenamiento/ })).toBeChecked();
    expect(screen.queryByRole("button", { name: /Empezar examen/ })).not.toBeInTheDocument();
  });

  it("al volver a Entrenamiento siguen el nivel, el tamaño y los filtros", async () => {
    renderizar({ pathname: "/entrenar", state: { modo: "examen" } });
    expect(await screen.findByRole("button", { name: "Empezar examen de 30" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Entrenamiento/ }));
    expect(screen.getByRole("radio", { name: /Dirección/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "50" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Estilo/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Empezar · 20 setups" })).toBeInTheDocument();
  });

  it("para el invitado, Examen lleva candado, aunque llegue con el estado de ruta del examen", async () => {
    renderizar({ pathname: "/entrenar", state: { modo: "examen" } }, { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) } });
    expect(await screen.findByRole("radio", { name: /Examen/ })).toHaveAccessibleDescription(/Regístrate gratis/);
    expect(screen.getByRole("radio", { name: /^Entrenamiento/ })).toBeChecked();
    expect(screen.queryByRole("button", { name: /Empezar examen/ })).not.toBeInTheDocument();
  });

  it("sin setups suficientes para el examen lo dice, sin hablar de filtros", async () => {
    renderizar("/entrenar", { cliente: { crearSesion: async () => { throw new ErrorApi(422, "sin_setups", "…"); } } });
    await userEvent.click(await screen.findByRole("radio", { name: /Examen/ }));
    await userEvent.click(screen.getByRole("button", { name: /Empezar/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^No quedan setups suficientes para un examen/);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/filtros/);
  });

  it("el error del examen no sigue en Entrenar al volver: abre en Entrenamiento, con su contador y sin «Filtros muy estrechos» (revisión final)", async () => {
    // «Haz un examen» → «Empezar examen de 30» → 422 → Inicio → Entrenar: el error del motor sobrevive a la navegación
    const { router } = renderizar({ pathname: "/entrenar", state: { modo: "examen" } }, {
      cliente: { crearSesion: async () => { throw new ErrorApi(422, "sin_setups", "…"); } },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Empezar examen de 30" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^No quedan setups suficientes para un examen/);
    await act(() => router.navigate("/"));
    await act(() => router.navigate("/entrenar"));
    expect(await screen.findByText("Unos 40 setups cumplen estos filtros")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Entrenamiento/ })).toBeChecked();
    expect(screen.queryByRole("heading", { name: "Filtros muy estrechos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cada aviso de error sale solo en el modo que lo dio: al cambiar de modo, el del otro no se ve (revisión final)", async () => {
    const crearSesion = vi.fn()
      .mockRejectedValueOnce(new ErrorApi(422, "sin_setups", "…"))        // en Entrenamiento: los filtros
      .mockRejectedValueOnce(new ErrorApi(409, "examen_abierto", "…"));   // en Examen: ya hay uno a medias
    renderizar("/entrenar", { cliente: { crearSesion } });
    await userEvent.click(await botonEmpezar());
    expect(await screen.findByRole("heading", { name: "Filtros muy estrechos" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /^Examen/ }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();   // ni «No quedan setups suficientes para un examen»
    await userEvent.click(screen.getByRole("button", { name: "Empezar examen de 30" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya tienes un examen a medias: síguelo desde Inicio antes de empezar otro.");
    await userEvent.click(screen.getByRole("radio", { name: /^Entrenamiento/ }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Filtros muy estrechos" })).not.toBeInTheDocument();
  });
});
