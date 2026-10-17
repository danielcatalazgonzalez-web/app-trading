import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";
import { guardarAjustesAvisos, leerAjustesAvisos } from "./ajustesAvisos";
import { zonaDispositivo } from "./fecha";

vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div data-testid="vista-previa" /> }));
const control = vi.hoisted(() => ({
  soporte: "si" as string, activos: false, permiso: "default" as string,
  activar: vi.fn(async (..._a: unknown[]) => "activados" as string), desactivar: vi.fn(async () => {}),
}));
vi.mock("./avisos", () => ({
  soporteAvisos: () => control.soporte, avisosActivos: async () => control.activos, permisoAvisos: () => control.permiso,
  activarAvisos: control.activar, desactivarAvisos: control.desactivar,
}));

beforeEach(() => {
  Object.assign(control, { soporte: "si", activos: false, permiso: "default" });
  control.activar.mockReset().mockResolvedValue("activados");
  control.desactivar.mockClear();
  localStorage.removeItem("avisos-diario");
});

const interruptor = () => screen.findByRole("switch", { name: "Avisos del reto diario" });
/** Espera a que el interruptor diga si los avisos están puestos (se sabe tras preguntar al service worker). */
const marcado = (valor: "true" | "false") => vi.waitFor(async () => expect(await interruptor()).toHaveAttribute("aria-checked", valor));

describe("los avisos del reto diario en Ajustes", () => {
  it("el interruptor activa los avisos a las 9:00 por defecto, con el recordatorio", async () => {
    renderizar("/ajustes");
    await userEvent.click(await interruptor());
    expect(control.activar).toHaveBeenCalledWith(expect.anything(), { horaAviso: "09:00", recordatorio: true });
    await marcado("true");
    expect(leerAjustesAvisos()).toMatchObject({ activos: true, horaAviso: "09:00", zona: zonaDispositivo() });
  });

  it("con los avisos activos, cambiar la hora o el recordatorio vuelve a guardar", async () => {
    control.activos = true;
    control.permiso = "granted";
    guardarAjustesAvisos({ activos: true, horaAviso: "09:00", recordatorio: true, zona: zonaDispositivo() });
    renderizar("/ajustes");
    await marcado("true");
    fireEvent.change(screen.getByLabelText("Hora del aviso"), { target: { value: "10:30" } });
    await vi.waitFor(() => expect(control.activar).toHaveBeenLastCalledWith(expect.anything(), { horaAviso: "10:30", recordatorio: true }));
    await userEvent.click(screen.getByRole("switch", { name: "Recordarme a las 20:00 si no he jugado y tengo racha" }));
    await vi.waitFor(() => expect(control.activar).toHaveBeenLastCalledWith(expect.anything(), { horaAviso: "10:30", recordatorio: false }));
  });

  it("desactivar llama a desactivarAvisos", async () => {
    control.activos = true;
    control.permiso = "granted";
    guardarAjustesAvisos({ activos: true, horaAviso: "09:00", recordatorio: true, zona: zonaDispositivo() });
    renderizar("/ajustes");
    await marcado("true");
    await userEvent.click(await interruptor());
    expect(control.desactivar).toHaveBeenCalled();
    await marcado("false");
    expect(leerAjustesAvisos().activos).toBe(false);
  });

  it("con el permiso denegado, lo explica y no vuelve a pedirlo", async () => {
    control.activar.mockResolvedValueOnce("denegado");
    renderizar("/ajustes");
    await userEvent.click(await interruptor());
    expect(await screen.findByText("Has bloqueado los avisos. Puedes activarlos en los ajustes del navegador.")).toBeInTheDocument();
    expect(await interruptor()).toBeDisabled();
    control.permiso = "denied";
    const otra = renderizar("/ajustes");
    expect(await screen.findAllByText("Has bloqueado los avisos. Puedes activarlos en los ajustes del navegador.")).not.toHaveLength(0);
    otra.unmount();
    expect(control.activar).toHaveBeenCalledTimes(1);
  });

  it("en un iPhone sin instalar, la guía en vez del interruptor; con iOS viejo, el aviso", async () => {
    control.soporte = "instalar_iphone";
    const { unmount } = renderizar("/ajustes");
    expect(await screen.findByText("Elige «Añadir a pantalla de inicio».")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Avisos del reto diario" })).not.toBeInTheDocument();
    unmount();
    control.soporte = "ios_viejo";
    renderizar("/ajustes");
    expect(await screen.findByText("Tu iPhone necesita iOS 16.4 o posterior para recibir avisos.")).toBeInTheDocument();
  });

  it("al abrir Ajustes con los avisos puestos y el permiso concedido: si cambió la zona o se perdió la suscripción, vuelve a suscribirse", async () => {
    control.permiso = "granted";
    control.activos = true;
    guardarAjustesAvisos({ activos: true, horaAviso: "07:15", recordatorio: false, zona: "Otra/Zona" });   // un viaje
    const { unmount } = renderizar("/ajustes");
    await vi.waitFor(() => expect(control.activar).toHaveBeenCalledWith(expect.anything(), { horaAviso: "07:15", recordatorio: false }));
    expect(leerAjustesAvisos().zona).toBe(zonaDispositivo());
    unmount();
    control.activar.mockClear();
    control.activos = false;   // el navegador borró la suscripción
    renderizar("/ajustes");
    await vi.waitFor(() => expect(control.activar).toHaveBeenCalledTimes(1));
  });

  it("nunca pide el permiso al abrir Ajustes", async () => {
    renderizar("/ajustes");
    await interruptor();
    expect(control.activar).not.toHaveBeenCalled();
  });
});
