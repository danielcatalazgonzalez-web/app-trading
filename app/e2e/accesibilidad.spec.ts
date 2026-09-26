import { expect, test } from "@playwright/test";
import { comoRegistrado, empezar, fallosGraves, fijarModo } from "./ayudas";

for (const modo of ["oscuro", "claro"] as const) {
  test.describe(`modo ${modo}`, () => {
    test.beforeEach(async ({ context }) => {
      await fijarModo(context, modo);
      await comoRegistrado(context);
    });

    for (const ruta of ["/", "/entrenar", "/ajustes", "/legal", "/bienvenida", "/perfil", "/progreso", "/examenes"]) {
      test(`sin fallos graves de accesibilidad en ${ruta}`, async ({ page }) => {
        await page.goto(ruta);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await fallosGraves(page)).toEqual([]);
      });
    }

    test("sin fallos graves de accesibilidad en el ejercicio y en el resultado", async ({ page }) => {
      await empezar(page, { nivel: 1, tamano: 10 });
      expect(await fallosGraves(page)).toEqual([]);
      await page.getByRole("button", { name: /^Entraría/ }).click();
      await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
      expect(await fallosGraves(page)).toEqual([]);
    });
  });
}
