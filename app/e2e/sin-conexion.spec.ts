import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar } from "./ayudas";

// Registrado: las pruebas del hito 3 no tienen los límites del invitado.
test.beforeEach(({ context }) => comoRegistrado(context));

test("sin conexión se responden los 5 descargados; al volver llegan los resultados y el 6.º", async ({ page, context }) => {
  let descargados = 0;
  page.on("response", (r) => {
    if (/\/antes$/.test(new URL(r.url()).pathname) && r.status() === 200) descargados++;
  });
  await empezar(page, { nivel: 1, tamano: 10 });
  await expect.poll(() => descargados).toBe(5);
  await context.setOffline(true);
  for (let i = 0; i < 5; i++) {
    await page.getByRole("button", { name: /^Dudo/ }).click();
    await expect(page.getByText(/Resultado pendiente/)).toBeVisible();
    await page.getByRole("button", { name: /^Siguiente/ }).click();
  }
  await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
  await expect(page.getByText(/5 respuestas por enviar/)).toBeVisible();
  expect(descargados).toBe(5);                                   // el 6.º no se pudo (ni se debió) descargar
  await context.setOffline(false);
  await expect(page.getByRole("group", { name: "Tu decisión" })).toBeVisible();
  await expect(page.getByText(/^6 \/ \d+$/)).toBeVisible();
  await expect(page.getByText(/respuestas por enviar/)).toHaveCount(0);
});
