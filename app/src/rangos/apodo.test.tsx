import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { PerfilPublico, Privacidad } from "../api/tipos";
import { renderizar } from "../test/renderizar";

vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div data-testid="vista-previa" /> }));   // la vista previa de Ajustes

const privacidad = (o: Partial<Privacidad> = {}): Privacidad => ({ apodo: null, proximoCambio: null, oculto: false, publica: false, ...o });

describe("el apodo en Ajustes", () => {
  it("comprueba si está libre al dejar de escribir y avisa del plazo antes de guardar el primero", async () => {
    const apodoLibre = vi.fn(async (a: string) => (a === "Pepe_Trader" ? { libre: false, motivo: "cogido" } : { libre: true }));
    const cambiarApodo = vi.fn(async (apodo: string) => ({ apodo, proximoCambio: "2099-11-24T10:00:00.000Z" }));
    renderizar("/ajustes", { cliente: { privacidad: async () => privacidad(), apodoLibre, cambiarApodo } });
    const campo = await screen.findByLabelText("Apodo");
    expect(screen.getByText("Después podrás cambiarlo una vez cada 30 días.")).toBeInTheDocument();
    await userEvent.type(campo, "ab_");
    expect(await screen.findByText(/Usa de 4 a 20 letras/)).toBeInTheDocument();   // sin preguntar al servidor
    expect(apodoLibre).not.toHaveBeenCalled();
    await userEvent.clear(campo);
    await userEvent.type(campo, "Pepe_Trader");
    expect(await screen.findByText("Ese apodo ya está cogido.")).toBeInTheDocument();
    expect(apodoLibre).toHaveBeenCalledTimes(1);   // una sola vez, al dejar de escribir
    expect(screen.getByRole("button", { name: "Guardar apodo" })).toBeDisabled();
    await userEvent.clear(campo);
    await userEvent.type(campo, "Lucia_FX");
    expect(await screen.findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Guardar apodo" }));
    expect(cambiarApodo).toHaveBeenCalledWith("Lucia_FX");
    expect(await screen.findByText("Podrás cambiarlo el 24 nov")).toBeInTheDocument();
  });

  it("con el plazo en marcha no deja guardar otro, y si el servidor dice que no está permitido, lo dice", async () => {
    renderizar("/ajustes", { cliente: { privacidad: async () => privacidad({ apodo: "Lucia_FX", proximoCambio: new Date(Date.now() + 5 * 86_400_000).toISOString() }),
      apodoLibre: async () => ({ libre: true }) } });
    const campo = await screen.findByLabelText("Apodo");
    await userEvent.clear(campo);
    await userEvent.type(campo, "Otro_Apodo");
    expect(await screen.findByText("Disponible")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar apodo" })).toBeDisabled();
    expect(screen.getByText(/Podrás cambiarlo el/)).toBeInTheDocument();
  });

  it("ocultarse y la cuenta pública; si falla, vuelve al valor de antes con un aviso", async () => {
    const cambiarPrivacidad = vi.fn().mockResolvedValueOnce(privacidad({ oculto: true })).mockRejectedValueOnce(new ErrorApi(0, "red", "sin red"));
    renderizar("/ajustes", { cliente: { privacidad: async () => privacidad(), cambiarPrivacidad } });
    const ocultar = await screen.findByRole("switch", { name: "Ocultarme de los rankings" });
    await userEvent.click(ocultar);
    expect(cambiarPrivacidad).toHaveBeenLastCalledWith({ oculto: true });
    expect(ocultar).toBeChecked();
    const publica = screen.getByRole("switch", { name: "Cuenta pública" });
    await userEvent.click(publica);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar el cambio.");
    expect(publica).not.toBeChecked();
  });

  it("el invitado no ve la sección", async () => {
    const privacidadFn = vi.fn();
    renderizar("/ajustes", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }), privacidad: privacidadFn },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) } });
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText("Rankings y privacidad")).toBeNull();
    expect(privacidadFn).not.toHaveBeenCalled();
  });
});

describe("el perfil público", () => {
  const perfil = (o: Partial<PerfilPublico> = {}): PerfilPublico => ({
    apodo: "Pepe_Trader", rango: { puntuacion: 1684, rango: "avanzado", division: 2, calibrando: null, leyenda: false },
    rankings: [{ tipo: "puntuacion", puesto: 3, total: 41, cifra: 1684 }], medallas: [], insignias: [], ...o,
  });

  it("privado: apodo, rango y las cifras de los rankings", async () => {
    renderizar("/jugador/Pepe_Trader", { cliente: { perfil: async () => perfil() } });
    expect(await screen.findByRole("heading", { level: 1, name: "Pepe_Trader" })).toBeInTheDocument();
    expect(screen.getByText(/Avanzado\sII/)).toBeInTheDocument();
    const fila = within(screen.getByRole("list", { name: "En los rankings" })).getByRole("listitem");
    expect(fila).toHaveTextContent("Puntuación");
    expect(fila).toHaveTextContent("3.º de 41 · 1.684");
    expect(screen.queryByText("Retos de fondeo")).toBeNull();
  });

  it("público: además la gráfica, los aciertos del mes, los fondeos y el reto diario", async () => {
    renderizar("/jugador/Pepe_Trader", { cliente: { perfil: async () => perfil({ publico: {
      grafica: [{ fecha: "2026-10-20", puntuacion: 1600 }], aciertosMes: { pct: 61.2, decisiones: 120 },
      fondeos: [{ modo: "torneo", capital: 10_000_000, saldo: 10_640_000, pct: 6.4, motivo: "fin_temporada", terminada: "2026-11-01T00:00:00Z" }],
      racha: { actual: 3, maxima: 7 }, diarios: [{ fecha: "2026-10-24", numero: 13, rTotal: 1.4 }],
    } }) } });
    expect(await screen.findByRole("img", { name: /Su puntuación/ })).toBeInTheDocument();
    expect(screen.getByText(/61,20/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Retos de fondeo" })).getByRole("listitem")).toHaveTextContent("Competitivo");
    expect(screen.getByText(/Racha del reto diario: 3 días/)).toBeInTheDocument();
  });

  it("si no está disponible, el mismo mensaje sea cual sea la causa", async () => {
    renderizar("/jugador/nadie_x", { cliente: { perfil: async () => { throw new ErrorApi(404, "perfil_no_disponible", "no"); } } });
    expect(await screen.findByText("Este perfil no está disponible")).toBeInTheDocument();
  });
});

describe("Perfil", () => {
  it("sin apodo, «Elige tu apodo» abre la ventanita aquí mismo y, al guardarlo, sale tu apodo, que abre tu perfil público (arreglo 7)", async () => {
    const cambiarApodo = vi.fn(async (apodo: string) => ({ apodo, proximoCambio: "2099-11-24T10:00:00.000Z" }));
    const { router } = renderizar("/perfil", { cliente: { privacidad: async () => privacidad(), apodoLibre: async () => ({ libre: true }), cambiarApodo,
      diario: async () => { throw new Error("x"); } } });
    await userEvent.click(await screen.findByRole("button", { name: "Elige tu apodo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Elige tu apodo" });
    await userEvent.type(within(dialogo).getByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
    expect(cambiarApodo).toHaveBeenCalledWith("Lucia_FX");
    expect(await screen.findByRole("link", { name: "@Lucia_FX" })).toHaveAttribute("href", "/jugador/Lucia_FX");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/perfil");
  });
});
