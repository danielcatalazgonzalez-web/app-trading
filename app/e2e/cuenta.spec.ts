import { expect, test } from "@playwright/test";
import { empezar, entrarSinCuenta, googleDePrueba, registrarseConGoogle, registrarseEnLaBienvenida, responderYSeguir } from "./ayudas";

test("fusión: lo jugado como invitado en otro navegador se suma a la cuenta al entrar", async ({ page, context, browser }, info) => {
  test.skip(info.project.name !== "ordenador", "dos navegadores a la vez: basta con probarlo en uno");
  const email = `e2e-${crypto.randomUUID()}@prueba.local`;
  await googleDePrueba(context, email);
  await page.goto("/bienvenida");
  await registrarseEnLaBienvenida(page);
  await expect(page.getByText("Cuenta creada")).toBeVisible();

  const otro = await browser.newContext({ baseURL: "http://localhost:8787", serviceWorkers: "block" });
  await googleDePrueba(otro, email);
  const pagina = await otro.newPage();
  await pagina.goto("/bienvenida");
  await entrarSinCuenta(pagina);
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
  await registrarseEnLaBienvenida(page);
  await expect(page.getByText("Cuenta creada")).toBeVisible();
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  // antes de BORRAR, volver a entrar con Google (decisión del 2026-10-12, diseño del 3b)
  await expect(dialogo.getByLabel("Escribe BORRAR para confirmar")).toHaveCount(0);
  await dialogo.getByRole("button", { name: "Confirmar con Google" }).click();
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

test("borrar una cuenta con email: un enlace nuevo al correo, abrirlo, BORRAR y vuelta a la bienvenida", async ({ page }) => {
  await page.goto("/bienvenida");
  // la casilla, una sola vez en la bienvenida (punto 10): la hoja del email ya viene marcada
  await page.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await page.getByRole("button", { name: "Continuar con email" }).click();
  const panel = page.getByRole("dialog", { name: "Crea tu cuenta gratis" });
  await expect(panel.getByRole("checkbox", { name: "Tengo 18 años o más" })).toBeChecked();
  await panel.getByLabel("Tu email").fill(`e2e-${crypto.randomUUID()}@prueba.local`);
  await panel.getByRole("button", { name: "Continuar con email" }).click();
  await expect(page.getByText("Cuenta creada")).toBeVisible();

  await page.goto("/perfil");
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByRole("button", { name: "Enviarme el enlace" }).click();
  await expect(dialogo.getByText(/^Te hemos enviado un enlace a e2e-/)).toBeVisible();
  await expect(dialogo.getByLabel("Escribe BORRAR para confirmar")).toHaveCount(0);

  // el acceso local apunta el «enlace» del correo en el dispositivo; se abre como lo abriría el usuario
  const enlace = await page.evaluate(() => localStorage.getItem("acceso-local-enlace"));
  expect(enlace).toMatch(/^\/acceso\/email\?borrar=1&/);
  await page.goto(enlace!);
  await expect(page.getByRole("dialog").getByLabel("Escribe BORRAR para confirmar")).toBeVisible();
  // recargar no vuelve a abrir BORRAR (el aviso del enlace se usa una vez): hay que pedir otro enlace
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Perfil" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Enviarme el enlace" }).click();
  await expect(page.getByRole("dialog").getByText(/^Te hemos enviado un enlace a e2e-/)).toBeVisible();
  await page.goto((await page.evaluate(() => localStorage.getItem("acceso-local-enlace")))!);
  const confirmar = page.getByRole("dialog");
  await confirmar.getByLabel("Escribe BORRAR para confirmar").fill("BORRAR");
  await confirmar.getByRole("button", { name: "Borrar para siempre" }).click();
  await expect(page).toHaveURL(/\/bienvenida$/);
});
