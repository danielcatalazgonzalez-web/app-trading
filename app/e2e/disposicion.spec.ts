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

test("en Perfil, un email largo sin guiones se parte dentro de su tarjeta, sin salirse de la pantalla", async ({ page, context }) => {
  await comoRegistrado(context, `unnombremuylargodecorreo${Date.now()}@prueba.local`);
  await page.goto("/perfil");
  const email = page.getByText(/^unnombremuylargodecorreo\d+@prueba\.local$/);
  await expect(email).toBeVisible();
  const [texto, tarjeta] = await email.evaluate((e) => [e.getBoundingClientRect().right, e.parentElement!.getBoundingClientRect().right]);
  expect(texto).toBeLessThanOrEqual(tarjeta);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("en modo oscuro, el velo de un diálogo oscurece la pantalla (no la aclara) y el diálogo lleva su borde", async ({ page, context }) => {
  await comoRegistrado(context);   // el modo oscuro es el de por defecto
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toBeVisible();
  // el color calculado puede venir en oklab: se pinta en un lienzo de 1×1 para leerlo en RGB
  const [r, g, b, a] = await page.locator("div.fixed.inset-0[data-state='open']").evaluate((e) => {
    const lienzo = document.createElement("canvas").getContext("2d")!;
    lienzo.fillStyle = getComputedStyle(e).backgroundColor;
    lienzo.fillRect(0, 0, 1, 1);
    return [...lienzo.getImageData(0, 0, 1, 1).data];
  });
  expect(Math.max(r, g, b), `velo rgba(${r}, ${g}, ${b}, ${a})`).toBeLessThan(40);
  expect(a, "opacidad del velo (0-255)").toBeGreaterThanOrEqual(128);
  expect(await dialogo.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("1px");
});
