import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * Capturas de antes y después de los arreglos 8 y 1b de la prueba en el navegador (docs/simulacion-en-navegador.md):
 * solo las escenas `@capturas-invitado` (e2e/capturas-invitado.spec.ts), en un móvil de 393×852 y en un portátil de
 * 1280×800, con el tema de la app por defecto (oscuro). Se lanza desde app/ con la fase:
 *   CAPTURAS_FASE=antes npx playwright test -c playwright.capturas-invitado.config.ts
 * No compila ni arranca nada: el servidor local tiene que estar ya en marcha en :8787 con la app que se quiera
 * fotografiar.
 */
const fase = process.env.CAPTURAS_FASE;
if (fase !== "antes" && fase !== "despues") {
  throw new Error(`Falta la fase de las capturas: lánzalas con CAPTURAS_FASE=antes o CAPTURAS_FASE=despues (ahora: ${fase ?? "sin definir"}).`);
}
// `npm run capturas` busca /@capturas/, que también casaría con @capturas-invitado: el fichero de escenas solo las declara
// con esta marca, que pone solo esta config (los procesos de las pruebas la heredan)
process.env.CAPTURAS_INVITADO = "1";

export default defineConfig({
  ...base,
  testMatch: /capturas-invitado\.spec\.ts$/,
  grep: /@capturas-invitado/,
  grepInvert: undefined,
  retries: 1,                      // una foto no debe perderse por una espera floja: la repetición la sobrescribe
  outputDir: "test-results/capturas-invitado",
  webServer: undefined,
  projects: [
    // un Android (Pixel, con Chromium) táctil y de móvil, al tamaño de la prueba en el navegador
    { name: "movil", use: { ...devices["Pixel 8"], viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 } },
    { name: "portatil", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
