import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar, responderYSeguir } from "./ayudas";

// Hito 4: los indicadores nuevos, buscados en el menú, puestos, quitados y recordados en el setup siguiente.
test.beforeEach(({ context }) => comoRegistrado(context));

test("buscar, poner y quitar indicadores nuevos; se recuerdan en el setup siguiente", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await empezar(page, { nivel: 1, tamano: 10 });
  const fila = page.getByRole("group", { name: "Indicadores" });

  await page.getByRole("button", { name: "+ Indicador" }).click();
  const buscar = page.getByRole("searchbox", { name: "Buscar indicador" });
  await expect(buscar).not.toBeFocused();   // en el móvil sacaría el teclado
  await buscar.fill("estoc");
  await page.getByRole("button", { name: "Estocástico 14-3-3" }).click();
  await buscar.fill("super");
  await page.getByRole("button", { name: "Supertrend 10-3" }).click();
  await page.getByRole("button", { name: "Listo" }).click();

  await expect(fila.getByText("Estocástico 14-3-3")).toBeVisible();
  await expect(fila.getByText("Supertrend 10-3")).toBeVisible();
  await page.getByRole("button", { name: "Quitar Estocástico 14-3-3" }).click();
  await expect(fila.getByText("Estocástico 14-3-3")).toHaveCount(0);

  await responderYSeguir(page, { teclado: false, tecla: "s", boton: /^Entraría/ });
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
  await expect(fila.getByText("Supertrend 10-3")).toBeVisible();
  expect(errores).toEqual([]);
});
