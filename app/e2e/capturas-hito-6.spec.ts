import path from "node:path";
import { expect, test } from "@playwright/test";
import { comoRegistrado, fijarModo, jugarDiario } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-6");

test("capturas de las pantallas del hito 6 @capturas", async ({ page, context }, info) => {
  const foto = (nombre: string) => page.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
  await fijarModo(context, info.project.name.endsWith("claro") ? "claro" : "oscuro");
  await comoRegistrado(context);

  await page.goto("/");
  await expect(page.getByText(/^Reto #\d+ · 5 setups$/)).toBeVisible();
  await foto("01-inicio");

  await page.goto("/diario");
  await expect(page.getByText(/^Reto #\d+ · Setup 1 de 5$/)).toBeVisible();
  await page.waitForTimeout(1500);   // que entren el setup y el gráfico
  await foto("02-jugar");

  await jugarDiario(page, { ir: false });
  await page.waitForTimeout(800);
  await foto("03-resultado");

  await page.goto("/diarios");
  await expect(page.getByText(/^Reto #\d+ · /)).toBeVisible();
  await foto("04-historial");

  // el navegador de pruebas deniega los avisos de entrada; uno de verdad empieza sin decidir (en el iPhone, la guía)
  await context.grantPermissions(["notifications"]).catch(() => {});
  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { level: 2, name: "Avisos del reto diario" })).toBeVisible();
  await foto("05-ajustes-avisos");
});
