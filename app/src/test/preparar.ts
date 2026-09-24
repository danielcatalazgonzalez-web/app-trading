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

/** jsdom no trae matchMedia: por defecto, pantalla de ordenador y modo claro. */
export function simularPantalla({ movil = false, oscuro = false } = {}) {
  window.matchMedia = ((consulta: string) => ({
    matches: (consulta.includes("max-width") && movil) || (consulta.includes("dark") && oscuro),
    media: consulta, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}
simularPantalla();
afterEach(() => simularPantalla());

// El módulo virtual de vite-plugin-pwa no existe en las pruebas: sin versión nueva que ofrecer.
vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], offlineReady: [false, () => {}], updateServiceWorker: async () => {} }),
}));
