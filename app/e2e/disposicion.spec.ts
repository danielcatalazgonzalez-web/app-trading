import { type Page, expect, test } from "@playwright/test";
import { comoRegistrado, empezar, empezarReto } from "./ayudas";

// cada tamaño con su cuenta: el segundo reto no se puede empezar con el primero a medias
for (const [ancho, alto] of [[1366, 768], [1280, 720]]) {
  test(`en un portátil de ${ancho}×${alto} se ve el gráfico del reto entero, sin el panel de riesgo encima (auditoría del 2026-11-04, §6.5.1)`, async ({ page, context }, info) => {
    test.skip(info.project.name !== "ordenador", "es la pantalla de un portátil");
    await comoRegistrado(context);
    await page.setViewportSize({ width: ancho, height: alto });
    await empezarReto(page);
    const panel = page.getByRole("group", { name: "Tu decisión" });
    await expect(panel).toBeVisible();
    const medidas = await page.evaluate(() => {
      const g = [...document.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 200)[0];
      return { arriba: g.top, abajo: g.bottom, izquierda: g.left, derecha: g.right, alto: innerHeight };
    });
    const p = (await panel.boundingBox())!;
    // antes: el gráfico empezaba a 480 px y el panel, fijo abajo, dejaba ver 102 px de 392 (54 en 1280×720)
    expect(medidas.abajo, "el gráfico cabe sin bajar").toBeLessThanOrEqual(medidas.alto);
    const solapan = p.x < medidas.derecha && medidas.izquierda < p.x + p.width && p.y < medidas.abajo && medidas.arriba < p.y + p.height;
    expect(solapan, "el panel no tapa el gráfico").toBe(false);
  });
}

test("en un portátil de 1280×800, el gráfico grande de Entrenar acaba encima de la barra de decisión, sin bajar (arreglo 5)", async ({ page, context }, info) => {
  test.skip(info.project.name !== "ordenador", "es la pantalla de un portátil");
  await comoRegistrado(context);
  await page.setViewportSize({ width: 1280, height: 800 });
  await empezar(page);
  const grafico = page.locator("figure").filter({ has: page.getByRole("group", { name: "Temporalidad del gráfico 1" }) });
  const barra = page.getByRole("group", { name: "Tu decisión" });
  await expect(grafico.locator("canvas").first()).toBeVisible();
  // quietos: la barra sube desde abajo hasta su sitio y el gráfico entra con un pequeño desplazamiento
  await expect.poll(async () => {
    const b = (await barra.boundingBox())!;
    return Math.round(b.y + b.height);
  }).toBe(800);
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY));
  expect(await page.evaluate(() => scrollY), "sin bajar la página").toBe(0);
  const g = (await grafico.boundingBox())!;
  const b = (await barra.boundingBox())!;
  // antes: el gráfico acababa en y = 826 y la barra empezaba en y = 711: tapaba 115 px, con el stop o el objetivo
  expect(g.y + g.height, `el gráfico acaba en y = ${Math.round(g.y + g.height)}; la barra empieza en y = ${Math.round(b.y)}`)
    .toBeLessThanOrEqual(b.y);
});

test("en un móvil pequeño, Inicio se abre arriba aunque se entre desde la bienvenida bajada (auditoría del 2026-11-04, §3.4.1)", async ({ page }, info) => {
  test.skip(info.project.name !== "movil", "pasa en el móvil");
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/bienvenida");
  const entrar = page.getByRole("button", { name: /Entrar sin cuenta/ });
  await expect(entrar).toBeVisible();
  // como quien la lee entera: baja hasta el final (en la auditoría, 323 px)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await entrar.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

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
