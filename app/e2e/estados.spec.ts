import { expect, test } from "@playwright/test";
import { comoRegistrado } from "./ayudas";

// Registrado: las pruebas del hito 3 no tienen los límites del invitado.
test.beforeEach(({ context }) => comoRegistrado(context));

test("filtros imposibles: lo dice y no deja empezar", async ({ page }) => {
  await page.goto("/entrenar");
  await page.getByRole("button", { name: /Más filtros/ }).click();
  await page.getByRole("button", { name: "Fácil", exact: true }).click();
  await page.getByRole("button", { name: "Rango", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText(/Ningún setup cumple todos estos filtros/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Empezar/ })).toHaveCount(0);
});

test("si la API no responde al crear la sesión, lo dice; al volver, funciona", async ({ page }) => {
  await page.goto("/entrenar");
  await page.route("**/api/sesiones", (ruta) => ruta.abort());
  await page.getByRole("button", { name: /Empezar/ }).click();
  await expect(page.getByRole("alert")).toContainText("No hay conexión con el servidor");
  await page.unroute("**/api/sesiones");
  await page.getByRole("button", { name: /Empezar/ }).click();
  await expect(page).toHaveURL(/\/sesion$/);
});

test("si el catálogo no carga, error con «Reintentar»", async ({ page }) => {
  await page.route("**/catalogo-resumen.json", (ruta) => ruta.abort());
  await page.goto("/entrenar");
  await expect(page.getByRole("alert")).toContainText("No se ha podido cargar el catálogo");
  await page.unroute("**/catalogo-resumen.json");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText(/setups cumplen estos filtros/)).toBeVisible();
});
