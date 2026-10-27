import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CambioPuntuacion, RangoYo, Ranking, VistaRango } from "../api/tipos";
import { renderizar } from "../test/renderizar";
import { CambioPuntos } from "./CambioPuntos";
import { avisarCambioRango } from "./avisoRango";
import { formatearPuntos, nombreRango, nombreTemporada } from "./formato";

const invitado = { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) };
const accesoInvitado = { datos: () => ({ anonimo: true, email: null, nombre: null }) };
const vista = (o: Partial<VistaRango> = {}): VistaRango => ({ puntuacion: 1684, rango: "avanzado", division: 2, calibrando: null, leyenda: false, ...o });
const rangoYo = (o: Partial<RangoYo> = {}): RangoYo => ({ ...vista(), siguiente: 1718, grafica: [{ fecha: "2026-10-20", puntuacion: 1600 }, { fecha: "2026-10-21", puntuacion: 1684 }], ...o });

describe("formato y cambio de puntos", () => {
  it("«+12» verde, «−8» rojo con el signo menos de verdad y «±0» gris, con su nombre accesible", () => {
    expect([formatearPuntos(12), formatearPuntos(-8), formatearPuntos(0)]).toEqual(["+12", "−8", "±0"]);
    render(<><CambioPuntos puntos={12} /><CambioPuntos puntos={-8} /></>);
    expect(screen.getByLabelText("+12 puntos")).toHaveClass("text-sube");
    expect(screen.getByLabelText("−8 puntos")).toHaveClass("text-baja");
  });
  it("el nombre del rango: división, Leyenda o calibrando; y el de la temporada", () => {
    expect(nombreRango(vista())).toBe("Avanzado II");
    expect(nombreRango(vista({ leyenda: true }))).toBe("Leyenda");
    expect(nombreRango(vista({ calibrando: 7 }))).toBe("Calibrando 7/20");
    expect(nombreTemporada("2026-T5")).toBe("sept-oct 2026");
  });
});

describe("el aviso de rango", () => {
  const cambio = (antes: Partial<VistaRango>, despues: Partial<VistaRango>): CambioPuntuacion =>
    ({ cambio: 10, antes: vista(antes), despues: vista(despues) });
  it("celebra al subir, es sobrio al bajar y calla si no cambia", () => {
    const avisar = vi.fn();
    avisarCambioRango(cambio({ rango: "intermedio", division: 1 }, { rango: "avanzado", division: 3 }), avisar, false);
    expect(avisar).toHaveBeenLastCalledWith("¡Subes a Avanzado III!", "exito");
    avisarCambioRango(cambio({ rango: "intermedio", division: 2 }, { rango: "intermedio", division: 3 }), avisar, false);
    expect(avisar).toHaveBeenLastCalledWith("Bajas a Intermedio III", "neutro");
    avisar.mockClear();
    avisarCambioRango(cambio({}, {}), avisar, false);
    avisarCambioRango(cambio({ calibrando: 5 }, { calibrando: 6 }), avisar, false);
    expect(avisar).not.toHaveBeenCalled();
  });
  it("al acabar la calibración aparece el rango con su aviso", () => {
    const avisar = vi.fn();
    avisarCambioRango(cambio({ calibrando: 19 }, {}), avisar, false);
    expect(avisar).toHaveBeenCalledWith("¡Subes a Avanzado II!", "exito");
  });
});

describe("Inicio y «Tu rango»", () => {
  it("Inicio muestra tu rango y puntuación, que llevan a «Tu rango»; el invitado no la ve", async () => {
    renderizar("/", { cliente: { rango: async () => rangoYo() } });
    const tarjeta = await screen.findByRole("link", { name: /Tu rango/ });
    expect(tarjeta).toHaveAttribute("href", "/rango");
    expect(tarjeta).toHaveTextContent(/Avanzado\sII/);
    expect(tarjeta).toHaveTextContent("1.684");
  });
  it("calibrando, se dice así", async () => {
    renderizar("/", { cliente: { rango: async () => rangoYo({ calibrando: 7 }) } });
    expect(await screen.findByRole("link", { name: /Calibrando 7\/20/ })).toBeInTheDocument();
  });
  it("«Tu rango»: rango, lo que falta, la gráfica, la escalera y la frase", async () => {
    renderizar("/rango", { cliente: { rango: async () => rangoYo({ siguiente: 1803 }) } });   // el corte de Avanzado I
    expect(await screen.findByText("Avanzado II")).toBeInTheDocument();
    expect(screen.getByText("Te faltan 119 puntos para Avanzado I")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Tu puntuación, día a día: 1.600 → 1.684/ })).toBeInTheDocument();
    const escalera = within(screen.getByRole("list", { name: "Los rangos" }));
    expect(escalera.getAllByRole("listitem").map((l) => l.textContent?.replace(/[\d.]/g, ""))).toEqual(
      ["Leyenda", "Maestro", "Experto", "Avanzado", "Intermedio", "Principiante"]);
    expect(screen.getByText("Un jugador al azar se queda en Intermedio. Para pasar de ahí hay que ganarle al azar.")).toBeInTheDocument();
  });
});

describe("Rankings", () => {
  const datos = (o: Partial<Ranking> = {}): Ranking => ({
    tipo: "puntuacion", periodo: null, cierra: null,
    filas: [{ puesto: 1, apodo: "Rey_FX", cifra: 2210, leyenda: true }, { puesto: 2, apodo: null, cifra: 1900 }],
    tu: { puesto: 347, total: 2130, cifra: 1500, motivo: null }, ...o,
  });

  it("cuatro pestañas, las filas con su enlace, la Leyenda, la «Cuenta borrada» y tu fila", async () => {
    const ranking = vi.fn(async () => datos());
    renderizar("/rankings", { cliente: { ranking } });
    const lista = await screen.findByRole("list", { name: "Puntuación" });
    const filas = within(lista).getAllByRole("listitem");
    expect(within(filas[0]).getByRole("link")).toHaveAttribute("href", "/jugador/Rey_FX");
    expect(filas[0]).toHaveTextContent("Leyenda");
    expect(filas[0]).toHaveTextContent("2.210");
    expect(within(filas[1]).queryByRole("link")).toBeNull();
    expect(filas[1]).toHaveTextContent("Cuenta borrada");
    expect(screen.getByRole("status", { name: "Tu fila" })).toHaveTextContent("Eres el 347.º de 2130");
    for (const p of ["Puntuación", "Torneo", "Aciertos", "Reto diario"]) expect(screen.getByRole("radio", { name: p })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "La anterior" })).toBeNull();   // la puntuación no tiene periodo anterior
    await userEvent.click(screen.getByRole("radio", { name: "Reto diario" }));
    expect(ranking).toHaveBeenLastCalledWith("diario", "actual");
    await userEvent.click(screen.getByRole("radio", { name: "La anterior" }));
    expect(ranking).toHaveBeenLastCalledWith("diario", "anterior");
  });

  it("tu fila dice lo que falta, o el puesto que tendrías sin apodo, con el enlace para elegirlo", async () => {
    renderizar("/rankings", { cliente: { ranking: async () => datos({ tu: { puesto: 12, total: 40, cifra: 1600, motivo: "sin_apodo" } }) } });
    const fila = await screen.findByRole("status", { name: "Tu fila" });
    expect(fila).toHaveTextContent("Estarías el 12.º");
    expect(within(fila).getByRole("link", { name: "Elige un apodo para aparecer" })).toHaveAttribute("href", "/ajustes");
  });

  it("sin apodo, aún calibrando, ofrece elegirlo la primera vez y deja el enlace en tu fila", async () => {
    sessionStorage.clear();
    const privacidad = async () => ({ apodo: null, proximoCambio: null, oculto: false, publica: false });
    renderizar("/rankings", { cliente: { privacidad, ranking: async () => datos({ tu: { puesto: null, total: 40, cifra: null, motivo: "calibrando", falta: 20 } }) } });
    expect(await screen.findByRole("dialog", { name: "Elige un apodo para los rankings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(within(screen.getByRole("status", { name: "Tu fila" })).getByRole("link", { name: "Elige un apodo para aparecer" })).toBeInTheDocument();
  });

  it("con el torneo, el % y los días; vacío, su texto; y si falla, el error con reintento", async () => {
    const ranking = vi.fn()
      .mockResolvedValueOnce(datos())
      .mockResolvedValueOnce(datos({ tipo: "torneo", periodo: "2026-T5", cierra: "2026-11-01T00:00:00.000Z",
        filas: [{ puesto: 1, apodo: "Pepe_Trader", cifra: 6.4, dias: 7, estado: "en_curso" }],
        tu: { puesto: null, total: 1, cifra: null, motivo: "faltan_dias", falta: 3 } }))
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValueOnce(datos({ filas: [] }));
    renderizar("/rankings", { cliente: { ranking } });
    await screen.findByRole("list");
    await userEvent.click(screen.getByRole("radio", { name: "Torneo" }));
    const fila = within(await screen.findByRole("list", { name: "Torneo" })).getByRole("listitem");
    expect(fila).toHaveTextContent(/\+6,40\s%/);
    expect(fila).toHaveTextContent("7 de 10 días");
    expect(screen.getByRole("status", { name: "Tu fila" })).toHaveTextContent("Te faltan 3 días para clasificar");
    await userEvent.click(screen.getByRole("radio", { name: "Aciertos" }));
    await userEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Aún no hay nadie que cumpla los requisitos de este ranking.")).toBeInTheDocument();
  });

  it("el invitado solo ve el candado, y la barra lleva la pestaña Rankings", async () => {
    const ranking = vi.fn();
    renderizar("/rankings", { cliente: { ...invitado, ranking }, acceso: accesoInvitado });
    expect(await screen.findByText("Regístrate gratis para desbloquear")).toBeInTheDocument();
    expect(ranking).not.toHaveBeenCalled();
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Inicio", "Entrenar", "Rankings", "Perfil"]);
  });
});
