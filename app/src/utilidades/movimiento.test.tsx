import { act, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Latido } from "../componentes/Latido";
import { entrarEscalonado, useTrasRetraso } from "./movimiento";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("aviso que solo sale si algo tarda", () => {
  it("con el envío normal (unos 50 ms) no llega a salir; si tarda 1,5 s, sí; y se va en cuanto deja de tardar", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ activo }) => useTrasRetraso(activo, 1500), { initialProps: { activo: true } });
    act(() => vi.advanceTimersByTime(50));
    rerender({ activo: false });
    expect(result.current).toBe(false);
    rerender({ activo: true });
    act(() => vi.advanceTimersByTime(1499));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
    rerender({ activo: false });
    expect(result.current).toBe(false);
  });
});

describe("animaciones con la API del navegador", () => {
  it("las partes entran en orden de lectura, escalonadas; con menos animaciones, solo aparecen (sin subir)", () => {
    const hijos = [document.createElement("div"), document.createElement("div")];
    const llamadas = hijos.map(() => vi.fn((_f: Keyframe[], _o: KeyframeAnimationOptions) => ({}) as Animation));
    hijos.forEach((h, i) => { h.animate = llamadas[i] as unknown as typeof h.animate; });
    entrarEscalonado(hijos);
    expect(llamadas[0].mock.calls[0][0]).toEqual([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }]);
    expect(llamadas[1].mock.calls[0][1].delay).toBe(70);
    entrarEscalonado(hijos, { reducir: true });
    expect(llamadas[0].mock.calls[1][0]).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });

  it("sin la API (navegadores viejos), no rompe: todo se queda a la vista", () => {
    expect(() => entrarEscalonado([{} as Element])).not.toThrow();
  });

  it("el latido: rojo y con dos golpes si es malo; verde y uno si es bueno; más suave si no entraste", () => {
    const animar = vi.fn(() => ({ cancel() {} }) as unknown as Animation);
    HTMLElement.prototype.animate = animar;
    const { container, rerender } = render(<Latido senal={{ clave: "a", bueno: false, fuerte: true }} reducir={false} />);
    const capa = container.querySelector<HTMLElement>("[data-latido]")!;
    expect(capa.style.getPropertyValue("--latido")).toBe("var(--baja)");
    expect(capa.style.getPropertyValue("--fuerza")).toBe("1");
    expect((animar.mock.calls[0] as unknown[])[0]).toHaveLength(5);   // dos golpes, como un latido
    rerender(<Latido senal={{ clave: "b", bueno: true, fuerte: false }} reducir={false} />);
    expect(capa.style.getPropertyValue("--latido")).toBe("var(--sube)");
    expect(capa.style.getPropertyValue("--fuerza")).toBe("0.5");
    expect((animar.mock.calls[1] as unknown[])[0]).toHaveLength(3);   // un brillo
    expect(capa).toHaveAttribute("aria-hidden", "true");
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
  });
});
