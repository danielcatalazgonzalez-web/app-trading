import { expect, test } from "@playwright/test";
import { empezar, entrarSinCuenta, googleDePrueba, progreso, registrarseConGoogle, responderYSeguir } from "./ayudas";

test("invitado: 20 setups de prueba en dos tandas de 10; después, registrarse conserva lo jugado", async ({ page, context }, info) => {
  const teclado = info.project.name === "ordenador";
  await googleDePrueba(context, `e2e-${crypto.randomUUID()}@prueba.local`);
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await entrarSinCuenta(page);
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/entrenar");
  await expect(page.getByText("Te quedan 20 de 20 setups de prueba")).toBeVisible();
  await page.getByRole("radio", { name: /Dirección/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Regístrate gratis para usar el nivel 2");
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await page.getByRole("radio", { name: /^20/ }).click();   // más de 10 por sesión lleva candado
  await expect(page.getByRole("dialog")).toContainText("Regístrate gratis para sesiones de más de 10 setups");
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();

  for (const esperado of [10, 10]) {   // dos tandas de 10
    await empezar(page, { nivel: 1, tamano: 10 });
    const [, total] = await progreso(page);
    expect(total).toBe(esperado);
    for (let i = 0; i < total; i++) await responderYSeguir(page, { teclado, tecla: "d", boton: /^Dudo/ });
    await expect(page.getByRole("heading", { name: "Sesión terminada" })).toBeVisible();
  }

  await page.goto("/entrenar");
  await expect(page.getByRole("heading", { name: "Has usado tus 20 setups de prueba" })).toBeVisible();
  await registrarseConGoogle(page);
  await expect(page.getByText("Cuenta creada")).toBeVisible();

  await page.goto("/progreso");
  await expect(page.getByRole("region", { name: "Con todo lo que has jugado" }).getByText("20 decisiones")).toBeVisible();
});

test("invitado: borra una sesión a medias desde Inicio y no pierde setups de prueba", async ({ page, context }, info) => {
  await googleDePrueba(context, `e2e-${crypto.randomUUID()}@prueba.local`);
  await page.goto("/");
  await entrarSinCuenta(page);
  await empezar(page, { nivel: 1, tamano: 10 });
  for (let i = 0; i < 2; i++) await responderYSeguir(page, { teclado: info.project.name === "ordenador", tecla: "d", boton: /^Dudo/ });

  await page.goto("/");
  const lista = page.getByRole("list", { name: "Sesiones a medias" });
  await lista.getByRole("button", { name: "Borrar la sesión 1" }).click();
  const dialogo = page.getByRole("dialog", { name: "¿Borrar la sesión 1?" });
  await expect(dialogo).toContainText("Lo que ya has respondido sigue contando en tu progreso");
  await dialogo.getByRole("button", { name: "Borrar" }).click();
  await expect(lista).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(lista).toHaveCount(0);

  await page.goto("/entrenar");
  await expect(page.getByText("Te quedan 18 de 20 setups de prueba")).toBeVisible();   // los 8 que faltaban no se gastan
});

test("invitado: confirma «Tengo 18 años o más» antes de jugar; desde un enlace vuelve a donde iba y no se le vuelve a pedir", async ({ page }) => {
  await page.goto("/entrenar");
  await expect(page).toHaveURL(/\/bienvenida$/);
  // sin la casilla no entra, y lo dice (prueba en el navegador del 2026-12-07, punto 9: antes, el botón gris no decía nada)
  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Marca que tienes 18 años o más" })).toBeVisible();
  await expect(page).toHaveURL(/\/bienvenida$/);
  const guardada = page.waitForResponse((r) => r.url().endsWith("/api/yo") && r.request().method() === "PUT");
  await entrarSinCuenta(page);
  expect((await guardada).status()).toBe(204);
  await expect(page).toHaveURL(/\/entrenar$/);
  await expect(page.getByText("Te quedan 20 de 20 setups de prueba")).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("edad-pendiente"));   // lo que vale es lo que guardó la API
  await page.reload();
  await expect(page.getByText("Te quedan 20 de 20 setups de prueba")).toBeVisible();
  await expect(page).toHaveURL(/\/entrenar$/);
});

// Prueba en el navegador del 2026-12-07, punto 8: cada visita así entraba como anónimo y daba de alta un invitado (3
// peticiones a la API y 11 filas escritas), aunque se fuera sin tocar nada.
test("una visita que solo mira la bienvenida (y lee la privacidad) no llama a la API; «Entrar sin cuenta» crea el invitado", async ({ page }) => {
  const peticiones: string[] = [];
  page.on("request", (peticion) => {
    const { pathname } = new URL(peticion.url());
    if (pathname.startsWith("/api/")) peticiones.push(`${peticion.method()} ${pathname}`);
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.waitForTimeout(3_000);   // antes, la cuenta se preparaba justo después del primer pintado
  await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Privacidad" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacidad" })).toBeVisible();   // con el contador del invitado
  await page.goBack();
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.waitForTimeout(1_000);
  expect(peticiones).toEqual([]);

  await entrarSinCuenta(page);
  await expect(page).toHaveURL(/\/$/);
  expect(peticiones).toContain("POST /api/alta");
});
