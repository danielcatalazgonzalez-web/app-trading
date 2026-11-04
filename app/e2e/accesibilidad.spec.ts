import { expect, test } from "@playwright/test";
import { comoRegistrado, conPixelesFalsos, empezar, empezarReto, fallosGraves, fijarModo, jugarDiario, sembrarCompetir, semanaTorneo } from "./ayudas";

// el resultado de la semana pasada, sembrado (los jugadores de sembrar-rankings y los del torneo); el torneo y los duelos,
// jugando, se miran en competir.spec.ts
test.beforeAll(sembrarCompetir);

for (const modo of ["oscuro", "claro"] as const) {
  test.describe(`modo ${modo}`, () => {
    test.beforeEach(async ({ context }) => {
      await fijarModo(context, modo);
      await comoRegistrado(context);
    });

    for (const ruta of ["/", "/entrenar", "/ajustes", "/legal", "/bienvenida", "/perfil", "/progreso", "/examenes", "/fondeo", "/fondeos",
      "/rankings", "/rango", "/jugador/Oso_Toro1", "/competir", `/competir/semanal/${semanaTorneo().anterior}`, "/jugador/Toro_Toro0",
      "/legal/privacidad", "/legal/competiciones"]) {
      test(`sin fallos graves de accesibilidad en ${ruta}`, async ({ page }) => {
        await page.goto(ruta);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await fallosGraves(page)).toEqual([]);
      });
    }

    test("sin fallos graves de accesibilidad con el aviso de cookies abierto", async ({ page, context }) => {
      await conPixelesFalsos(context);
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Aviso de cookies" })).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
      await page.goto("/ajustes");
      await expect(page.getByRole("region", { name: "Aviso de cookies" })).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
    });

    test("sin fallos graves de accesibilidad en el reto diario: jugar, resultado, historial y avisos", async ({ page }) => {
      await page.goto("/diario");
      await expect(page.getByText(/^Reto #\d+ · Setup 1 de 5$/)).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
      await jugarDiario(page, { ir: false });
      expect(await fallosGraves(page)).toEqual([]);
      await page.goto("/diarios");
      await expect(page.getByRole("heading", { level: 1, name: "Retos diarios" })).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
      await page.goto("/ajustes");
      await expect(page.getByRole("heading", { level: 2, name: "Avisos del reto diario" })).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
    });

    test("sin fallos graves de accesibilidad en el reto de fondeo: jugar, resultado y final", async ({ page }) => {
      await empezarReto(page);
      expect(await fallosGraves(page)).toEqual([]);
      await page.getByRole("button", { name: /^Entrar con 1\s%/ }).click();
      await expect(page.getByText(/^Saldo [\d.]+\s\$$/)).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
      await page.getByRole("button", { name: "Abandonar reto" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Abandonar" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "No superado" })).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
    });

    test("sin fallos graves de accesibilidad en el menú de indicadores, buscando", async ({ page }) => {
      await empezar(page, { nivel: 1, tamano: 10 });
      await page.getByRole("button", { name: "+ Indicador" }).click();
      await page.getByRole("searchbox", { name: "Buscar indicador" }).fill("osc");
      await expect(page.getByRole("heading", { level: 3, name: "Osciladores" })).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
    });

    test("sin fallos graves de accesibilidad en el ejercicio y en el resultado", async ({ page }) => {
      await empezar(page, { nivel: 1, tamano: 10 });
      expect(await fallosGraves(page)).toEqual([]);
      await page.getByRole("button", { name: /^Entraría/ }).click();
      await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
    });
  });
}
