import type { SetupAntes } from "@app/nucleo";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ProveedorPreferencias } from "../contexto/Preferencias";
import { ContextoRegistro } from "../cuenta/registro-contexto";
import { simularPantalla } from "../test/preparar";
import type { PropsGrafico } from "./Grafico";
import { MenuIndicadores } from "./MenuIndicadores";
import { COLORES_GRAFICO } from "./temas";
import { PanelGraficos, altoGraficoAncho, altoGraficoMovil } from "./PanelGraficos";

const { recibidos } = vi.hoisted(() => ({ recibidos: [] as PropsGrafico[] }));
vi.mock("./Grafico", () => ({
  Grafico: (p: PropsGrafico) => {
    recibidos.push(p);
    return <div data-testid="grafico">{p.temporalidad}</div>;
  },
}));

const vela = (s: number, v = 0) => [s, 1, 2, 0, 1, v] as [number, number, number, number, number, number];
const antes = (volumen = 0) => ({
  id: "setup1", nombre: "Oro", estilo: "intradia", unidad: "$", decimales: 2, dia_semana: 0, hora_utc: "10:00",
  direccion: "compra", stop: 2, objetivo: 3,
  velas: { M1: [vela(-60, volumen)], M15: [vela(-900)], H1: [vela(-3600)], M5: [vela(-300)] },
}) as unknown as SetupAntes;

const ultimos = () => recibidos.slice(-3);

describe("chips de los indicadores", () => {
  const emas = [{ tipo: "ema", periodo: 21 }, { tipo: "ema", periodo: 50 }, { tipo: "ema", periodo: 200 }] as const;
  const puntos = (nombre: string) =>
    [...screen.getByRole("button", { name: `Quitar ${nombre}` }).parentElement!.querySelectorAll<HTMLElement>("[data-punto]")].map((p) => p.style.backgroundColor);
  const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

  it("las 3 EMAs de la estrategia son un chip «EMA 21 · 50 · 200» con un punto del color de cada línea y una sola ×", async () => {
    const onQuitar = vi.fn();
    render(<ProveedorPreferencias>
      <MenuIndicadores activos={[...emas, { tipo: "rsi", periodo: 14 }]} conjunto={emas} onQuitar={onQuitar} onAnadir={() => {}} />
    </ProveedorPreferencias>);
    const grupo = screen.getByRole("group", { name: "Indicadores" });
    expect(within(grupo).getAllByRole("button", { name: /^Quitar / }).map((b) => b.getAttribute("aria-label"))).toEqual(["Quitar EMA 21 · 50 · 200", "Quitar RSI 14"]);
    const { lineas } = COLORES_GRAFICO.oscuro;   // la app, en oscuro por defecto
    expect(puntos("EMA 21 · 50 · 200")).toEqual([rgb(lineas[0]), rgb(lineas[1]), rgb(lineas[2])]);
    expect(puntos("RSI 14")).toEqual([rgb(lineas[3])]);
    await userEvent.click(screen.getByRole("button", { name: "Quitar EMA 21 · 50 · 200" }));
    expect(onQuitar).toHaveBeenCalledWith([...emas]);
  });

  it("los colores son los que le dan (fijos aunque se quite algo); el volumen, del color de sus velas, sin punto", () => {
    render(<ProveedorPreferencias>
      <MenuIndicadores activos={[{ tipo: "rsi", periodo: 14 }, { tipo: "volumen" }]} tonos={{ "rsi-14": [3], volumen: [] }} onQuitar={() => {}} onAnadir={() => {}} />
    </ProveedorPreferencias>);
    expect(puntos("RSI 14")).toEqual([rgb(COLORES_GRAFICO.oscuro.lineas[3])]);
    expect(puntos("Volumen")).toEqual([]);
  });
});

describe("panel de tres gráficos", () => {
  it("intradía: M1 grande con M15 y H1; cambiar la pestaña se recuerda", async () => {
    recibidos.length = 0;
    render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={[{ tipo: "ema", periodo: 9 }]} /></ProveedorPreferencias>);
    expect(ultimos().map((p) => p.temporalidad)).toEqual(["M1", "M15", "H1"]);
    await userEvent.click(screen.getByRole("group", { name: "Temporalidad del gráfico 1" }).querySelector("button:nth-child(2)")!);
    expect(ultimos()[0].temporalidad).toBe("M5");
    expect(JSON.parse(localStorage.getItem("preferencias")!).graficos.intradia[0]).toBe("M5");
  });

  it("los pequeños solo llevan los indicadores sobre el precio; sin volumen no hay panel de volumen", () => {
    recibidos.length = 0;
    render(<ProveedorPreferencias><PanelGraficos antes={antes(0)} nivel={1} resultado={null} lado={null} animar={false} saltar={0}
      indicadores={[{ tipo: "ema", periodo: 9 }, { tipo: "rsi", periodo: 14 }, { tipo: "volumen" }]} /></ProveedorPreferencias>);
    const [grande, pequeno] = ultimos();
    expect(grande.indicadores.map((i) => i.tipo)).toEqual(["ema", "rsi"]);
    expect(pequeno.indicadores.map((i) => i.tipo)).toEqual(["ema"]);
    expect(grande.despues).toBeNull();
  });

  it("los tres gráficos pintan cada indicador del mismo color: el que le dan o, si no, por su orden en la lista", () => {
    recibidos.length = 0;
    const indicadores = [{ tipo: "rsi", periodo: 14 }, { tipo: "ema", periodo: 9 }] as const;
    const { unmount } = render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0}
      indicadores={[...indicadores]} /></ProveedorPreferencias>);
    for (const p of ultimos()) expect(p.tonos).toEqual({ "rsi-14": [0], "ema-9": [1] });
    unmount();
    render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0}
      indicadores={[...indicadores]} tonos={{ "rsi-14": [2], "ema-9": [3] }} /></ProveedorPreferencias>);
    for (const p of ultimos()) expect(p.tonos).toEqual({ "rsi-14": [2], "ema-9": [3] });
  });

  it("la cuadrícula va quitada salvo que se active en Ajustes", () => {
    recibidos.length = 0;
    const { unmount } = render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={[]} /></ProveedorPreferencias>);
    expect(ultimos().map((p) => p.cuadricula)).toEqual([false, false, false]);
    unmount();
    localStorage.setItem("preferencias", JSON.stringify({ cuadricula: true }));
    render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={[]} /></ProveedorPreferencias>);
    expect(ultimos().map((p) => p.cuadricula)).toEqual([true, true, true]);
  });

  it("en el móvil, como mucho un panel de indicador en el gráfico grande (el último añadido)", () => {
    simularPantalla({ movil: true });
    recibidos.length = 0;
    render(<ProveedorPreferencias><PanelGraficos antes={antes(5)} nivel={1} resultado={null} lado={null} animar={false} saltar={0}
      indicadores={[{ tipo: "rsi", periodo: 14 }, { tipo: "macd", rapida: 12, lenta: 26, senal: 9 }]} /></ProveedorPreferencias>);
    expect(recibidos.at(-1)!.indicadores.map((i) => i.tipo)).toEqual(["macd"]);
  });

  it("en el móvil, un solo gráfico (el grande), con el alto que queda libre hasta la barra de abajo y las líneas sin nombre", () => {
    simularPantalla({ movil: true });
    Object.defineProperty(window, "innerHeight", { value: 852, configurable: true });
    const medir = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 300 } as DOMRect);
    recibidos.length = 0;
    render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={[]} /></ProveedorPreferencias>);
    expect(screen.getAllByTestId("grafico")).toHaveLength(1);
    expect(recibidos.at(-1)).toMatchObject({ temporalidad: "M1", titulos: false, alto: altoGraficoMovil(852, 300, 0) });
    expect(screen.getAllByText("$")).toHaveLength(1);   // la unidad, una vez junto a las pestañas
    medir.mockRestore();
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
  });

  it("alto del gráfico en el móvil: la pantalla menos lo de arriba, el marco de pestañas y la barra de abajo; entre 260 y 440", () => {
    expect(altoGraficoMovil(852, 300, 72)).toBe(852 - 300 - 48 - 72 - 16);
    expect(altoGraficoMovil(667, 300, 72)).toBe(260);
    expect(altoGraficoMovil(1300, 200, 72)).toBe(440);
  });

  it("alto del gráfico grande en el ordenador: la misma cuenta, entre 260 y 420, el de antes, que en pantallas altas no cambia (arreglo 5)", () => {
    expect(altoGraficoAncho(800, 363, 88)).toBe(285);   // un portátil de 1280×800: 800 − 363 − 48 − 88 − 16
    expect(altoGraficoAncho(1080, 363, 88)).toBe(420);
    expect(altoGraficoAncho(600, 363, 88)).toBe(260);
  });

  /** El alto de los tres gráficos en una ventana de 800, con el panel desde la altura 363 y una barra de abajo de 88 (jsdom no mide). */
  function altosConBarra(posicion: "fixed" | "sticky") {
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    const medir = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 363 } as DOMRect);
    const altoBarra = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(88);
    onTestFinished(() => {
      medir.mockRestore();
      altoBarra.mockRestore();
      Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
    });
    recibidos.length = 0;
    render(<ProveedorPreferencias>
      <PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={[]} />
      <div data-barra-abajo="" style={{ position: posicion }} />
    </ProveedorPreferencias>);
    return ultimos().map((p) => p.alto);
  }

  it("en el ordenador, el grande se queda lo que deja libre la barra fija de abajo (con 420, en un portátil la tapaba); los pequeños, 240 (arreglo 5)", () => {
    expect(altosConBarra("fixed")).toEqual([285, 240, 240]);   // 800 − 363 − 48 − 88 − 16
  });

  it("en el fondeo, en pantallas anchas, el panel de riesgo va al lado del gráfico (sticky, no fijo abajo): no le quita alto (arreglo 5)", () => {
    expect(altosConBarra("sticky")).toEqual([373, 240, 240]);   // 800 − 363 − 48 − 16
  });

  it("en el ordenador, los tres gráficos, con la unidad en cada uno y nombre en las líneas", () => {
    recibidos.length = 0;
    render(<ProveedorPreferencias><PanelGraficos antes={antes()} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={[]} /></ProveedorPreferencias>);
    expect(screen.getAllByTestId("grafico")).toHaveLength(3);
    expect(ultimos().map((p) => p.titulos)).toEqual([true, true, true]);
    expect(screen.getAllByText("$")).toHaveLength(3);
  });
});

describe("menú de indicadores", () => {
  const abrirMenu = async () => userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
  const fila = async (nombre: string) => screen.findByRole("group", { name: nombre });
  const escribir = async (etiqueta: string, valor: string) => {
    const campo = screen.getByLabelText(etiqueta);
    await userEvent.clear(campo);
    await userEvent.type(campo, valor);
  };

  it("con cuenta: cada indicador con sus períodos habituales y «Otro»; EMA 50 se pone de un toque", async () => {
    const onAnadir = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={onAnadir} /></ProveedorPreferencias>);
    await abrirMenu();
    const ema = await fila("EMA");
    expect(within(ema).getAllByRole("button").map((b) => b.textContent)).toEqual(["9", "20", "50", "100", "200", "Otro"]);
    expect(within(await fila("MACD")).getAllByRole("button").map((b) => b.textContent)).toEqual(["12-26-9", "Otro"]);   // como en su chip: «MACD 12-26-9»
    await userEvent.click(within(ema).getByRole("button", { name: "EMA 50" }));
    expect(onAnadir).toHaveBeenCalledWith({ tipo: "ema", periodo: 50 });
  });

  it("con cuenta: «Otro» deja poner cualquier período (EMA 13) y avisa de lo que no vale", async () => {
    const onAnadir = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[{ tipo: "ema", periodo: 50 }]} onQuitar={() => {}} onAnadir={onAnadir} /></ProveedorPreferencias>);
    await abrirMenu();
    await userEvent.click(await screen.findByRole("button", { name: "Otro período de EMA" }));
    await escribir("Período", "1");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Período: un número entero de 2 a 500");
    await escribir("Período", "50");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Ya lo tienes puesto");
    await escribir("Período", "13");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(onAnadir).toHaveBeenCalledTimes(1);
    expect(onAnadir).toHaveBeenCalledWith({ tipo: "ema", periodo: 13 });
    expect(screen.queryByLabelText("Período")).not.toBeInTheDocument();   // puesto, el formulario se cierra
  });

  it("con cuenta: MACD y Bollinger, con todos sus parámetros", async () => {
    const onAnadir = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={onAnadir} /></ProveedorPreferencias>);
    await abrirMenu();
    await userEvent.click(await screen.findByRole("button", { name: "Otro período de MACD" }));
    await escribir("Rápida", "30");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("La rápida tiene que ser menor que la lenta");
    await escribir("Rápida", "8");
    await escribir("Lenta", "21");
    await escribir("Señal", "5");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(onAnadir).toHaveBeenLastCalledWith({ tipo: "macd", rapida: 8, lenta: 21, senal: 5 });
    await userEvent.click(screen.getByRole("button", { name: "Otro período de Bollinger" }));
    await escribir("Desviaciones", "2,5");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(onAnadir).toHaveBeenLastCalledWith({ tipo: "bollinger", periodo: 20, desviaciones: 2.5 });
  });

  it("los puestos salen pulsados en su fila, también los de otro período (la EMA 21 de una estrategia), y se quitan desde ahí", async () => {
    const onQuitar = vi.fn();
    render(<ProveedorPreferencias>
      <MenuIndicadores activos={[{ tipo: "ema", periodo: 21 }, { tipo: "ema", periodo: 50 }]} onQuitar={onQuitar} onAnadir={() => {}} />
    </ProveedorPreferencias>);
    await abrirMenu();
    const ema = await fila("EMA");
    expect(within(ema).getAllByRole("button").map((b) => b.textContent)).toEqual(["9", "20", "21", "50", "100", "200", "Otro"]);
    expect(within(ema).getByRole("button", { name: "EMA 21" })).toHaveAttribute("aria-pressed", "true");
    expect(within(ema).getByRole("button", { name: "EMA 50" })).toHaveAttribute("aria-pressed", "true");
    expect(within(ema).getByRole("button", { name: "EMA 20" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(within(ema).getByRole("button", { name: "EMA 21" }));
    expect(onQuitar).toHaveBeenCalledWith([{ tipo: "ema", periodo: 21 }]);
  });

  it("invitado: el período por defecto se elige; los demás y «Otro» se ven con candado y abren el registro", async () => {
    const onAnadir = vi.fn();
    const abrir = vi.fn();
    render(<ContextoRegistro.Provider value={{ abrir }}><ProveedorPreferencias>
      <MenuIndicadores invitado activos={[{ tipo: "ema", periodo: 21 }]} onQuitar={() => {}} onAnadir={onAnadir} />
    </ProveedorPreferencias></ContextoRegistro.Provider>);
    await abrirMenu();
    const ema = await fila("EMA");
    const veinte = within(ema).getByRole("button", { name: "EMA 20" });
    expect(veinte).not.toHaveAccessibleDescription(/Regístrate/);
    expect(within(ema).getByRole("button", { name: "EMA 21" })).not.toHaveAccessibleDescription(/Regístrate/);   // la puesta se puede quitar
    const cincuenta = within(ema).getByRole("button", { name: "EMA 50" });
    expect(cincuenta).toHaveAccessibleDescription("Regístrate gratis para desbloquear");
    await userEvent.click(cincuenta);
    expect(abrir).toHaveBeenCalledWith("crear", "Regístrate gratis para elegir el período");
    expect(onAnadir).not.toHaveBeenCalled();
    const otro = within(ema).getByRole("button", { name: "Otro período de EMA" });
    expect(otro).toHaveAccessibleDescription("Regístrate gratis para desbloquear");
    await userEvent.click(otro);
    expect(screen.queryByLabelText("Período")).not.toBeInTheDocument();
    await userEvent.click(veinte);
    expect(onAnadir).toHaveBeenCalledWith({ tipo: "ema", periodo: 20 });
  });

  it("invitado: «+ Indicador» abre el menú con la nota de un solo indicador y «Crea tu cuenta gratis»", async () => {
    const onAnadir = vi.fn();
    const abrir = vi.fn();
    render(<ContextoRegistro.Provider value={{ abrir }}><ProveedorPreferencias>
      <MenuIndicadores invitado activos={[]} onQuitar={() => {}} onAnadir={onAnadir} />
    </ProveedorPreferencias></ContextoRegistro.Provider>);
    const boton = screen.getByRole("button", { name: "+ Indicador" });
    expect(boton).not.toHaveAccessibleDescription(/Regístrate gratis/);
    await userEvent.click(boton);
    expect(await screen.findByText("Como invitado ves 1 indicador en cada setup: el de su estrategia o el que elijas para ese setup. Regístrate gratis para elegir el período, combinar varios y que se queden.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "RSI 14" }));
    expect(onAnadir).toHaveBeenCalledWith({ tipo: "rsi", periodo: 14 });
    await userEvent.click(screen.getByRole("button", { name: "Crea tu cuenta gratis" }));
    expect(abrir).toHaveBeenCalledWith("crear", "Regístrate gratis para combinar varios indicadores");
  });

  it("por grupos, en el orden de la tabla, con su nombre encima", async () => {
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    expect((await screen.findAllByRole("heading", { level: 3 })).map((h) => h.textContent)).toEqual([
      "Medias", "Bandas y canales", "Tendencia", "Osciladores", "Volatilidad", "Volumen", "Niveles",
    ]);
    expect(within(screen.getByRole("region", { name: "Tendencia" })).getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual([
      "Parabolic SAR", "Supertrend", "ADX/DMI",
    ]);
  });

  it("el buscador filtra por nombre y alias, sin tildes ni mayúsculas", async () => {
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    const buscar = await screen.findByRole("searchbox", { name: "Buscar indicador" });
    const filas = () => screen.queryAllByRole("group").map((g) => g.getAttribute("aria-label")).filter((n) => n !== "Indicadores");
    await userEvent.type(buscar, "ESTOCASTICO");
    expect(filas()).toEqual(["Estocástico", "Stoch RSI"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Osciladores"]);
    await userEvent.clear(buscar);
    await userEvent.type(buscar, "psar");
    expect(filas()).toEqual(["Parabolic SAR"]);
    await userEvent.clear(buscar);
    await userEvent.type(buscar, "pivot");
    expect(filas()).toEqual(["Puntos pivote"]);
    await userEvent.clear(buscar);
    await userEvent.type(buscar, "zzz");
    expect(filas()).toEqual([]);
    expect(screen.getByText("Ningún indicador se llama así.")).toBeInTheDocument();
    await userEvent.clear(buscar);
    expect(filas()).toHaveLength(18);
  });

  it("buscar por el grupo da sus indicadores («osc», los osciladores); el aviso del volumen, solo con su fila a la vista", async () => {
    render(<ProveedorPreferencias><MenuIndicadores sinVolumen activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    expect(await screen.findByText("Este activo no trae datos de volumen.")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar indicador" }), "osc");
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label")).filter((n) => n !== "Indicadores")).toEqual([
      "RSI", "Estocástico", "Stoch RSI", "MACD", "CCI",
    ]);
    expect(screen.queryByText("Este activo no trae datos de volumen.")).not.toBeInTheDocument();
  });

  it("el buscador se queda fijo arriba al desplazar la lista (spec del hito 4, §9: «siempre visible»)", async () => {
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    expect((await screen.findByRole("searchbox", { name: "Buscar indicador" })).parentElement).toHaveClass("sticky", "-top-4");
  });

  it("abrir el menú no enfoca el buscador (en el móvil sacaría el teclado)", async () => {
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    expect(await screen.findByRole("searchbox", { name: "Buscar indicador" })).not.toHaveFocus();
  });

  it("con cuenta: Estocástico 14-3-3 de un toque y «Otro» con sus tres campos", async () => {
    const onAnadir = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={onAnadir} /></ProveedorPreferencias>);
    await abrirMenu();
    const est = await fila("Estocástico");
    expect(within(est).getAllByRole("button").map((b) => b.textContent)).toEqual(["14-1-3", "14-3-3", "Otro"]);
    await userEvent.click(within(est).getByRole("button", { name: "Estocástico 14-3-3" }));
    expect(onAnadir).toHaveBeenLastCalledWith({ tipo: "estocastico", periodo: 14, suavizadoK: 3, periodoD: 3 });
    await userEvent.click(within(est).getByRole("button", { name: "Otro período de Estocástico" }));
    expect(within(est).getAllByRole("textbox").map((c) => c.closest("label")?.textContent?.trim())).toEqual(["Período", "Suavizado de %K", "%D"]);
  });

  it("SAR: «Otro» admite 0,015 y avisa del inicio mayor que el máximo", async () => {
    const onAnadir = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={onAnadir} /></ProveedorPreferencias>);
    await abrirMenu();
    await userEvent.click(await screen.findByRole("button", { name: "Otro período de Parabolic SAR" }));
    await escribir("Inicio", "0,3");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("El inicio no puede ser mayor que el máximo");
    await escribir("Inicio", "0,015");
    await userEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(onAnadir).toHaveBeenLastCalledWith({ tipo: "sar", inicio: 0.015, paso: 0.02, maximo: 0.2 });
  });

  it("invitado: Pivotes se elige; Estocástico 14-3-3 y «Otro», con candado", async () => {
    const onAnadir = vi.fn();
    render(<ContextoRegistro.Provider value={{ abrir: vi.fn() }}><ProveedorPreferencias>
      <MenuIndicadores invitado activos={[]} onQuitar={() => {}} onAnadir={onAnadir} />
    </ProveedorPreferencias></ContextoRegistro.Provider>);
    await abrirMenu();
    const pivotes = within(await fila("Puntos pivote")).getByRole("button", { name: "Pivotes" });
    expect(pivotes).toHaveTextContent("Mostrar");
    expect(pivotes).not.toHaveAccessibleDescription(/Regístrate/);
    await userEvent.click(pivotes);
    expect(onAnadir).toHaveBeenCalledWith({ tipo: "pivotes" });
    const est = await fila("Estocástico");
    expect(within(est).getByRole("button", { name: "Estocástico 14-1-3" })).not.toHaveAccessibleDescription(/Regístrate/);
    expect(within(est).getByRole("button", { name: "Estocástico 14-3-3" })).toHaveAccessibleDescription("Regístrate gratis para desbloquear");
    expect(within(est).getByRole("button", { name: "Otro período de Estocástico" })).toHaveAccessibleDescription("Regístrate gratis para desbloquear");
  });

  it("los niveles dicen que en D1 no se dibujan", async () => {
    render(<ProveedorPreferencias><MenuIndicadores activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    expect(within(await screen.findByRole("region", { name: "Niveles" })).getByText("En D1 no se dibujan.")).toBeInTheDocument();
  });

  it("buscar no quita los chips de los puestos, que se siguen quitando", async () => {
    const onQuitar = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[{ tipo: "ema", periodo: 20 }]} onQuitar={onQuitar} onAnadir={() => {}} /></ProveedorPreferencias>);
    await abrirMenu();
    await userEvent.type(await screen.findByRole("searchbox", { name: "Buscar indicador" }), "stoch");
    expect(screen.queryByRole("group", { name: "EMA" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Quitar EMA 20" }));
    expect(onQuitar).toHaveBeenCalledWith([{ tipo: "ema", periodo: 20 }]);
  });

  it("sin datos de volumen en el activo: «Volumen» desactivado, con el motivo", async () => {
    render(<ProveedorPreferencias><MenuIndicadores sinVolumen activos={[]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    const volumen = await screen.findByRole("button", { name: "Volumen" });
    expect(volumen).toBeDisabled();
    expect(volumen).toHaveAccessibleDescription("Este activo no trae datos de volumen.");
    expect(screen.getByRole("button", { name: "RSI 14" })).toBeEnabled();
  });

  it("«+ Indicador» va el primero de la fila (en el móvil la fila se desliza y no debe quedar fuera)", () => {
    render(<ProveedorPreferencias><MenuIndicadores activos={[{ tipo: "ema", periodo: 9 }, { tipo: "rsi", periodo: 14 }]} onQuitar={() => {}} onAnadir={() => {}} /></ProveedorPreferencias>);
    expect(within(screen.getByRole("group", { name: "Indicadores" })).getAllByRole("button")[0]).toHaveAccessibleName("+ Indicador");
  });

  it("muestra los activos, los quita y añade otros", async () => {
    const onQuitar = vi.fn();
    const onAnadir = vi.fn();
    render(<ProveedorPreferencias><MenuIndicadores activos={[{ tipo: "ema", periodo: 9 }]} onQuitar={onQuitar} onAnadir={onAnadir} /></ProveedorPreferencias>);
    await userEvent.click(screen.getByRole("button", { name: "Quitar EMA 9" }));
    expect(onQuitar).toHaveBeenCalledWith([{ tipo: "ema", periodo: 9 }]);
    await userEvent.click(screen.getByRole("button", { name: "+ Indicador" }));
    await userEvent.click(await screen.findByRole("button", { name: "RSI 14" }));
    expect(onAnadir).toHaveBeenCalledWith({ tipo: "rsi", periodo: 14 });
  });
});
