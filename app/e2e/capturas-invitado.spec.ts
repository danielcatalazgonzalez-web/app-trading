import path from "node:path";
import { type Page, type TestInfo, expect, test } from "@playwright/test";

/**
 * Capturas de antes y después de los arreglos 8 y 1b de la prueba en el navegador (docs/simulacion-en-navegador.md), en el
 * móvil y en el portátil (playwright.capturas-invitado.config.ts). Lo único que se ve distinto es «Entrar sin cuenta»
 * mientras espera: antes, el alta ya estaba hecha al abrir y el botón solo esperaba a la edad; ahora el invitado se crea
 * en ese toque. Para que se vea la espera en las dos fases, la confirmación de la edad (PUT /api/yo) tarda unos segundos.
 */

/** Dónde van las fotos de la fase (CAPTURAS_FASE): docs/capturas/invitado-y-spread-2026-12-07/<antes|despues>. */
function carpeta(): string {
  const fase = process.env.CAPTURAS_FASE;
  if (fase !== "antes" && fase !== "despues") throw new Error(`CAPTURAS_FASE tiene que ser «antes» o «despues» (ahora: ${fase ?? "sin definir"}).`);
  return path.resolve(import.meta.dirname, "../../docs/capturas/invitado-y-spread-2026-12-07", fase);
}

/** Foto de la ventana (no de la página entera), en JPEG de calidad 70, con el ratón fuera y la pantalla quieta. */
async function foto(page: Page, info: TestInfo, nombre: string) {
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY), null, { timeout: 5_000 })
    .catch(() => undefined);
  await page.screenshot({ path: path.join(carpeta(), `${nombre}-${info.project.name}.jpg`), type: "jpeg", quality: 70 });
}

// `npm run capturas` busca /@capturas/, que también casaría con @capturas-invitado: las escenas solo se declaran con su
// config, que pone esta marca
if (process.env.CAPTURAS_INVITADO === "1") {
  test("01-entrar-sin-cuenta: el botón mientras se entra como invitado @capturas-invitado", async ({ page }, info) => {
    // la confirmación de la edad tarda: así da tiempo a ver el botón mientras espera
    await page.route("**/api/yo", async (ruta) => {
      if (ruta.request().method() === "PUT") await new Promise((listo) => setTimeout(listo, 6_000));
      await ruta.fallback();
    });
    await page.goto("/");
    await expect(page).toHaveURL(/\/bienvenida$/);
    await page.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
    const entrar = page.getByRole("button", { name: "Entrar sin cuenta →" });
    await entrar.click();
    await page.waitForTimeout(1_200);   // en la fase de después, el alta (rápida en local) y el botón ya esperando
    const boton = page.locator("section[aria-labelledby=invitado] button").last();
    console.log(`[01 ${info.project.name}] botón: «${(await boton.innerText()).trim()}», disabled=${await boton.isDisabled()}, aria-busy=${await boton.getAttribute("aria-busy")}`);
    await foto(page, info, "01-entrar-sin-cuenta");
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });   // y entra, sin errores
  });
}
