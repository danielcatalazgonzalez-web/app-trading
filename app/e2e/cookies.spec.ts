import { expect, test } from "@playwright/test";
import { comoRegistrado, dePixeles, vigilarTerceros } from "./ayudas";

/**
 * Sin píxeles de terceros (auditoría del 2026-11-04, §3.1.1; decisión del autor: quitarlos): ni aviso de cookies ni nada
 * que vaya a Meta o TikTok. Queda Web Analytics, que no usa cookies, y nunca en /acceso/email (§3.1.6).
 */
test("sin aviso de cookies ni peticiones a Meta o TikTok, también al navegar; Web Analytics sí, sin bloqueos de la CSP", async ({ page, context }) => {
  const { peticiones, violaciones } = await vigilarTerceros(context);
  await comoRegistrado(context);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Entrenar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Aviso de cookies" })).toHaveCount(0);
  expect(dePixeles(peticiones)).toEqual([]);
  await expect.poll(() => peticiones.some((u) => u.includes("cloudflareinsights"))).toBe(true);
  expect(violaciones).toEqual([]);
});

test("la CSP que sirve la app no deja cargar nada de Meta ni de TikTok", async ({ request }) => {
  const csp = (await request.get("/")).headers()["content-security-policy"];
  expect(csp).toContain("script-src");
  expect(csp).not.toMatch(/facebook|tiktok/);
});

test("Web Analytics no se carga en /acceso/email: su dirección lleva el código del enlace de acceso", async ({ page, context }) => {
  const { peticiones } = await vigilarTerceros(context);
  const analitica = () => peticiones.filter((u) => u.includes("cloudflareinsights"));
  await page.goto("/acceso/email?apiKey=x&oobCode=secreto&mode=signIn");
  // el enlace de mentira no vale: cuando lo dice, la pantalla ya ha hecho todo lo que hace al abrirse
  await expect(page.getByRole("alert")).toContainText("no es válido");
  expect(analitica()).toEqual([]);
  // y en cuanto se sale de ahí, sí se carga
  await page.getByRole("link", { name: "Perfil" }).click();
  await expect.poll(() => analitica().length).toBeGreaterThan(0);
});

test("las páginas legales se abren desde la bienvenida, y al volver sigue la bienvenida", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Privacidad" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacidad" })).toBeVisible();
  await expect(page.locator("mark").first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(page.getByRole("heading", { name: "Crea tu cuenta gratis" })).toBeVisible();
});
