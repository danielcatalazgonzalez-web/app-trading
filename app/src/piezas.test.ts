import { describe, expect, it, vi } from "vitest";
import principal from "./main.tsx?raw";
import { recargarSiFaltaPieza } from "./piezas";

/** Una ventana de mentira: sus eventos, su sessionStorage y un `reload` que solo se cuenta. */
function ventanaDePrueba() {
  const eventos = new EventTarget();
  const guardado = new Map<string, string>();
  const reload = vi.fn();
  const ventana = {
    addEventListener: eventos.addEventListener.bind(eventos),
    sessionStorage: { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) },
    location: { reload },
  } as unknown as Window;
  const falla = () => {
    const e = new Event("vite:preloadError", { cancelable: true });
    eventos.dispatchEvent(e);
    return e;
  };
  return { ventana, reload, falla };
}

// revisión final de la auditoría del 2026-11-04: con las pantallas por partes (§3.3.5), una pieza que ya no existe tras
// publicar una versión nueva sacaba la pantalla de error de React Router, en inglés
describe("una pieza de la app que ya no existe", () => {
  it("recarga para traer la versión nueva sin que salga el error; si vuelve a fallar en menos de un minuto, no insiste", () => {
    const { ventana, reload, falla } = ventanaDePrueba();
    let ahora = 1_000_000;
    recargarSiFaltaPieza(ventana, () => ahora);
    expect(falla().defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    ahora += 5_000;
    expect(falla().defaultPrevented).toBe(false);   // recargar otra vez no lo arreglaría: que salga el error
    expect(reload).toHaveBeenCalledTimes(1);
    ahora += 60_000;
    expect(falla().defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("la app lo pone en marcha al arrancar", () => {
    expect(principal).toMatch(/^recargarSiFaltaPieza\(\);$/m);
  });
});
