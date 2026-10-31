import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// En las pruebas, las animaciones de Motion terminan al instante.
MotionGlobalConfig.skipAnimations = true;

/**
 * jsdom no trae matchMedia: por defecto, pantalla de ordenador, modo claro y animaciones del sistema activadas. En el
 * móvil, la pantalla es estrecha y el puntero, táctil.
 */
export function simularPantalla({ movil = false, oscuro = false, sinAnimaciones = false } = {}) {
  window.matchMedia = ((consulta: string) => ({
    matches: ((consulta.includes("max-width") || consulta.includes("pointer: coarse")) && movil) || (consulta.includes("dark") && oscuro)
      || (consulta.includes("reduced-motion") && sinAnimaciones),
    media: consulta, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}
simularPantalla();
// jsdom no desplaza la página (y avisa de que no lo implementa): las pantallas que vuelven arriba lo piden igual.
window.scrollTo = (() => {}) as typeof window.scrollTo;
// Ni tiene lienzo: getContext da null, como jsdom, pero sin avisar (el resumen dibuja la tarjeta al llegar).
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
afterEach(() => simularPantalla());

// El módulo virtual de vite-plugin-pwa no existe en las pruebas: sin versión nueva que ofrecer.
vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], offlineReady: [false, () => {}], updateServiceWorker: async () => {} }),
}));
