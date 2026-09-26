import { expect, test } from "@playwright/test";
import { empezar, googleDePrueba, progreso, registrarseConGoogle, responderYSeguir } from "./ayudas";

test("invitado: 15 setups de prueba; después, registrarse conserva lo jugado", async ({ page, context }, info) => {
  const teclado = info.project.name === "ordenador";
  await googleDePrueba(context, `e2e-${crypto.randomUUID()}@prueba.local`);
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/entrenar");
  await expect(page.getByText("Te quedan 15 de 15 setups de prueba")).toBeVisible();
  await page.getByRole("radio", { name: /Dirección/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Regístrate gratis para usar el nivel 2");
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();

  for (const esperado of [10, 5]) {   // 10 en la primera sesión; en la segunda solo le quedan 5
    await empezar(page, { nivel: 1, tamano: 10 });
    const [, total] = await progreso(page);
    expect(total).toBe(esperado);
    for (let i = 0; i < total; i++) await responderYSeguir(page, { teclado, tecla: "d", boton: /^Dudo/ });
    await expect(page.getByRole("heading", { name: "Sesión terminada" })).toBeVisible();
  }

  await page.goto("/entrenar");
  await expect(page.getByRole("heading", { name: "Has usado tus 15 setups de prueba" })).toBeVisible();
  await registrarseConGoogle(page);
  await expect(page.getByText("Cuenta creada")).toBeVisible();

  await page.goto("/progreso");
  await expect(page.getByRole("region", { name: "Con todo lo que has jugado" }).getByText("15 decisiones")).toBeVisible();
});
