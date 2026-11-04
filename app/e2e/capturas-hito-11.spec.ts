import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { conPixelesFalsos, fijarModo } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-11");

test("capturas de las pantallas del hito 11 @capturas", async ({ page, context }, info) => {
  const modo = info.project.name.endsWith("claro") ? "claro" : "oscuro";
  const foto = async (p: Page, nombre: string, completa = true) => {
    await p.waitForTimeout(500);   // que acaben las entradas animadas
    await p.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.jpg`), fullPage: completa, type: "jpeg", quality: 70 });
  };
  await fijarModo(context, modo);
  await conPixelesFalsos(context);

  // la primera visita: la bienvenida con el aviso (lo que se ve en la pantalla, sin desplazar)
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Aviso de cookies" })).toBeVisible();
  await foto(page, "00-bienvenida-aviso", false);
  await page.getByRole("button", { name: "Continuar con Google" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await foto(page, "01-registro-enlaces", false);
  await page.keyboard.press("Escape");

  await page.goto("/legal");
  await expect(page.getByRole("navigation", { name: "Textos legales" })).toBeVisible();
  await foto(page, "02-legal");
  await page.goto("/legal/privacidad");
  await expect(page.getByRole("heading", { level: 1, name: "Privacidad" })).toBeVisible();
  await foto(page, "03-privacidad");
  await page.goto("/legal/cookies");
  await expect(page.getByRole("heading", { level: 1, name: "Cookies" })).toBeVisible();
  await foto(page, "04-cookies");

  // con la elección hecha: Ajustes con su sección Cookies y el aviso abierto desde ahí
  await page.goto("/ajustes");
  await page.getByRole("region", { name: "Aviso de cookies" }).getByRole("button", { name: "Aceptar" }).click();
  await page.getByRole("button", { name: "Cambiar tu elección" }).scrollIntoViewIfNeeded();
  await foto(page, "05-ajustes-cookies", false);
  await page.getByRole("button", { name: "Cambiar tu elección" }).click();
  await expect(page.getByRole("region", { name: "Aviso de cookies" })).toBeVisible();
  await foto(page, "06-ajustes-aviso", false);
});
