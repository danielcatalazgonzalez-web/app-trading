import path from "node:path";
import { expect, test } from "@playwright/test";
import { fijarModo, googleDePrueba, registrarseConGoogle } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-5");

test("capturas de las pantallas del hito 5 @capturas", async ({ page, context }, info) => {
  const foto = (nombre: string) => page.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.png`), fullPage: true });
  await fijarModo(context, info.project.name.endsWith("claro") ? "claro" : "oscuro");
  await googleDePrueba(context, `capturas-${crypto.randomUUID()}@prueba.local`);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Crea tu cuenta gratis" })).toBeVisible();
  await foto("01-bienvenida");
  await page.getByRole("button", { name: "Continuar con Google" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await foto("02-panel-registro");
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();

  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await page.goto("/entrenar");
  await expect(page.getByText("Te quedan 20 de 20 setups de prueba")).toBeVisible();
  await foto("03-entrenar-invitado");
  await page.goto("/perfil");
  await expect(page.getByRole("button", { name: "Crea tu cuenta gratis" })).toBeVisible();
  await foto("04-perfil-invitado");

  await page.route("**/api/yo", async (ruta) => ruta.fulfill({ json: { id: "u", anonimo: true, respondidos: 20, mayorEdad: false } }));
  await page.goto("/entrenar");
  await expect(page.getByRole("heading", { name: "Has usado tus 20 setups de prueba" })).toBeVisible();
  await foto("05-limite-invitado");
  await page.unroute("**/api/yo");
  await page.goto("/perfil");

  await registrarseConGoogle(page);
  await expect(page.getByText("Cuenta creada")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  await foto("06-perfil-registrado");

  await page.goto("/entrenar");
  await page.getByRole("radio", { name: /Examen/ }).click();
  await foto("07-entrenar-examen");
  await page.getByRole("button", { name: /Empezar examen/ }).click();
  await expect(page.getByText("Examen · 1 / 30")).toBeVisible();
  await page.locator("canvas").first().waitFor();
  await page.waitForTimeout(500);
  await foto("08-ejercicio-examen");
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByText(`Examen · ${i} / 30`)).toBeVisible();
    await page.getByRole("button", { name: i % 2 ? /^Comprar/ : /^No operar/ }).click();   // el examen es de nivel 2
  }
  await page.getByRole("button", { name: "Terminar ahora" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Terminar el examen" }).click();
  await expect(page.getByRole("heading", { name: "Revisión del examen" })).toBeVisible();
  await foto("09-revision");
  await page.getByRole("list", { name: "Repaso" }).getByRole("link").first().click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await page.waitForTimeout(3500);
  await foto("10-repaso");

  await page.goto("/progreso");
  await expect(page.getByRole("heading", { name: "Progreso" })).toBeVisible();
  await foto("11-progreso");
  await page.goto("/examenes");
  await expect(page.getByText("Incompleto")).toBeVisible();
  await foto("12-historial");
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await foto("13-borrar-cuenta");
});
