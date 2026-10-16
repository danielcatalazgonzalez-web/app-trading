import { expect, test } from "@playwright/test";
import { comoRegistrado, empezarReto, vigilarReto } from "./ayudas";

test("reto de fondeo: empezar, jugar, recargar a mitad, abandonar y ver el final", async ({ page, context }) => {
  await comoRegistrado(context);
  const fugas = vigilarReto(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Reto de fondeo/ }).click();
  await expect(page).toHaveURL(/\/fondeo$/);
  await empezarReto(page);
  for (let i = 0; i < 3; i++) {
    if (i === 0) for (let j = 0; j < 15; j++) await page.getByRole("button", { name: "Bajar el riesgo" }).click();   // de 1 % a 0,25 %
    await page.getByRole("button", { name: /^Entrar con 0,25\s%/ }).click();   // y lo recuerda en los siguientes
    await expect(page.getByText(/^Saldo [\d.]+\s\$$/)).toBeVisible();
    await expect(page.locator("section[aria-live]").getByText(/^[+−]?[\d.,]+\s\$$/).first()).toBeVisible();   // la tarjeta, en $
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(page.getByRole("button", { name: /^No entrar/ })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole("button", { name: /^No entrar/ })).toBeVisible();   // sigue en el que toca, sin resultado
  await expect(page.getByText(/^Saldo [\d.]+\s\$$/)).toHaveCount(0);
  await page.getByRole("button", { name: "Abandonar reto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abandonar" }).click();
  await expect(page).toHaveURL(/\/fondeo\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "No superado" })).toBeVisible();
  await expect(page.getByText("Abandonado.")).toBeVisible();
  await expect(page.getByText(/^Del \d+ de .+ · Oro$/)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Curva del saldo/ })).toBeVisible();
  await page.getByRole("list", { name: "Repaso" }).getByRole("link").first().click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await page.goto("/fondeos");
  await expect(page.getByText(/^No superado/)).toBeVisible();
  expect(fugas).toEqual([]);
});

test("el invitado ve el candado en /fondeo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/fondeo");
  await expect(page.getByText("Regístrate gratis para desbloquear")).toBeVisible();
  await expect(page.getByRole("button", { name: "Empezar reto" })).toHaveCount(0);
});
