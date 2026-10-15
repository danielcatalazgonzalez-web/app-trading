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
