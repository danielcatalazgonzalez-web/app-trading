import { expect, test } from "@playwright/test";
import { comoRegistrado } from "./ayudas";

// Hito 10: con 22 activos el panel es alto; en un portátil tiene que caber y dejar ver el buscador.
test.beforeEach(({ context }) => comoRegistrado(context));

test("el panel de activos cabe en la pantalla y el buscador encuentra por alias", async ({ page }, info) => {
  test.skip(info.project.name !== "ordenador", "en el móvil el panel es una hoja que sube desde abajo");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/entrenar");
  await page.getByRole("button", { name: "Añadir activo" }).click();
  const buscador = page.getByRole("searchbox", { name: "Buscar activo" });
  await expect(buscador).toBeVisible();
  const caja = (await buscador.boundingBox())!;
  expect(caja.y).toBeGreaterThanOrEqual(0);
  expect(caja.y + caja.height).toBeLessThanOrEqual(720);
  await buscador.fill("crudo");
  await expect(page.getByRole("button", { name: "Petróleo Brent" })).toBeVisible();
});
