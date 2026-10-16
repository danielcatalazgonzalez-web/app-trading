import path from "node:path";
import { expect, test } from "@playwright/test";
import { comoRegistrado, fijarModo } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-7");

test("capturas de las pantallas del hito 7 @capturas", async ({ page, context }, info) => {
  const foto = (nombre: string) => page.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
  await fijarModo(context, info.project.name.endsWith("claro") ? "claro" : "oscuro");
  await comoRegistrado(context);

  await page.goto("/fondeo");
  await page.getByRole("button", { name: "25.000 $" }).click();
  await page.getByRole("radio", { name: "Intradía" }).click();
  await page.getByRole("searchbox").fill("oro");
  await page.getByRole("button", { name: "Oro", exact: true }).click();
  await foto("01-configurar");
  await page.getByRole("button", { name: "Empezar reto" }).click();
  await expect(page.getByText(/^Día 1 de \d+ · 1 de \d+ hoy$/)).toBeVisible();
  await foto("02-jugar");
  await page.getByRole("button", { name: /^Entrar con 1\s%/ }).click();
  await expect(page.getByText(/^Saldo [\d.]+\s\$$/)).toBeVisible();
  await page.waitForTimeout(3000);   // que termine la animación del «después»
  await foto("03-resultado");
  await page.getByRole("button", { name: "Siguiente" }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Subir el riesgo" }).click();
  await page.getByRole("button", { name: /^Entrar con 2\s%/ }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("button", { name: /^No entrar/ })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("button", { name: /Continuar reto · / })).toBeVisible();
  await foto("04-inicio");

  await page.goto("/fondeo/jugar");
  await page.getByRole("button", { name: "Abandonar reto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abandonar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "No superado" })).toBeVisible();
  await foto("05-final");

  await page.goto("/fondeos");
  await expect(page.getByText(/^No superado/)).toBeVisible();
  await foto("06-historial");
});
