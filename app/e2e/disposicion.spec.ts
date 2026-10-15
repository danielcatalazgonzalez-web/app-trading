import { type Page, expect, test } from "@playwright/test";
import { comoRegistrado } from "./ayudas";

const PANTALLAS: [string, string][] = [
  ["/entrenar", "Entrenar"], ["/perfil", "Perfil"], ["/progreso", "Progreso"], ["/examenes", "Historial de exámenes"],
  ["/fondeo", "Reto de fondeo"], ["/fondeos", "Retos de fondeo"], ["/ajustes", "Ajustes"], ["/legal", "Legal"], ["/no-existe", "Aquí no hay nada"],
];

/** Hueco a la izquierda y a la derecha del contenido de la pantalla, y su ancho (sin la barra de desplazamiento). */
async function medir(page: Page) {
  const caja = (await page.locator("main > section, main > article").first().boundingBox())!;
  const ancho = await page.evaluate(() => document.documentElement.clientWidth);
  return { izquierda: caja.x, derecha: ancho - caja.x - caja.width, ancho: Math.round(caja.width) };
}

test("en el ordenador, las pantallas van centradas y con el mismo ancho; Inicio, a todo el ancho", async ({ page, context }, info) => {
  test.skip(info.project.name !== "ordenador", "en el móvil todas ocupan el ancho de la pantalla");
  await comoRegistrado(context);
  const anchos = new Set<number>();
  for (const [ruta, titulo] of PANTALLAS) {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    const { izquierda, derecha, ancho } = await medir(page);
    expect(Math.abs(izquierda - derecha), `${ruta} centrada`).toBeLessThan(2);
    anchos.add(ancho);
  }
  expect([...anchos]).toHaveLength(1);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const inicio = await medir(page);
  expect(inicio.ancho).toBeGreaterThan([...anchos][0]);
});
