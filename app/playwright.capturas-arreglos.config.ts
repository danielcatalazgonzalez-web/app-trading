import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * Capturas de antes y después de los arreglos 1a y 2 a 7 de la prueba en el navegador (docs/simulacion-en-navegador.md):
 * solo las escenas `@capturas-arreglos` (e2e/capturas-arreglos.spec.ts), en un móvil de 393×852 y en un portátil de
 * 1280×800, con el tema de la app por defecto (oscuro). Se lanza desde app/ con la fase:
 *   CAPTURAS_FASE=antes npx playwright test -c playwright.capturas-arreglos.config.ts
 * No compila ni arranca nada: el servidor local tiene que estar ya en marcha en :8787 con la app que se quiera
 * fotografiar (el de base arrancaría el Worker de esta carpeta, sin el estado de la principal).
 */
const fase = process.env.CAPTURAS_FASE;
if (fase !== "antes" && fase !== "despues") {
  throw new Error(`Falta la fase de las capturas: lánzalas con CAPTURAS_FASE=antes o CAPTURAS_FASE=despues (ahora: ${fase ?? "sin definir"}).`);
}
// `npm run capturas` busca /@capturas/, que también casaría con @capturas-arreglos: el fichero de escenas solo las declara
// con esta marca, que pone solo esta config (los procesos de las pruebas la heredan)
process.env.CAPTURAS_ARREGLOS = "1";

export default defineConfig({
  ...base,
  testMatch: /capturas-arreglos\.spec\.ts$/,
  grep: /@capturas-arreglos/,
  grepInvert: undefined,
  timeout: 300_000,                // el examen de 30 en el móvil
  retries: 1,                      // una foto no debe perderse por una espera floja: la repetición la sobrescribe
  outputDir: "test-results/capturas-arreglos",
  webServer: undefined,
  projects: [
    // un Android (Pixel, con Chromium) táctil y de móvil, al tamaño de la prueba en el navegador
    { name: "movil", use: { ...devices["Pixel 8"], viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 } },
    { name: "portatil", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
