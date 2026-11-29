import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { ResultadoDiario } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const control = vi.hoisted(() => ({ soporte: "si" as string, activos: false, compartir: vi.fn(async () => "copiado" as const) }));
vi.mock("./compartir", () => ({ compartir: control.compartir, descargarImagen: vi.fn(async () => "descargado") }));
vi.mock("./avisos", () => ({ soporteAvisos: () => control.soporte, avisosActivos: async () => control.activos }));

const FECHA = "2026-10-17";
const fila = (setup: string, decision: string, casilla: string, entraron: number, jugadores: number) =>
  ({ setup, decision, casilla, r: 1.2, entraron, jugadores });
const RES: ResultadoDiario = {
  fecha: FECHA, numero: 6, sesion: "ses",
  setups: [fila("aaaaaaaaaaa1", "entraria", "acierto", 16, 25), fila("aaaaaaaaaaa2", "no_entraria", "fallo", 10, 25),
           fila("aaaaaaaaaaa3", "entraria", "acierto", 20, 25), fila("aaaaaaaaaaa4", "no_entraria", "fallo", 0, 1),
           fila("aaaaaaaaaaa5", "dudo", "duda", 1, 3)] as ResultadoDiario["setups"],
  casillas: ["acierto", "fallo", "acierto", "fallo", "duda"], rTotal: 2.4, racha: 2, rachaMaxima: 5,
  texto: "¿Tú entrarías? · Reto #6 🟩🟥🟩🟥⬜ +2,4 R\nhttp://localhost",
};

beforeEach(() => {
  control.soporte = "si";
  control.activos = false;
  control.compartir.mockClear();
});

describe("el resultado del reto diario", () => {
  it("las 5 casillas, en el orden de los setups, y el número del reto", async () => {
    renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    expect(await screen.findByRole("heading", { level: 1, name: "Reto #6" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Tus 5 setups: acierto, fallo, acierto, fallo, duda" })).toBeInTheDocument();
  });

  it("al llegar de acabarlo no salen puntos, aunque vengan: el reto no puntúa (spec del 2026-10-29, §4.5)", async () => {
    const vista = { puntuacion: 1500, rango: "intermedio", division: 2, calibrando: 4, leyenda: false };
    const { router } = renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    await screen.findByRole("heading", { level: 1, name: "Reto #6" });
    await act(() => router.navigate(`/diario/${FECHA}`, { state: { puntuacion: { cambio: 12, antes: vista, despues: { ...vista, calibrando: 9 } } } }));
    expect(await screen.findByRole("heading", { level: 1, name: "Reto #6" })).toBeInTheDocument();
    expect(screen.queryByText(/Puntos de este reto/)).toBeNull();
    expect(screen.queryByLabelText("+12 puntos")).toBeNull();
  });

  it("cada setup: la decisión, la R y lo que hicieron los demás, y lleva a su repaso", async () => {
    renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    const filas = within(await screen.findByRole("list", { name: "Los 5 setups" })).getAllByRole("listitem");
    expect(filas).toHaveLength(5);
    const primera = within(filas[0]);
    expect(primera.getByText("Entraría")).toBeInTheDocument();
    expect(primera.getByText("+1,20 R")).toBeInTheDocument();
    expect(primera.getByRole("img", { name: /^El 64\s% entró$/ })).toBeInTheDocument();   // 16 de 25
    expect(primera.getByText("25 jugadores")).toBeInTheDocument();
    expect(within(filas[3]).getByText("1 jugador")).toBeInTheDocument();
    expect(primera.getByRole("link")).toHaveAttribute("href", `/diario/${FECHA}/aaaaaaaaaaa1`);
    // el lector de pantalla oye lo que hay en la fila, no cinco «Ver el repaso» iguales
    expect(primera.getByRole("link")).toHaveAccessibleName(/^Setup 1\s*Entraría\s*\+1,20\sR\s*El 64\s% entró\s*25 jugadores$/);   // (jsdom no separa los bloques)
  });

  it("la R total, la racha y la máxima", async () => {
    renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    expect(await screen.findByText("+2,40 R")).toBeInTheDocument();
    // la racha en grande, como la R total, y la máxima debajo (en el móvil, «2 días · Máxima: 5» se partía)
    expect(screen.getByText("2 días")).toBeInTheDocument();
    expect(screen.getByText("Máxima: 5")).toBeInTheDocument();
  });

  it("«Compartir» comparte el resultado (texto e imagen, o copia el texto) y dice «Copiado»", async () => {
    renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    await userEvent.click(await screen.findByRole("button", { name: "Compartir" }));
    expect(control.compartir).toHaveBeenCalledWith(RES, window.location.origin);
    expect(await screen.findByRole("button", { name: "Copiado" })).toBeInTheDocument();
  });

  it("si no se puede compartir ni copiar (sin https), lo dice y ofrece la imagen", async () => {
    control.compartir.mockResolvedValueOnce("fallo" as never);
    renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    await userEvent.click(await screen.findByRole("button", { name: "Compartir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo copiar el texto. Prueba con «Descargar imagen».");
  });

  it("el invitado ve «Regístrate gratis para no perder tu racha»", async () => {
    renderizar(`/diario/${FECHA}`, {
      cliente: { resultadoDiario: async () => RES, yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) },
      acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) },
    });
    expect(await screen.findByText("Regístrate gratis para no perder tu racha")).toBeInTheDocument();
  });

  it("«Activar avisos» solo si el dispositivo puede recibirlos y no están activos", async () => {
    const { unmount } = renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    expect(await screen.findByRole("link", { name: "Activar avisos" })).toHaveAttribute("href", "/ajustes");
    unmount();
    control.activos = true;
    const otro = renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    await screen.findByText("+2,40 R");
    expect(screen.queryByRole("link", { name: "Activar avisos" })).not.toBeInTheDocument();
    otro.unmount();
    control.activos = false;
    control.soporte = "no";
    renderizar(`/diario/${FECHA}`, { cliente: { resultadoDiario: async () => RES } });
    await screen.findByText("+2,40 R");
    expect(screen.queryByRole("link", { name: "Activar avisos" })).not.toBeInTheDocument();
  });

  it("si no está completado (404), vuelve a jugarlo", async () => {
    const { router } = renderizar(`/diario/${FECHA}`, {
      cliente: { resultadoDiario: async () => { throw new ErrorApi(404, "no_encontrado", "No encontrado"); } },
    });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/diario"));
  });
});
