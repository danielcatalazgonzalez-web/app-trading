import { rmSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, type Locator, type Page, type TestInfo, expect, test } from "@playwright/test";
import { comoRegistrado, entrarSinCuenta, jugarDiario, progreso, responderYSeguir } from "./ayudas";

/**
 * Capturas de antes y después de los arreglos 1a y 2 a 7 de la prueba en el navegador (docs/simulacion-en-navegador.md),
 * en el móvil y en el portátil (playwright.capturas-arreglos.config.ts). El mismo guion vale para las dos fases: busca
 * por textos que los arreglos no cambian y espera a títulos que no cambian. Cada escena, con su invitado o su cuenta.
 */

/** Dónde van las fotos de la fase (CAPTURAS_FASE): docs/capturas/arreglos-2026-12-07/<antes|despues>. */
function carpeta(): string {
  const fase = process.env.CAPTURAS_FASE;
  if (fase !== "antes" && fase !== "despues") throw new Error(`CAPTURAS_FASE tiene que ser «antes» o «despues» (ahora: ${fase ?? "sin definir"}).`);
  return path.resolve(import.meta.dirname, "../../docs/capturas/arreglos-2026-12-07", fase);
}

/** `<nn>-<escena>-<proyecto>.jpg`, para ponerlas una al lado de otra con las de la otra fase. */
const fichero = (info: TestInfo, nombre: string) => path.join(carpeta(), `${nombre}-${info.project.name}.jpg`);

/**
 * Con la pantalla quieta: acaban las animaciones del navegador (entradas escalonadas y transiciones de CSS; las que no
 * acaban nunca no se esperan) y, por las de motion (la barra de decisión no usa esa API), medio segundo más.
 */
async function quieta(page: Page) {
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY), null, { timeout: 10_000 })
    .catch(() => undefined);   // si alguna no acaba, la foto sale igual
  await page.waitForTimeout(500);
}

/**
 * Los gráficos que haya, pintados: algún lienzo grande con algo más que el fondo (velas, líneas). Los de los ejes son
 * estrechos o bajos y la capa de la cruz es transparente; sin lienzos, nada que esperar.
 */
async function graficosPintados(page: Page) {
  await page.waitForFunction(() => {
    const grandes = [...document.querySelectorAll("canvas")].filter((c) => c.width >= 100 && c.height >= 100);
    return grandes.length === 0 || grandes.some((c) => {
      try {
        const p = c.getContext("2d")?.getImageData(0, 0, c.width, c.height).data;
        if (!p) return false;
        for (let i = 4; i < p.length; i += 4 * 61) if (p[i] !== p[0] || p[i + 1] !== p[1] || p[i + 2] !== p[2] || p[i + 3] !== p[3]) return true;
      } catch {
        // un lienzo que no se deja leer no cuenta
      }
      return false;
    });
  }, null, { timeout: 15_000 });
}

/** Foto de la ventana (no de la página entera), en JPEG de calidad 70, con la pantalla quieta y los gráficos pintados. */
async function foto(page: Page, info: TestInfo, nombre: string) {
  await page.mouse.move(0, 0);   // el ratón, fuera: encima del gráfico pinta la cruz con su precio
  // los avisos breves se van solos a los 4 s («¡Subes a Intermedio II!» al cerrar el primer examen tapaba el repaso)
  await expect(page.locator("div.fixed[aria-live=polite] > [role=status]")).toHaveCount(0, { timeout: 8_000 }).catch(() => undefined);
  await graficosPintados(page);
  await quieta(page);
  await page.screenshot({ path: fichero(info, nombre), type: "jpeg", quality: 70 });
}

/** Baja hasta dejar `elemento` arriba del todo, con `aire` px encima (para que se vea también su título). */
async function arriba(elemento: Locator, aire: number) {
  await elemento.evaluate((e, px) => {
    e.scrollIntoView({ block: "start" });
    window.scrollBy(0, -px);
  }, aire);
}

/** ¿Se ve entera, sin bajar y sin la barra fija de decisión encima? */
async function enteraALaVista(page: Page, elemento: Locator): Promise<boolean> {
  const caja = await elemento.boundingBox();
  const barra = await page.locator("[data-barra-abajo]").first().boundingBox();
  const alto = page.viewportSize()!.height;
  return !!caja && caja.y >= 0 && caja.y + caja.height <= Math.min(alto, barra?.y ?? alto);
}

/** Invitado nuevo: la bienvenida, «Tengo 18 años o más» y «Entrar sin cuenta», hasta Inicio. */
async function invitadoNuevo(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await entrarSinCuenta(page);
  await expect(page).toHaveURL(/\/$/);
}

/** Entrenar cargado: el título, el botón de empezar y, en Entrenamiento, el contador del catálogo. */
async function entrenarListo(page: Page) {
  await expect(page.getByRole("heading", { level: 1, name: "Entrenar" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Empezar/ })).toBeVisible();
  if (await page.getByRole("radio", { name: /^Entrenamiento/ }).isChecked()) await expect(page.getByText(/estos filtros/)).toBeVisible();
}

/** Entrenar con lo que venga por defecto: «Empezar» y el primer setup en pantalla, con su barra lista. */
async function empezarEntrenamiento(page: Page) {
  await page.goto("/entrenar");
  await entrenarListo(page);
  const empezar = page.getByRole("button", { name: /^Empezar/ });
  await expect(empezar).toBeEnabled();
  await empezar.click();
  await expect(page).toHaveURL(/\/sesion$/);
  const barra = page.getByRole("group", { name: "Tu decisión" });
  await expect(barra).toHaveCount(1);
  await expect(barra.getByRole("button").first()).toBeEnabled();
}

// `npm run capturas` busca /@capturas/, que también casaría con @capturas-arreglos: las escenas solo se declaran con su
// config, que pone esta marca
if (process.env.CAPTURAS_ARREGLOS === "1") {
  // la cuenta de mentira de la escena, que se olvida al acabar (pase o falle)
  let cuenta: string | null = null;

  /** Cuenta nueva registrada, sin apodo, con un email que se reconoce: capturas-<fase>-<proyecto>-<escena>@prueba.local. */
  const cuentaNueva = async (context: BrowserContext, info: TestInfo, escena: string) => {
    cuenta = `capturas-${process.env.CAPTURAS_FASE}-${info.project.name}-${escena}@prueba.local`;
    await comoRegistrado(context, cuenta);
  };

  test.afterEach(async ({ request }) => {
    if (!cuenta) return;
    const respuesta = await request.post("/api/dev/cuenta", { data: { accion: "olvidar", email: cuenta } });
    cuenta = null;
    expect(respuesta.ok(), "olvidar la cuenta de mentira").toBe(true);
  });

  test("01-tarjeta-spread: el primer setup del reto diario, antes de decidir @capturas-arreglos", async ({ page }, info) => {
    await invitadoNuevo(page);
    await page.getByRole("link", { name: "Jugar", exact: true }).click();
    await expect(page.getByText(/^Reto #\d+ · Setup 1 de 5$/)).toBeVisible();
    const barra = page.getByRole("group", { name: "Tu decisión" });
    await expect(barra).toHaveCount(1);
    await expect(barra.getByRole("button").first()).toBeEnabled();
    await expect(page.locator("figure canvas").first()).toBeVisible();   // el gráfico del setup (la foto espera a que esté pintado)
    await foto(page, info, "01-tarjeta-spread");

    // la tarjeta del setup: la que tiene stop, objetivo y ratio
    const tarjeta = page.locator("dl", { has: page.getByText("Ratio", { exact: true }) }).locator("xpath=..");
    console.log(`[01 ${info.project.name}] tarjeta: ${(await tarjeta.innerText()).replace(/\s+/g, " ")}`);
    // en el móvil, si la tarjeta no se ve entera, además la tarjeta sola (y si se ve, que no quede una de otra vez)
    const sola = fichero(info, "01b-tarjeta-spread");
    if (info.project.name === "movil" && !(await enteraALaVista(page, tarjeta))) await tarjeta.screenshot({ path: sola, type: "jpeg", quality: 70 });
    else rmSync(sola, { force: true });
  });

  test("02-resumen-entrenar: el resumen de una sesión de 10, todo «Entraría» @capturas-arreglos", async ({ page }, info) => {
    await invitadoNuevo(page);
    await empezarEntrenamiento(page);
    const [, total] = await progreso(page);
    for (let i = 0; i < total; i++) await responderYSeguir(page, { teclado: info.project.name === "portatil", tecla: "s", boton: /^Entraría/ });
    await expect(page.getByRole("heading", { level: 1, name: "Sesión terminada" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));   // la parte de arriba: las cuatro cifras
    await foto(page, info, "02-resumen-entrenar");
  });

  test("03-revision-examen: «Tus números» y el repaso de un examen de 30 @capturas-arreglos", async ({ page, context }, info) => {
    await cuentaNueva(context, info, "03-revision-examen");
    await page.goto("/");
    await page.getByText("Haz un examen", { exact: true }).click();
    await expect(page).toHaveURL(/\/entrenar$/);
    await page.getByRole("button", { name: "Empezar examen de 30" }).click();
    // nivel 2: Comprar, Vender y No operar por turnos (en el portátil, con sus atajos C, V y N). Si el servidor pide
    // responder antes el anterior del mismo activo (403 previsto), la app espera sola: aquí solo se espera al siguiente.
    const teclas = ["c", "v", "n"];
    const botones = [/^Comprar/, /^Vender/, /^No operar/];
    for (let i = 1; i <= 30; i++) {
      await expect(page.getByText(`Examen · ${i} / 30`)).toBeVisible();
      const barra = page.getByRole("group", { name: "Tu decisión" });
      await expect(barra).toHaveCount(1);
      await expect(barra.getByRole("button").first()).toBeEnabled();
      if (info.project.name === "portatil") await page.keyboard.press(teclas[(i - 1) % 3]);
      else await barra.getByRole("button", { name: botones[(i - 1) % 3] }).click();
      if (i < 30) await expect(page.getByText(`Examen · ${i + 1} / 30`)).toBeVisible();
    }
    // la revisión se abre sola al cerrarse el examen
    await expect(page).toHaveURL(/\/examenes\/[0-9a-f-]+$/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Revisión del examen" })).toBeVisible();
    const numeros = page.getByRole("region", { name: "Tus números" });
    await expect(numeros).toContainText(/R\smedia/);
    await numeros.scrollIntoViewIfNeeded();
    await foto(page, info, "03a-revision-examen");

    const repaso = page.getByRole("list", { name: "Repaso" });
    await expect(repaso.getByRole("listitem")).toHaveCount(30);
    await arriba(repaso, 48);   // con su título
    await foto(page, info, "03b-revision-examen");
  });

  test("04-reto-diario-resultado: la lista de los 5 setups del reto de hoy @capturas-arreglos", async ({ page }, info) => {
    await invitadoNuevo(page);
    await jugarDiario(page);   // Entraría, No entraría y Dudo por turnos, hasta el resultado
    const lista = page.getByRole("list", { name: "Los 5 setups" });
    await expect(lista.getByRole("listitem")).toHaveCount(5);
    await lista.scrollIntoViewIfNeeded();
    // con la lista y su título arriba se ven las cinco filas (si no, en el móvil la quinta quedaba bajo la barra de abajo)
    await arriba(lista, 48);
    await foto(page, info, "04-reto-diario-resultado");
  });

  test("05-grafico-barra: el primer setup de Entrenar, sin bajar la página @capturas-arreglos", async ({ page }, info) => {
    await invitadoNuevo(page);
    await empezarEntrenamiento(page);
    await expect(page.locator("figure canvas").first()).toBeVisible();   // el gráfico del setup (la foto espera a que esté pintado)
    await foto(page, info, "05-grafico-barra");
    // dónde acaba el gráfico grande (la primera figure del panel) y dónde empieza la barra fija de decisión
    const grafico = (await page.locator("figure").first().boundingBox())!;
    const barra = (await page.locator("[data-barra-abajo]").first().boundingBox())!;
    const medidas = { graficoAbajo: Math.round(grafico.y + grafico.height), barraArriba: Math.round(barra.y), ventana: page.viewportSize()!.height };
    info.annotations.push({ type: "medidas", description: JSON.stringify(medidas) });
    console.log(`[05 ${info.project.name}] borde de abajo del gráfico grande: y = ${medidas.graficoAbajo}; borde de arriba de la barra: `
      + `y = ${medidas.barraArriba} (ventana de ${medidas.ventana} de alto; ${medidas.graficoAbajo > medidas.barraArriba
        ? `la barra tapa ${medidas.graficoAbajo - medidas.barraArriba} px` : "no se tapan"})`);
  });

  test("06-entrenar-tras-examen: Entrenar tras «Haz un examen» y al volver desde Inicio @capturas-arreglos", async ({ page, context }, info) => {
    await cuentaNueva(context, info, "06-entrenar-tras-examen");
    await page.goto("/");
    await page.getByText("Haz un examen", { exact: true }).click();
    await expect(page).toHaveURL(/\/entrenar$/);
    await entrenarListo(page);
    await foto(page, info, "06a-entrenar-tras-examen");

    // sin empezar nada: a Inicio y otra vez a Entrenar, con la barra de navegación
    const nav = page.getByRole("navigation", { name: "Principal" });
    await nav.getByRole("link", { name: "Inicio", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Haz un examen", { exact: true })).toBeVisible();
    await nav.getByRole("link", { name: "Entrenar", exact: true }).click();
    await expect(page).toHaveURL(/\/entrenar$/);
    await entrenarListo(page);
    await foto(page, info, "06b-entrenar-tras-examen");
  });

  test("07-apodo-torneo: «Elige un apodo para jugar el torneo» en Competir y adónde lleva @capturas-arreglos", async ({ page, context, request }, info) => {
    await cuentaNueva(context, info, "07-apodo-torneo");
    await page.goto("/competir");
    const torneo = page.getByRole("region", { name: "Torneo semanal" });
    const sinApodo = torneo.getByText("Elige un apodo para jugar el torneo");   // hoy un enlace; después, un botón
    const sinTorneo = torneo.getByText("Esta semana no hay torneo: vuelve el lunes.");
    await expect(sinApodo.or(sinTorneo)).toBeVisible();
    if (await sinTorneo.isVisible()) {
      // el torneo de la semana lo prepara la tarea programada: una pasada y se vuelve a cargar
      expect((await request.get(`/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("*/15 * * * *")}`)).ok()).toBe(true);
      await page.reload();
      await expect(sinApodo, "no hay torneo esta semana, ni tras pasar la tarea programada").toBeVisible();
    }
    await torneo.scrollIntoViewIfNeeded();
    await foto(page, info, "07a-apodo-torneo");

    await sinApodo.click();
    // hoy, Ajustes por arriba; después, una ventanita con el campo del apodo
    const ajustes = page.getByRole("heading", { level: 1, name: "Ajustes" });
    const ventanita = page.getByRole("dialog");
    await expect(ajustes.or(ventanita).first()).toBeVisible();
    if (await ventanita.isVisible()) await expect(ventanita.getByRole("textbox").first()).toBeVisible();
    await foto(page, info, "07b-apodo-torneo");
  });
}
