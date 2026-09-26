import { expect, test } from "@playwright/test";
import { empezar, googleDePrueba, registrarseConGoogle, responderYSeguir } from "./ayudas";

test("fusión: lo jugado como invitado en otro navegador se suma a la cuenta al entrar", async ({ page, context, browser }, info) => {
  test.skip(info.project.name !== "ordenador", "dos navegadores a la vez: basta con probarlo en uno");
  const email = `e2e-${crypto.randomUUID()}@prueba.local`;
  await googleDePrueba(context, email);
  await page.goto("/bienvenida");
  await registrarseConGoogle(page, "Continuar con Google");
  await expect(page.getByText("Cuenta creada")).toBeVisible();

  const otro = await browser.newContext({ baseURL: "http://localhost:8787", serviceWorkers: "block" });
  await googleDePrueba(otro, email);
  const pagina = await otro.newPage();
  await pagina.goto("/bienvenida");
  await pagina.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await empezar(pagina, { nivel: 1, tamano: 10 });
  for (let i = 0; i < 3; i++) await responderYSeguir(pagina, { teclado: true, tecla: "d", boton: /^Dudo/ });
  await pagina.goto("/perfil");
  await registrarseConGoogle(pagina);
  await expect(pagina.getByText("Has entrado en tu cuenta")).toBeVisible();
  await pagina.goto("/progreso");
  await expect(pagina.getByRole("region", { name: "Con todo lo que has jugado" }).getByText("3 decisiones")).toBeVisible();
  await otro.close();
});

test("borrar la cuenta: vuelve a la bienvenida y, al entrar otra vez, la cuenta está vacía", async ({ page, context }) => {
  await googleDePrueba(context, `e2e-${crypto.randomUUID()}@prueba.local`);
  await page.goto("/bienvenida");
  await registrarseConGoogle(page, "Continuar con Google");
  await expect(page.getByText("Cuenta creada")).toBeVisible();
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Escribe BORRAR para confirmar").fill("BORRAR");
  await dialogo.getByRole("button", { name: "Borrar para siempre" }).click();
  await expect(page).toHaveURL(/\/bienvenida$/);

  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Entra en tu cuenta" });
  await panel.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await panel.getByRole("button", { name: "Continuar con Google" }).click();
  await expect(page.getByText("Cuenta creada")).toBeVisible();
  await page.goto("/progreso");
  await expect(page.getByRole("region", { name: "Con todo lo que has jugado" }).getByText("0 decisiones")).toBeVisible();
});
