import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MedallaVista, PerfilPublico, RangoYo } from "../api/tipos";
import { nombreDivision, nombreTemporada } from "../rangos/formato";
import { renderizar } from "../test/renderizar";

const MEDALLAS: MedallaVista[] = [
  { tipo: "semanal", periodo: "2026-10-26", puesto: 1, cifra: 3.6, participantes: 37 },
  { tipo: "competitivo", periodo: "2026-T5", puesto: 3, cifra: 8, participantes: 41 },
  { tipo: "semanal", periodo: "2026-10-19", puesto: 3, cifra: 2, participantes: 12 },
];
const INSIGNIAS = [{ temporada: "2026-T5", rango: "experto" as const, division: 2 as const, leyenda: false }];
const rango = (o: Partial<RangoYo> = {}): RangoYo => ({
  puntuacion: 1684, rango: "avanzado", division: 2, calibrando: null, leyenda: false, siguiente: 1718, grafica: [],
  temporada: { clave: "2026-T6", cierra: "2027-01-01T00:00:00.000Z" }, mejor: null, insignias: INSIGNIAS, medallas: MEDALLAS, ...o,
});
const sinRed = async () => { throw new Error("sin red"); };

describe("medallas e insignias", () => {
  it("el perfil propio enseña tus medallas y tus temporadas", async () => {
    renderizar("/perfil", { cliente: { rango: async () => rango() } });
    const lista = within(await screen.findByRole("list", { name: "Tus medallas" })).getAllByRole("listitem");
    expect(lista.map((l) => l.textContent)).toEqual([
      "OroTorneo semanal · semana del 26 oct · 1.º\u00a0de\u00a037", `BronceCompetitivo · temporada ${nombreTemporada("2026-T5")} · 3.º\u00a0de\u00a041`,
      "BronceTorneo semanal · semana del 19 oct · 3.º\u00a0de\u00a012",
    ]);
    expect(within(screen.getByRole("list", { name: "Tus temporadas" })).getByRole("listitem").textContent)
      .toBe(`Temporada ${nombreTemporada("2026-T5")}${nombreDivision("experto", 2)}`);
  });

  it("el perfil público enseña medallas e insignias, también con la cuenta privada", async () => {
    const perfil: PerfilPublico = {
      apodo: "Pepe_Trader", rango: { puntuacion: 1684, rango: "avanzado", division: 2, calibrando: null, leyenda: false }, rankings: [],
      medallas: MEDALLAS, insignias: INSIGNIAS,
    };
    renderizar("/jugador/Pepe_Trader", { cliente: { perfil: async () => perfil } });
    expect(await screen.findByRole("list", { name: "Sus medallas" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Sus temporadas" })).toBeInTheDocument();
  });

  it("el % del perfil público con pocas decisiones dice cuántas lleva de las 90", async () => {
    const perfil: PerfilPublico = {
      apodo: "Pepe_Trader", rango: { puntuacion: 1684, rango: "avanzado", division: 2, calibrando: null, leyenda: false }, rankings: [],
      medallas: [], insignias: [],
      publico: { grafica: [], aciertosMes: { pct: null, decisiones: 12 }, fondeos: [], racha: { actual: 0, maxima: 0 }, diarios: [] },
    };
    renderizar("/jugador/Pepe_Trader", { cliente: { perfil: async () => perfil } });
    expect(await screen.findByText("12 de 90 decisiones")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("Competir resume las medallas; sin ninguna, dice cómo ganarlas", async () => {
    const otras = { semanal: sinRed, miFila: sinRed, misDuelos: sinRed };
    const { unmount } = renderizar("/competir", { cliente: { ...otras, rango: async () => rango() } });
    const tarjeta = (await screen.findByRole("heading", { name: "Medallas" })).closest("section")!;
    expect(tarjeta).toHaveTextContent("1 oro · 2 bronces");
    unmount();
    renderizar("/competir", { cliente: { ...otras, rango: async () => rango({ medallas: [] }) } });
    const vacia = (await screen.findByRole("heading", { name: "Medallas" })).closest("section")!;
    expect(vacia).toHaveTextContent("Aún no tienes medallas: se ganan quedando entre los 3 primeros del torneo semanal o del Competitivo, por encima del azar.");
  });
});
