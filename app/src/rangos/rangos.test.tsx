import { construirResumen } from "@app/nucleo";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { CambioPuntuacion, RangoYo, Ranking, VistaRango } from "../api/tipos";
import { avisarNuevaTemporada } from "./avisoTemporada";
import { renderizar } from "../test/renderizar";
import { CambioPuntos } from "./CambioPuntos";
import { avisarCambioRango } from "./avisoRango";
import { formatearPuntos, nombreDivision, nombreRango, nombreTemporada } from "./formato";

const invitado = { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) };
const accesoInvitado = { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) };
const vista = (o: Partial<VistaRango> = {}): VistaRango => ({ puntuacion: 1684, rango: "avanzado", division: 2, calibrando: null, leyenda: false, ...o });
const rangoYo = (o: Partial<RangoYo> = {}): RangoYo => ({
  ...vista(), siguiente: 1718, grafica: [{ fecha: "2026-10-20", puntuacion: 1600 }, { fecha: "2026-10-21", puntuacion: 1684 }],
  temporada: { clave: "2026-T6", cierra: "2027-01-01T00:00:00.000Z" }, mejor: null, insignias: [], medallas: [], ...o,
});
const DIA_MS = 86_400_000;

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
    expect(nombreRango(vista({ calibrando: 0 }))).toBe("Sin rango");   // sin ningún examen: nada de «0/20»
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
  it("en Inicio, mientras carga, la tarjeta del rango guarda su sitio (no empuja lo de abajo al llegar)", async () => {
    renderizar("/", { cliente: { rango: () => new Promise<never>(() => {}) } });
    const etiqueta = await screen.findByText("Tu rango");
    expect(etiqueta.closest("[aria-hidden='true']")).not.toBeNull();   // un hueco, sin nada que leer ni pulsar
    expect(screen.queryByRole("link", { name: /Tu rango/ })).not.toBeInTheDocument();
  });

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
  it("sin ningún examen, la tarjeta dice «Sin rango» y pide el primero, sin ceros raros (Review Focus 1)", async () => {
    renderizar("/", { cliente: { rango: async () => rangoYo({ puntuacion: 1500, calibrando: 0, grafica: [] }) } });
    const tarjeta = await screen.findByRole("link", { name: /Sin rango/ });
    expect(tarjeta).toHaveTextContent("Haz tu primer examen para tener rango.");
    expect(tarjeta).not.toHaveTextContent(/0\/20|1\.500/);
  });
  it("«Tu rango» sin ningún examen: lo dice y lleva a empezar uno en Entrenar, en Examen y sin guardar el modo (Review Focus 1, arreglo 6)", async () => {
    vi.stubGlobal("fetch", async () => Response.json(construirResumen([], [])));   // el catálogo, que Entrenar pide al abrirse
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const { router } = renderizar("/rango", { cliente: { rango: async () => rangoYo({ puntuacion: 1500, calibrando: 0, grafica: [] }) } });
    expect(await screen.findByText("Sin rango")).toBeInTheDocument();
    expect(screen.getByText("Haz tu primer examen para tener rango.")).toBeInTheDocument();
    expect(screen.queryByText(/0\/20/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Hacer un examen" }));
    expect(router.state.location.pathname).toBe("/entrenar");
    expect(await screen.findByRole("radio", { name: /^Examen/ })).toBeChecked();
    expect(JSON.parse(localStorage.getItem("preferencias")!)).not.toHaveProperty("modoSesion");
  });
  it("calibrando, «Tu rango» dice que lo sitúan los 20 primeros setups de examen", async () => {
    renderizar("/rango", { cliente: { rango: async () => rangoYo({ calibrando: 7 }) } });
    expect(await screen.findByText("Calibrando 7/20")).toBeInTheDocument();
    expect(screen.getByText("Los primeros 20 setups de examen sirven para situarte.")).toBeInTheDocument();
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

  it("tres pestañas, sin la del reto diario; las filas con su enlace, la Leyenda, la «Cuenta borrada» y tu fila", async () => {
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
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["Puntuación", "Competitivo", "Aciertos", "Esta temporada", "La anterior"]);
    expect(ranking).toHaveBeenLastCalledWith("puntuacion", "actual");
    await userEvent.click(screen.getByRole("radio", { name: "Aciertos" }));
    expect(ranking).toHaveBeenLastCalledWith("aciertos", "actual");
    await userEvent.click(screen.getByRole("radio", { name: "El anterior" }));
    expect(ranking).toHaveBeenLastCalledWith("aciertos", "anterior");
  });

  it("aciertos: el «¿Qué es?» dice que al azar se acierta un 33 % y que hacen falta 90 decisiones de examen; tu fila, las que faltan", async () => {
    renderizar("/rankings", { cliente: { ranking: async (tipo: string) => datos(tipo === "aciertos" ? { tipo: "aciertos", periodo: "2026-10",
      cierra: "2026-11-01T00:00:00.000Z", filas: [], tu: { puesto: null, total: 3, cifra: null, motivo: "faltan_decisiones", falta: 90 } } : {}) } });
    await screen.findByRole("list");
    await userEvent.click(screen.getByRole("radio", { name: "Aciertos" }));
    expect(await screen.findByRole("status", { name: "Tu fila" })).toHaveTextContent("Te faltan 90 decisiones de examen para entrar");
    const ayuda = screen.getByText(/Al azar se acierta un 33\s%/);
    expect(ayuda).toHaveTextContent(/90 decisiones de examen/);
    expect(ayuda).toHaveTextContent(/un 50\s% es muy bueno/);
    // el mes que cuenta es el del cierre, no el de la respuesta (un examen empezado el 31 y acabado el 1 va al mes nuevo)
    expect(ayuda).toHaveTextContent("Cada decisión cuenta en el mes en que terminas el examen o en que cierra el torneo.");
  });

  it("puntuación: sin ningún examen tu fila lo pide; calibrando, dice los setups de examen que faltan (Review Focus 1)", async () => {
    const sinExamen = renderizar("/rankings", { cliente: { ranking: async () => datos({ tu: { puesto: null, total: 40, cifra: null, motivo: "calibrando", falta: 20 } }) } });
    expect(await screen.findByRole("status", { name: "Tu fila" })).toHaveTextContent("Haz tu primer examen para entrar");
    sinExamen.unmount();
    renderizar("/rankings", { cliente: { ranking: async () => datos({ tu: { puesto: null, total: 40, cifra: 1540, motivo: "calibrando", falta: 13 } }) } });
    expect(await screen.findByRole("status", { name: "Tu fila" })).toHaveTextContent("Calibrando: te faltan 13 setups de examen");
  });

  it("puntuación: tu fila lleva la barra hacia la siguiente división (1719 es el corte de Avanzado II); en otra pestaña, no (DESIGN.md, fase 1b)", async () => {
    renderizar("/rankings", { cliente: { ranking: async () => datos({}), rango: async () => rangoYo({ siguiente: 1719 }) } });   // la API lo redondea arriba
    const fila = await screen.findByRole("status", { name: "Tu fila" });
    const barra = await within(fila).findByRole("progressbar", { name: /^Hacia Avanzado\sII$/ });
    expect(barra).toHaveAttribute("aria-valuenow", "58");   // faltan 35 de los ≈84 puntos de una división
    expect(fila).toHaveTextContent(/Te faltan 35\spuntos para Avanzado\sII/);
    await userEvent.click(screen.getByRole("radio", { name: "Aciertos" }));
    await screen.findByRole("status", { name: "Tu fila" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("en una temporada cerrada sin los mínimos, tu fila dice «No clasificado» con lo que llevabas", async () => {
    renderizar("/rankings", { cliente: { ranking: async (tipo: string) => datos(tipo === "torneo" ? { tipo: "torneo", periodo: "2026-T4",
      cierra: "2026-09-01T00:00:00.000Z", filas: [], tu: { puesto: null, total: 0, cifra: 2, motivo: "no_clasificado", pct: 2, caida: 0, dias: 12, setups: 49 } } : {}) } });
    await screen.findByRole("list");
    await userEvent.click(screen.getByRole("radio", { name: "Competitivo" }));
    expect(await screen.findByRole("status", { name: "Tu fila" })).toHaveTextContent("No clasificado: llevabas 49 setups en 12 días (hacían falta 50 en 10)");
  });

  it("tu fila dice el puesto que tendrías sin apodo, con el botón que abre la ventanita de Rankings; al guardarlo, ya sales (arreglo 7)", async () => {
    sessionStorage.setItem("apodo-ofrecido", "1");   // ya ofrecida en esta visita: sale con el botón de tu fila
    onTestFinished(() => sessionStorage.clear());
    let apodo: string | null = null;   // como el servidor: sin apodo, tu fila dice el puesto que tendrías
    renderizar("/rankings", { cliente: {
      ranking: async () => datos(apodo ? {} : { tu: { puesto: 12, total: 40, cifra: 1600, motivo: "sin_apodo" } }),
      privacidad: async () => ({ apodo, proximoCambio: null, oculto: false, publica: false }), apodoLibre: async () => ({ libre: true }),
      cambiarApodo: async (nuevo: string) => {
        apodo = nuevo;
        return { apodo: nuevo, proximoCambio: "2099-11-24T10:00:00.000Z" };
      },
    } });
    const fila = await screen.findByRole("status", { name: "Tu fila" });
    expect(fila).toHaveTextContent("Estarías el 12.º");
    const boton = within(fila).getByRole("button", { name: "Elige un apodo para aparecer" });
    await userEvent.click(boton);
    expect(await screen.findByRole("dialog", { name: "Elige un apodo para los rankings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    await waitFor(() => expect(boton).toHaveFocus());   // al cerrarla, el foco vuelve a tu fila
    await userEvent.click(boton);
    const dialogo = await screen.findByRole("dialog", { name: "Elige un apodo para los rankings" });
    await userEvent.type(await within(dialogo).findByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
    expect(await screen.findByText("Eres el 347.º de 2130")).toBeInTheDocument();   // la lista, pedida otra vez
    expect(screen.queryByRole("button", { name: "Elige un apodo para aparecer" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sin apodo, aún calibrando, ofrece elegirlo la primera vez y deja el botón en tu fila", async () => {
    sessionStorage.clear();
    const privacidad = async () => ({ apodo: null, proximoCambio: null, oculto: false, publica: false });
    renderizar("/rankings", { cliente: { privacidad, ranking: async () => datos({ tu: { puesto: null, total: 40, cifra: null, motivo: "calibrando", falta: 20 } }) } });
    expect(await screen.findByRole("dialog", { name: "Elige un apodo para los rankings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(within(screen.getByRole("status", { name: "Tu fila" })).getByRole("button", { name: "Elige un apodo para aparecer" })).toBeInTheDocument();
  });

  it("en el competitivo, los puntos y de dónde salen; vacío, su texto; y si falla, el error con reintento", async () => {
    const ranking = vi.fn()
      .mockResolvedValueOnce(datos())
      .mockResolvedValueOnce(datos({ tipo: "torneo", periodo: "2026-T6", cierra: new Date(Date.now() + 30 * DIA_MS).toISOString(),   // aún abierta
        filas: [{ puesto: 1, apodo: "Pepe_Trader", cifra: 11, pct: 12, caida: 2, dias: 12, setups: 8, estado: "en_curso" }],
        tu: { puesto: 2, total: 2, cifra: 3.4, motivo: null, pct: 4.2, caida: 1.6, dias: 4, setups: 60 } }))
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValueOnce(datos({ filas: [] }));
    renderizar("/rankings", { cliente: { ranking } });
    await screen.findByRole("list");
    await userEvent.click(screen.getByRole("radio", { name: "Competitivo" }));
    const fila = within(await screen.findByRole("list", { name: "Competitivo" })).getByRole("listitem");
    expect(fila).toHaveTextContent(/\+11,00\spts/);
    expect(fila).toHaveTextContent(/\+12,00\s% · caída 2,00\s% · 12 días · 8\/50 setups/);
    const tu = screen.getByRole("status", { name: "Tu fila" });
    expect(tu).toHaveTextContent("Eres el 2.º de 2");
    expect(tu).toHaveTextContent(/Para clasificar: 4\/10 días · 60 setups/);
    expect(screen.getByText(/rentabilidad menos la mitad de tu peor caída/)).toBeInTheDocument();   // el «¿Qué es?»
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
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Inicio", "Entrenar", "Competir", "Rankings", "Perfil"]);
  });
});

describe("temporadas (spec del hito 9, §5.6)", () => {
  it("«Tu rango» enseña la temporada, cuánto le queda, el mejor rango y las insignias de las anteriores", async () => {
    const cierra = new Date(Date.now() + 23 * DIA_MS - 3_600_000).toISOString();
    renderizar("/rango", { cliente: { rango: async () => rangoYo({
      temporada: { clave: "2026-T6", cierra }, mejor: { rango: "avanzado", division: 2 },
      insignias: [{ temporada: "2026-T5", rango: "experto", division: 2, leyenda: false }, { temporada: "2026-T4", rango: "maestro", division: 1, leyenda: true }],
    }) } });
    expect(await screen.findByText(`Temporada ${nombreTemporada("2026-T6")} · acaba en 23 días`)).toBeInTheDocument();
    expect(screen.getByText(/^Mejor de la temporada: Avanzado\sII$/)).toBeInTheDocument();
    const insignias = within(screen.getByRole("list", { name: "Tus temporadas" })).getAllByRole("listitem");
    // lo que se lee: sin la copia oculta del brillo de Leyenda
    const leido = (l: HTMLElement) => { const c = l.cloneNode(true) as HTMLElement; c.querySelectorAll("[aria-hidden=true]").forEach((e) => e.remove()); return c.textContent; };
    expect(insignias.map(leido)).toEqual([
      `Temporada ${nombreTemporada("2026-T5")}${nombreDivision("experto", 2)}`, `Temporada ${nombreTemporada("2026-T4")}Leyenda`,
    ]);
  });
  it("sin temporadas anteriores ni mejor rango, «Tu rango» no enseña esas líneas", async () => {
    renderizar("/rango", { cliente: { rango: async () => rangoYo() } });
    expect(await screen.findByText(/^Temporada .* · acaba/)).toBeInTheDocument();
    expect(screen.queryByText(/Mejor de la temporada/)).toBeNull();
    expect(screen.queryByRole("list", { name: "Tus temporadas" })).toBeNull();
  });
  it("Rankings › Puntuación tiene la temporada actual y la anterior", async () => {
    const ranking = vi.fn(async (_tipo: string, periodo: string) => ({
      tipo: "puntuacion" as const, periodo: periodo === "actual" ? "2026-T6" : "2026-T5", cierra: "2027-01-01T00:00:00.000Z",
      filas: [], tu: { puesto: null, total: 0, cifra: null, motivo: "sin_participar" as const },
    }));
    renderizar("/rankings", { cliente: { ranking } });
    await userEvent.click(await screen.findByRole("radio", { name: "La anterior" }));
    expect(ranking).toHaveBeenLastCalledWith("puntuacion", "anterior");
  });
  it("el aviso de nueva temporada sale una sola vez, con el rango de partida y la insignia ganada; la primera vez que se abre no sale", () => {
    const guardado = new Map<string, string>();
    const almacen = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) };
    const avisar = vi.fn();
    const enT5 = rangoYo({ temporada: { clave: "2026-T5", cierra: "2026-11-01T00:00:00.000Z" } });
    avisarNuevaTemporada(enT5, avisar, almacen);   // la primera vez: solo se apunta
    expect(avisar).not.toHaveBeenCalled();
    const enT6 = rangoYo({ rango: "avanzado", division: 1, insignias: [{ temporada: "2026-T5", rango: "experto", division: 2, leyenda: false }] });
    avisarNuevaTemporada(enT6, avisar, almacen);
    expect(avisar).toHaveBeenCalledWith(
      `Nueva temporada: empiezas en ${nombreDivision("avanzado", 1)} · Tu insignia de ${nombreTemporada("2026-T5")}: ${nombreDivision("experto", 2)}`, "neutro");
    avisarNuevaTemporada(enT6, avisar, almacen);
    expect(avisar).toHaveBeenCalledTimes(1);
  });
  it("sin insignia de la temporada anterior, el aviso solo dice el rango de partida; calibrando, no hay aviso", () => {
    const guardado = new Map([["temporada-vista", "2026-T5"]]);
    const almacen = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) };
    const avisar = vi.fn();
    avisarNuevaTemporada(rangoYo({ rango: "intermedio", division: 1 }), avisar, almacen);
    expect(avisar).toHaveBeenCalledWith(`Nueva temporada: empiezas en ${nombreDivision("intermedio", 1)}`, "neutro");
    guardado.set("temporada-vista", "2026-T5");
    avisar.mockClear();
    avisarNuevaTemporada(rangoYo({ calibrando: 7 }), avisar, almacen);
    expect(avisar).not.toHaveBeenCalled();
  });
});
