import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar, jugarDiario, progreso, responderYSeguir, vigilarDiario } from "./ayudas";

test("un registrado juega el reto de hoy con el teclado, sin que se revele nada, y ve el resultado, el repaso y el historial", async ({ page, context }) => {
  await comoRegistrado(context);
  const fugas = vigilarDiario(page);
  await page.goto("/");
  await expect(page.getByText(/^Reto #\d+ · 5 setups$/)).toBeVisible();
  await page.getByRole("link", { name: "Jugar", exact: true }).click();   // no «Elige un apodo para jugar el torneo»
  await jugarDiario(page, { ir: false });
  await expect(page.getByRole("img", { name: /^El \d+\s% entró$/ }).first()).toBeVisible();
  await expect(page.getByText("1 día", { exact: true })).toBeVisible();
  await expect(page.getByText("Máxima: 1")).toBeVisible();
  expect(fugas).toEqual([]);
  await page.getByRole("link", { name: /^Setup 1 / }).click();
  await expect(page.getByText(/^Setup 1 · /)).toBeVisible();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Hecho · ver resultados" })).toBeVisible();
  await page.goto("/diarios");
  await expect(page.getByText(/^Reto #\d+ · \d+ \S+ \d{4}$/)).toBeVisible();
});

test("el invitado con sus 20 setups de prueba gastados juega el reto, que no le gasta ninguno, y ve «Regístrate gratis para no perder tu racha»", async ({ page }, info) => {
  const teclado = info.project.name === "ordenador";
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
  await expect(page).toHaveURL(/\/$/);
  for (let tanda = 0; tanda < 2; tanda++) {   // sus 20, en dos tandas de 10
    await empezar(page, { nivel: 1, tamano: 10 });
    const [, total] = await progreso(page);
    for (let i = 0; i < total; i++) await responderYSeguir(page, { teclado, tecla: "d", boton: /^Dudo/ });
    await expect(page.getByRole("heading", { name: "Sesión terminada" })).toBeVisible();
  }
  await jugarDiario(page);
  await expect(page.getByText("Regístrate gratis para no perder tu racha")).toBeVisible();
  await page.goto("/entrenar");
  await expect(page.getByRole("heading", { name: "Has usado tus 20 setups de prueba" })).toBeVisible();
});

test("compartir sin Web Share copia el texto de la tarjeta; la imagen es un PNG de 1080 × 1080", async ({ page, context }) => {
  await comoRegistrado(context);
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (t: string) => { (window as unknown as { copiado: string }).copiado = t; } }, configurable: true,
    });
  });
  await jugarDiario(page);
  await page.getByRole("button", { name: "Compartir" }).click();
  await expect(page.getByRole("button", { name: "Copiado" })).toBeVisible();
  const texto = await page.evaluate(() => (window as unknown as { copiado: string }).copiado);
  expect(texto).toMatch(/^¿Tú entrarías\? · Reto #\d+ [🟩🟥⬜]{5} [+−]?\d+,\d R\nhttp:\/\/localhost:8787$/u);
  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar imagen" }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^reto-\d+\.png$/);
  const png = await readFile(await descarga.path());
  expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1080]);   // ancho y alto (cabecera IHDR)
});
