import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar, progreso, responderYSeguir, vigilarCsp, vigilarResultados } from "./ayudas";

// Registrado: las pruebas del hito 3 no tienen los límites del invitado.
test.beforeEach(({ context }) => comoRegistrado(context));

test("sesión completa de 20 en el nivel 1 (teclado en el ordenador), sin fugas ni bloqueos de CSP", async ({ page }, info) => {
  const fugas = vigilarResultados(page);
  const bloqueos = await vigilarCsp(page);
  await empezar(page, { nivel: 1, tamano: 20 });
  await expect(page.getByText(/^(COMPRA|VENTA)$/)).toBeVisible();
  await expect(page.locator("canvas").first()).toBeVisible();
  const [, total] = await progreso(page);
  expect(total).toBeGreaterThan(0);
  for (let i = 0; i < total; i++) {
    await responderYSeguir(page, { teclado: info.project.name === "ordenador", tecla: "s", boton: /^Entraría/ });
  }
  await expect(page.getByRole("heading", { name: "Sesión terminada" })).toBeVisible();
  expect(fugas).toEqual([]);
  expect(bloqueos).toEqual([]);
});

test("al acabar, «Compartir tarjeta» sin Web Share de ficheros descarga la tarjeta: un PNG de 1080 × 1350", async ({ page, context }, info) => {
  // como en el ordenador: sin compartir ficheros, se descarga (spec del 2026-10-29, §4.6)
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "canShare", { value: undefined, configurable: true }));
  await empezar(page, { nivel: 1, tamano: 10 });
  const [, total] = await progreso(page);
  for (let i = 0; i < total; i++) {
    await responderYSeguir(page, { teclado: info.project.name === "ordenador", tecla: "s", boton: /^Entraría/ });
  }
  await expect(page.getByRole("heading", { name: "Sesión terminada" })).toBeVisible();
  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: "Compartir tarjeta" }).click();
  expect((await descarga).suggestedFilename()).toMatch(/^tarjeta-entrenar-\d{4}-\d{2}-\d{2}\.png$/);
  const png = await readFile(await (await descarga).path());
  expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);   // la cabecera IHDR: ancho y alto
  await expect(page.getByText("Tarjeta descargada")).toBeVisible();
});

test("nivel 2: sin dirección ni sello; el resultado dice hacia dónde iba la estrategia", async ({ page }) => {
  const fugas = vigilarResultados(page);
  await empezar(page, { nivel: 2, tamano: 10 });
  await expect(page.getByText(/^(COMPRA|VENTA)$/)).toHaveCount(0);
  await expect(page.getByText(/a ambos lados/)).toBeVisible();
  await page.getByRole("button", { name: /^Comprar/ }).click();
  await expect(page.getByText(/^La estrategia (compraba|vendía)$/)).toBeVisible();
  await page.getByRole("button", { name: /^Siguiente/ }).click();
  await page.getByRole("button", { name: /^No operar/ }).click();
  await expect(page.getByText(/^Comprar habría dado .*\s€ \(.*\sR\); vender, .*\s€ \(.*\sR\)$/)).toBeVisible();
  expect(fugas).toEqual([]);
});

test("recargar a mitad de sesión continúa en el mismo setup", async ({ page }, info) => {
  await empezar(page, { nivel: 1, tamano: 10 });
  for (let i = 0; i < 2; i++) await responderYSeguir(page, { teclado: info.project.name === "ordenador", tecla: "d", boton: /^Dudo/ });
  expect((await progreso(page))[0]).toBe(3);
  await page.reload();
  await expect(page.getByRole("group", { name: "Tu decisión" })).toBeVisible();
  expect((await progreso(page))[0]).toBe(3);
  await page.goto("/");
  const fila = page.getByRole("list", { name: "Sesiones a medias" }).getByRole("listitem").first();
  await expect(fila).toContainText(/Sesión 1.*· 3 \/ 10/);
  await fila.getByRole("button", { name: "Continuar la sesión 1" }).click();
  await expect(page.getByRole("group", { name: "Tu decisión" })).toBeVisible();
  expect((await progreso(page))[0]).toBe(3);
});

test("la app llega con sus cabeceras de seguridad", async ({ request }) => {
  const r = await request.get("/legal");
  const cabeceras = r.headers();
  expect(cabeceras["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(cabeceras["content-security-policy"]).toContain("script-src 'self' https://challenges.cloudflare.com");
  expect(cabeceras["x-frame-options"]).toBe("DENY");
  expect(cabeceras["strict-transport-security"]).toContain("max-age=31536000");
  expect(cabeceras["x-content-type-options"]).toBe("nosniff");
});
