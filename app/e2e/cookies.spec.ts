import { expect, test } from "@playwright/test";
import { comoRegistrado, conPixelesFalsos, dePixeles, empezar } from "./ayudas";

/** El aviso de cookies y los píxeles (spec del hito 11, §6 y §11), en el móvil y en el ordenador. */
const aviso = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Aviso de cookies" });
const TU_FILA = "Tu fila";
const visitas = (page: import("@playwright/test").Page) =>
  page.evaluate(() => ((window as unknown as { fbq?: { queue: unknown[][] } }).fbq?.queue ?? []).filter((a) => a[1] === "PageView").length);

test("sin píxeles no hay aviso", async ({ page, context }) => {
  await comoRegistrado(context);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(aviso(page)).toHaveCount(0);
  expect(await page.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => /facebook|tiktok/.test(s)))).toEqual([]);
});

test("rechazar: ninguna petición a Meta ni TikTok, ni después de navegar", async ({ page, context }) => {
  const { peticiones, violaciones } = await conPixelesFalsos(context);
  await comoRegistrado(context);
  await page.goto("/");
  await aviso(page).getByRole("button", { name: "Rechazar" }).click();
  await expect(aviso(page)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Entrenar" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(aviso(page)).toHaveCount(0);
  expect(dePixeles(peticiones)).toEqual([]);
  expect(peticiones.some((u) => u.includes("cloudflareinsights"))).toBe(true);   // Web Analytics, sin preguntar
  expect(violaciones).toEqual([]);
});

test("aceptar: piden su script, sin violaciones de la CSP, y una visita de página nueva al cambiar de ruta", async ({ page, context }) => {
  const { peticiones, violaciones } = await conPixelesFalsos(context);
  await comoRegistrado(context);
  await page.goto("/");
  await aviso(page).getByRole("button", { name: "Aceptar" }).click();
  await expect(aviso(page)).toHaveCount(0);
  await expect.poll(() => dePixeles(peticiones).length).toBe(2);
  expect(dePixeles(peticiones).sort()).toEqual([
    "https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=AAA&lib=ttq",
    "https://connect.facebook.net/en_US/fbevents.js",
  ]);
  expect(await visitas(page)).toBe(1);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Entrenar" }).click();
  await expect.poll(() => visitas(page)).toBe(2);
  expect(violaciones).toEqual([]);
});

test("el aviso no sale dentro de un ejercicio y vuelve al salir", async ({ page, context }) => {
  await conPixelesFalsos(context);
  await comoRegistrado(context);
  await page.goto("/");
  await expect(aviso(page)).toBeVisible();
  await empezar(page);
  await expect(aviso(page)).toHaveCount(0);
  await page.goto("/entrenar");
  await expect(aviso(page)).toBeVisible();
});

test("en el móvil no tapa la barra de navegación", async ({ page, context }, info) => {
  test.skip(info.project.name !== "movil", "la barra va abajo solo en el móvil");
  await conPixelesFalsos(context);
  await comoRegistrado(context);
  await page.goto("/");
  const a = (await aviso(page).boundingBox())!;
  const barra = (await page.getByRole("navigation", { name: "Principal" }).boundingBox())!;
  expect(a.y + a.height).toBeLessThanOrEqual(barra.y);
});

test("en el móvil, con el aviso abierto, se llega a lo último de la página", async ({ page, context }, info) => {
  test.skip(info.project.name !== "movil", "en el ordenador el aviso va en una esquina");
  await conPixelesFalsos(context);
  await comoRegistrado(context);
  await page.goto("/ajustes");
  await expect(aviso(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rankings y privacidad" })).toBeVisible();   // lo último que carga Ajustes
  // hasta abajo del todo, cuando la página ya no crece
  await expect.poll(() => page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    return Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
  })).toBe(true);
  const ultimo = (await page.getByRole("link", { name: "Textos legales" }).boundingBox())!;
  const a = (await aviso(page).boundingBox())!;
  expect(ultimo.y + ultimo.height).toBeLessThanOrEqual(a.y);
});

test("en Rankings el aviso no tapa la barra de tu puesto (revisión final)", async ({ page, context }) => {
  await conPixelesFalsos(context);
  await comoRegistrado(context);
  await page.goto("/rankings");
  await page.getByRole("button", { name: "Ahora no" }).click();   // sin apodo, Rankings ofrece elegirlo
  const barra = page.getByRole("status", { name: TU_FILA });
  await expect(barra).toBeVisible();
  await expect(aviso(page)).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const b = (await barra.boundingBox())!;
  const a = (await aviso(page).boundingBox())!;
  const solapan = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(solapan).toBe(false);
});

test("la primera visita por un enlace de duelo enseña el aviso", async ({ page, context }) => {
  await conPixelesFalsos(context);
  await page.goto("/duelo/abcdefghijklmnop");
  await expect(aviso(page)).toBeVisible();
});

test("las páginas legales se abren desde la bienvenida sin elegir, y al volver sigue la bienvenida", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Privacidad" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacidad" })).toBeVisible();
  await expect(page.locator("mark").first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(page.getByRole("heading", { name: "Crea tu cuenta gratis" })).toBeVisible();
});
