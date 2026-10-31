import { type Page, expect, test } from "@playwright/test";
import { comoRegistrado, fallosGraves, vigilarCsp, vigilarExamen } from "./ayudas";

test.beforeEach(({ context }) => comoRegistrado(context));

/** El examen es igual para todos (spec del 2026-10-29, §4.3): solo se ven sus reglas, y la petición no elige nada. */
async function empezarExamen(page: Page) {
  await page.goto("/entrenar");
  await page.getByRole("radio", { name: /Examen/ }).click();
  await expect(page.getByText("30 setups difíciles de nivel 2, de cualquier activo. Los indicadores, a tu gusto.")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(2);   // solo el modo: ni nivel ni tamaño
  const peticion = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/sesiones");
  await page.getByRole("button", { name: "Empezar examen de 30" }).click();
  expect((await peticion).postDataJSON()).toEqual({ tipo: "examen" });
  await expect(page.getByText("Examen · 1 / 30")).toBeVisible();
}

/** Responde los setups del examen (de nivel 2) de `desde` a `hasta` (posiciones 1…30), sin ver nada del resultado. */
async function responderExamen(page: Page, desde: number, hasta: number) {
  for (let i = desde; i <= hasta; i++) {
    await expect(page.getByText(`Examen · ${i} / 30`)).toBeVisible();
    await page.getByRole("button", { name: i % 3 ? /^No operar/ : /^Comprar/ }).click();
    if (i < 30) await expect(page.getByText(`Examen · ${i + 1} / 30`)).toBeVisible();
  }
}

test("examen de 30 completo: sin resultados hasta cerrarlo, revisión y repaso", async ({ page }) => {
  const fugas = vigilarExamen(page);
  const bloqueos = await vigilarCsp(page);
  await empezarExamen(page);
  await expect(page.getByText(/^Tocó el|^Se cerró/)).toHaveCount(0);
  await responderExamen(page, 1, 30);
  await expect(page).toHaveURL(/\/examenes\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "Revisión del examen" })).toBeVisible();
  await expect(page.getByText(/decisiones · \d+ operaciones/)).toBeVisible();
  expect(fugas).toEqual([]);
  expect(await fallosGraves(page)).toEqual([]);
  await page.getByRole("list", { name: "Repaso" }).getByRole("link").first().click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await expect(page.getByText(/^Setup 1 · /)).toBeVisible();
  await expect(page.getByText("Stop", { exact: true })).toBeVisible();      // la tarjeta del setup, como al jugarlo
  await page.getByRole("link", { name: "Siguiente →" }).click();
  await expect(page.getByText(/^Setup 2 · /)).toBeVisible();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  expect(bloqueos).toEqual([]);
});

test("un examen a medias sigue tras recargar y desde Inicio", async ({ page }) => {
  await empezarExamen(page);
  await responderExamen(page, 1, 3);
  await page.reload();
  await expect(page.getByText("Examen · 4 / 30")).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: "Continuar examen (4 / 30)" }).click();
  await expect(page.getByText("Examen · 4 / 30")).toBeVisible();
});

test("«Terminar ahora» con 5 respuestas: examen incompleto y sin datos suficientes", async ({ page }) => {
  await empezarExamen(page);
  await responderExamen(page, 1, 5);
  await page.getByRole("button", { name: "Terminar ahora" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Terminar el examen" }).click();
  await expect(page.getByText("Aún no hay datos suficientes")).toBeVisible();
  await expect(page.getByText("Examen incompleto: respondiste 5 de 30; los 25 que faltaban cuentan como fallados.")).toBeVisible();
  await page.goto("/examenes");
  await expect(page.getByText("Incompleto")).toBeVisible();
});
