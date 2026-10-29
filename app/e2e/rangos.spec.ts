import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar } from "./ayudas";

// Necesita los jugadores de prueba en el D1 local: npm run sembrar-rankings -w @app/api (spec del hito 8, §13).

test("un registrado responde en Entrenar sin ver puntos, y la tarjeta de Inicio le pide su primer examen", async ({ page, context }, info) => {
  await comoRegistrado(context);
  await empezar(page);
  if (info.project.name === "ordenador") await page.keyboard.press("s");
  else await page.getByRole("button", { name: /Entraría/ }).first().click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await expect(page.getByLabel(/^(\+\d+|−\d+|±0) puntos$/)).toHaveCount(0);   // Entrenar no puntúa (spec del 2026-10-29, §4.6)
  await page.goto("/");
  const tarjeta = page.getByRole("link", { name: /Sin rango/ });
  await expect(tarjeta).toBeVisible();
  await expect(tarjeta).toContainText("Haz tu primer examen para tener rango.");
});

test("elige apodo, se inscribe en el competitivo, sale en su ranking y en Inicio y, al ocultarse, desaparece", async ({ page, context }) => {
  await comoRegistrado(context);
  const apodo = `e2e_${Math.random().toString(36).slice(2, 10)}`;
  await page.goto("/ajustes");
  await page.getByLabel("Apodo").fill(apodo);
  await expect(page.getByText("Disponible")).toBeVisible();
  await page.getByRole("button", { name: "Guardar apodo" }).click();
  await expect(page.getByText(/^Podrás cambiarlo el /)).toBeVisible();

  await page.goto("/fondeo");
  await page.getByRole("radio", { name: "Competitivo" }).click();
  await expect(page.getByRole("searchbox")).toHaveCount(0);   // ni activos ni estilo: los mismos para todos
  await page.getByRole("button", { name: "Inscribirme" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Inscribirme" }).click();
  await expect(page).toHaveURL(/\/fondeo\/competitivo$/);
  await expect(page.getByText("Setup 1", { exact: true })).toBeVisible();
  await expect(page.getByText("0/10 días")).toBeVisible();
  await page.getByRole("button", { name: /^Entrar con / }).click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await expect(page.getByText("1/10 días")).toBeVisible();
  await expect(page.getByText("1/50 setups")).toBeVisible();

  // la lista pasa 5 minutos en la caché del Worker (decisión 7 del plan); tu fila se calcula al momento
  await page.goto("/rankings");
  await page.getByRole("radio", { name: "Competitivo" }).click();
  await expect(page.getByRole("list", { name: "Competitivo" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Tu fila" })).toContainText(/Eres el \d+\.º de \d+/);
  await expect(page.getByRole("status", { name: "Tu fila" })).toContainText("Para clasificar: 1/10 días · 1/50 setups");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Competitivo/ })).toContainText(/\d+\.º de \d+/);

  await page.goto("/ajustes");
  await page.getByRole("switch", { name: "Ocultarme de los rankings" }).click();
  await expect(page.getByRole("switch", { name: "Ocultarme de los rankings" })).toBeChecked();
  await page.goto("/rankings");
  await page.getByRole("radio", { name: "Competitivo" }).click();
  await expect(page.getByRole("status", { name: "Tu fila" })).toContainText(/Estarías el \d+\.º/);
});

test("los perfiles públicos de otros jugadores: uno privado y uno público", async ({ page, context }) => {
  await comoRegistrado(context);
  await page.goto("/jugador/Toro_Toro0");   // local-prueba-00: privada
  await expect(page.getByRole("heading", { level: 1, name: "Toro_Toro0" })).toBeVisible();
  await expect(page.getByRole("list", { name: "En los rankings" })).toBeVisible();
  await expect(page.getByText("Retos de fondeo")).toHaveCount(0);
  await page.goto("/jugador/oso_toro1");    // local-prueba-01: pública, con otras mayúsculas
  await expect(page.getByRole("heading", { level: 1, name: "Oso_Toro1" })).toBeVisible();
  await expect(page.getByText("Retos de fondeo")).toBeVisible();
  await page.goto("/jugador/nadie_existe_x");
  await expect(page.getByText("Este perfil no está disponible")).toBeVisible();
});

test("el invitado solo ve el candado en Rankings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await page.goto("/rankings");
  await expect(page.getByText("Regístrate gratis para desbloquear")).toBeVisible();
});
