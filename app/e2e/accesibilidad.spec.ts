import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { empezar, fijarModo } from "./ayudas";

async function fallosGraves(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.nodes.length})`);
}

for (const modo of ["oscuro", "claro"] as const) {
  test.describe(`modo ${modo}`, () => {
    test.beforeEach(({ context }) => fijarModo(context, modo));

    for (const ruta of ["/", "/entrenar", "/ajustes", "/legal"]) {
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
