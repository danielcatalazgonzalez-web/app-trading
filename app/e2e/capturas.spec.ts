import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { comoRegistrado, empezar, fijarModo } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-3");

test("capturas de cada pantalla @capturas", async ({ page, context }, info) => {
  await fijarModo(context, info.project.name.endsWith("claro") ? "claro" : "oscuro");
  await comoRegistrado(context);
  const foto = (nombre: string, p: Page = page) => p.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.png`), fullPage: true });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await foto("01-inicio");

  await page.goto("/entrenar");
  await expect(page.getByText(/setups cumplen estos filtros/)).toBeVisible();
  await foto("02-entrenar");
  await page.getByRole("button", { name: "Añadir activo" }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar activo" })).toBeVisible();
  await foto("03-panel-activos");
  await page.keyboard.press("Escape");

  await empezar(page, { nivel: 1, tamano: 10 });
  await page.locator("canvas").first().waitFor();
  await page.waitForTimeout(500);
  await foto("04-ejercicio-nivel-1");
  await page.getByRole("button", { name: /^Entraría/ }).click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await page.waitForTimeout(3500);                        // animación completa
  await foto("05-resultado");
  for (;;) {
    const boton = page.getByRole("button", { name: /Siguiente|Ver resumen/ });
    const ultimo = (await boton.textContent())?.includes("Ver resumen");
    await boton.click();
    if (ultimo) break;
    await page.getByRole("button", { name: /^Dudo/ }).click();
    await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Sesión terminada" })).toBeVisible();
  await foto("06-resumen");

  await empezar(page, { nivel: 2, tamano: 10 });
  await page.locator("canvas").first().waitFor();
  await page.waitForTimeout(500);
  await foto("07-ejercicio-nivel-2");

  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
  await page.waitForTimeout(500);
  await foto("08-ajustes");

  await page.route("**/catalogo-resumen.json", () => {});   // nunca responde: pantalla de carga
  await page.goto("/entrenar");
  await expect(page.getByRole("status", { name: "Cargando el catálogo" })).toBeVisible();
  await foto("09-cargando");
  await page.unroute("**/catalogo-resumen.json");

  await page.goto("/entrenar");
  await page.getByRole("button", { name: /Más filtros/ }).click();
  await page.getByRole("button", { name: "Fácil", exact: true }).click();
  await page.getByRole("button", { name: "Rango", exact: true }).click();
  await page.keyboard.press("Escape");
  await foto("10-sin-setups");

  await page.route("**/catalogo-resumen.json", (r) => r.abort());
  await page.goto("/entrenar");
  await expect(page.getByRole("alert")).toBeVisible();
  await foto("11-error");
  await page.unroute("**/catalogo-resumen.json");

  await page.goto("/legal");
  await foto("12-legal");

  await page.goto("/sesion");
  await expect(page.getByRole("group", { name: "Tu decisión" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: /^No operar/ }).click();   // la sesión en curso es de nivel 2
  await expect(page.getByText(/Resultado pendiente/)).toBeVisible();
  await foto("13-sin-conexion");
  await context.setOffline(false);
});
