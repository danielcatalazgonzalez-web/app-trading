import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * Capturas de antes y después de los arreglos 9 a 15 de la prueba en el navegador (docs/simulacion-en-navegador.md), y la
 * medida del 15 (los PUT de las preferencias al registrarse): solo las escenas `@capturas-9-a-15`
 * (e2e/capturas-9-a-15.spec.ts), en un móvil de 393×852 y en un portátil de 1280×800, con el tema de la app por defecto
 * (oscuro). Se lanza desde app/ con la fase:
 *   CAPTURAS_FASE=antes npx playwright test -c playwright.capturas-9-a-15.config.ts
 * No compila ni arranca nada: el servidor local tiene que estar ya en marcha en :8787 con la app que se quiera
 * fotografiar (el de base arrancaría el Worker de esta carpeta, sin el estado de la principal).
 */
const fase = process.env.CAPTURAS_FASE;
if (fase !== "antes" && fase !== "despues") {
  throw new Error(`Falta la fase de las capturas: lánzalas con CAPTURAS_FASE=antes o CAPTURAS_FASE=despues (ahora: ${fase ?? "sin definir"}).`);
}
// `npm run capturas` busca /@capturas/, que también casaría con @capturas-9-a-15: el fichero de escenas solo las declara
// con esta marca, que pone solo esta config (los procesos de las pruebas la heredan)
process.env.CAPTURAS_9_A_15 = "1";

export default defineConfig({
  ...base,
  testMatch: /capturas-9-a-15\.spec\.ts$/,
  grep: /@capturas-9-a-15/,
  grepInvert: undefined,
  workers: 1,                      // como la base: un solo servidor local y una sola base para todas las escenas
  timeout: 300_000,                // los 20 setups de prueba del invitado (escena 05), en el móvil
  retries: 1,                      // una foto no debe perderse por una espera floja: la repetición la sobrescribe
  outputDir: "test-results/capturas-9-a-15",
  webServer: undefined,
  projects: [
    // un Android (Pixel, con Chromium) táctil y de móvil, al tamaño de la prueba en el navegador
    { name: "movil", use: { ...devices["Pixel 8"], viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 } },
    { name: "portatil", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
