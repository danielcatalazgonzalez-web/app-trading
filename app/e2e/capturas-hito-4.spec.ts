import path from "node:path";
import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar, fijarModo } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-4");

test("capturas de los indicadores del hito 4 @capturas", async ({ page, context }, info) => {
  const modo = info.project.name.endsWith("claro") ? "claro" : "oscuro";
  const foto = async (nombre: string) => {
    await page.waitForTimeout(500);   // que acaben las entradas animadas
    await page.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
  };
  await fijarModo(context, modo);
  await comoRegistrado(context);
  await empezar(page, { nivel: 1, tamano: 10 });

  await page.getByRole("button", { name: "+ Indicador" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Medias" })).toBeVisible();
  await foto("00-menu");
  const buscar = page.getByRole("searchbox", { name: "Buscar indicador" });
  await buscar.fill("osc");
  await expect(page.getByRole("heading", { level: 3, name: "Osciladores" })).toBeVisible();
  await foto("01-menu-buscando");

  for (const [busqueda, chip] of [["kelt", "Keltner 20-2-10"], ["super", "Supertrend 10-3"], ["estoc", "Estocástico 14-1-3"], ["adx", "ADX 14-14"]]) {
    await buscar.fill(busqueda);
    await page.getByRole("button", { name: chip }).click();
  }
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByRole("group", { name: "Indicadores" }).getByText("ADX 14-14")).toBeVisible();
  await foto("02-grafico-con-nuevos");
});
