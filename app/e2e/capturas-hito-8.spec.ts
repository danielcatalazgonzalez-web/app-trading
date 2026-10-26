import path from "node:path";
import { expect, test } from "@playwright/test";
import { comoRegistrado, fijarModo } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-8");

// con los jugadores de prueba sembrados (npm run sembrar-rankings -w @app/api)
test("capturas de las pantallas del hito 8 @capturas", async ({ page, context }, info) => {
  const foto = (nombre: string) => page.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
  await fijarModo(context, info.project.name.endsWith("claro") ? "claro" : "oscuro");
  await comoRegistrado(context);

  await page.goto("/rankings");
  await expect(page.getByRole("list", { name: "Puntuación" })).toBeVisible();
  await foto("01-rankings");
  await page.getByRole("radio", { name: "Torneo" }).click();
  await expect(page.getByRole("list", { name: "Torneo" })).toBeVisible();
  await foto("02-rankings-torneo");

  await page.goto("/rango");
  await expect(page.getByRole("heading", { level: 1, name: "Tu rango" })).toBeVisible();
  await foto("03-tu-rango");

  await page.goto("/jugador/Oso_Toro1");
  await expect(page.getByText("Retos de fondeo")).toBeVisible();
  await foto("04-perfil-publico");

  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { name: "Rankings y privacidad" })).toBeVisible();
  await page.getByRole("heading", { name: "Rankings y privacidad" }).scrollIntoViewIfNeeded();
  await foto("05-ajustes");

  await page.goto("/fondeo");
  await page.getByRole("radio", { name: "Torneo ranked" }).click();
  await page.waitForTimeout(800);   // que acabe de deslizarse el fondo de la opción elegida
  await foto("06-torneo-configurar");
});
