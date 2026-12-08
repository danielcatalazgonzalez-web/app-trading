import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type Locator, type Page, type Request, type TestInfo, expect, test } from "@playwright/test";
import { comoRegistrado, elegirApodo, empezar, entrarSinCuenta, googleDePrueba, jugarOcultos, otroNavegador, progreso, responderYSeguir } from "./ayudas";

/**
 * Capturas de antes y después de los arreglos 9 a 15 de la prueba en el navegador (docs/simulacion-en-navegador.md), en el
 * móvil y en el portátil (playwright.capturas-9-a-15.config.ts), y la medida del 15. El mismo guion vale para las dos
 * fases: busca por textos y papeles que los arreglos no cambian y, donde uno cambia el camino (un botón que antes estaba
 * gris, la hoja de registro que deja de salir), mira qué hay y sigue por ahí. Cada escena, en un navegador limpio.
 */

/** La fase de las capturas (CAPTURAS_FASE). */
function fase(): "antes" | "despues" {
  const f = process.env.CAPTURAS_FASE;
  if (f !== "antes" && f !== "despues") throw new Error(`CAPTURAS_FASE tiene que ser «antes» o «despues» (ahora: ${f ?? "sin definir"}).`);
  return f;
}

/** `docs/capturas/arreglos-9-a-15-2026-12-08/<fase>/<nn>-<escena>-<proyecto>.jpg`, para ponerlas al lado de las de la otra fase. */
const fichero = (info: TestInfo, nombre: string) =>
  path.resolve(import.meta.dirname, "../../docs/capturas/arreglos-9-a-15-2026-12-08", fase(), `${nombre}-${info.project.name}.jpg`);

/** Un email de prueba que se reconoce en la base: capturas-9-a-15-<escena>-<8 letras>@prueba.local. */
const correo = (escena: string) => `capturas-9-a-15-${escena}-${crypto.randomUUID().slice(0, 8)}@prueba.local`;

/**
 * Con la pantalla quieta: acaban las animaciones del navegador (entradas escalonadas y transiciones de CSS; las que no
 * acaban nunca no se esperan) y, por las de motion (la barra de decisión no usa esa API), `margen` ms más.
 */
async function quieta(page: Page, margen = 500) {
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY), null, { timeout: 10_000 })
    .catch(() => undefined);   // si alguna no acaba, la foto sale igual
  if (margen > 0) await page.waitForTimeout(margen);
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

/** Los avisos breves de abajo de la pantalla (se van solos a los 4 s). */
const avisosBreves = (page: Page) => page.locator("div.fixed[aria-live=polite] > [role=status]");

/**
 * Foto de la ventana (no de la página entera), en JPEG de calidad 70, con la pantalla quieta y los gráficos pintados.
 * Sin `conAviso`, antes se espera a que se vayan los avisos breves (taparían lo de abajo); con él, el aviso es lo que se
 * fotografía (07a): ni se le espera ni se añade el medio segundo de margen, que lo acercaría a su final.
 */
async function foto(page: Page, info: TestInfo, nombre: string, { conAviso = false } = {}) {
  await page.mouse.move(0, 0);   // el ratón, fuera: encima de un botón lo ilumina y encima del gráfico pinta la cruz
  if (!conAviso) await expect(avisosBreves(page)).toHaveCount(0, { timeout: 8_000 }).catch(() => undefined);
  await graficosPintados(page);
  await quieta(page, conAviso ? 0 : 500);
  await page.screenshot({ path: fichero(info, nombre), type: "jpeg", quality: 70 });
}

/** Baja hasta dejar `elemento` arriba del todo, con `aire` px encima (para que se vea también su título). */
async function arriba(elemento: Locator, aire: number) {
  await elemento.evaluate((e, px) => {
    e.scrollIntoView({ block: "start" });
    window.scrollBy(0, -px);
  }, aire);
}

/**
 * Baja (o sube) lo justo para que se vean enteros todos los `elementos`, sin la barra fija de abajo encima (la de
 * navegación en el móvil o la de decisión). Si ya se ven, no se mueve; si no caben juntos, el primero, arriba del todo.
 */
async function aLaVista(page: Page, elementos: Locator[], aire = 16) {
  const cajas = (await Promise.all(elementos.map((e) => e.boundingBox()))).filter((c) => c !== null);
  if (cajas.length === 0) return;
  const abajo = await page.evaluate(() => {
    let limite = window.innerHeight;
    for (const e of document.querySelectorAll<HTMLElement>("nav, [data-barra-abajo]")) {
      const r = e.getBoundingClientRect();
      if (getComputedStyle(e).position === "fixed" && r.height > 0 && r.bottom >= window.innerHeight - 1) limite = Math.min(limite, r.top);
    }
    return limite;
  });
  const desde = Math.min(...cajas.map((c) => c.y));
  const hasta = Math.max(...cajas.map((c) => c.y + c.height));
  if (desde >= aire && hasta <= abajo - aire) return;   // ya se ven
  if (hasta - desde > abajo - 2 * aire) return arriba(elementos[0], aire);
  await page.evaluate((d) => window.scrollBy(0, d), desde < aire ? desde - aire : hasta - (abajo - aire));
}

/**
 * Pulsa `boton` y dice si estaba deshabilitado: en la fase de antes, los grises se pulsan con `force` (no hacen nada, y
 * eso es lo que se fotografía); después del arreglo 9 están activos.
 */
async function pulsar(boton: Locator): Promise<boolean> {
  await expect(boton).toBeVisible();
  const gris = await boton.isDisabled();
  await boton.click(gris ? { force: true } : {});
  return gris;
}

/** Un dispositivo nuevo abre la app y llega a la bienvenida. */
async function bienvenida(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(page.getByRole("button", { name: "Entrar sin cuenta →" })).toBeVisible();
}

/** Invitado nuevo: la bienvenida, «Tengo 18 años o más» y «Entrar sin cuenta», hasta Inicio. */
async function invitadoNuevo(page: Page) {
  await bienvenida(page);
  await entrarSinCuenta(page);
  await expect(page).toHaveURL(/\/$/);
}

// las decisiones, por turnos (en el portátil, con sus atajos de teclado)
const DECISIONES = {
  1: [{ tecla: "s", boton: /^Entraría/ }, { tecla: "n", boton: /^No entraría/ }, { tecla: "d", boton: /^Dudo/ }],
  2: [{ tecla: "c", boton: /^Comprar/ }, { tecla: "v", boton: /^Vender/ }, { tecla: "n", boton: /^No operar/ }],
} as const;

/** Juega la sesión que hay en pantalla hasta su resumen. */
async function jugarSesion(page: Page, info: TestInfo, nivel: 1 | 2) {
  const [, total] = await progreso(page);
  for (let i = 0; i < total; i++) {
    // la barra del setup anterior sale con una animación: hasta que se va, la nueva puede no escuchar aún el teclado
    const barra = page.getByRole("group", { name: "Tu decisión" });
    await expect(barra).toHaveCount(1);
    await expect(barra.getByRole("button").first()).toBeEnabled();
    const { tecla, boton } = DECISIONES[nivel][i % 3];
    await responderYSeguir(page, { teclado: info.project.name === "portatil", tecla, boton });
  }
  await expect(page.getByRole("heading", { level: 1, name: "Sesión terminada" })).toBeVisible();
}

/** Espera hasta el instante `ms` (de Date.now()), si aún no ha llegado. */
async function esperarHasta(page: Page, ms: number) {
  const falta = ms - Date.now();
  if (falta > 0) await page.waitForTimeout(falta);
}

/**
 * Para el informe, las medidas del recuadro del enlace del duelo (arreglo 13; antes no lo hay): su caja, borde, relleno y
 * fondo, el campo, los botones y lo que queda de los botones a su borde de abajo (ahí estaba el hueco de más).
 */
async function medidasDelRecuadro(page: Page): Promise<string> {
  const recuadro = page.getByRole("group", { name: "Enlace del duelo" });
  if (await recuadro.count() === 0) return "sin recuadro del enlace";
  return recuadro.evaluate((g) => {
    const caja = (e: Element) => {
      const r = e.getBoundingClientRect();
      return `${Math.round(r.width)}×${Math.round(r.height)} en (${Math.round(r.x)}, ${Math.round(r.y)})`;
    };
    const s = getComputedStyle(g);
    const campo = g.querySelector("input");
    const botones = [...g.querySelectorAll("button")];
    const finBotones = Math.max(...botones.map((b) => b.getBoundingClientRect().bottom));
    return `recuadro ${caja(g)}, borde ${s.borderTopWidth}, relleno ${s.paddingTop} ${s.paddingLeft}, fondo ${s.backgroundColor}; `
      + `campo ${campo ? caja(campo) : "ninguno"}; botones ${botones.map((b) => `«${b.textContent?.trim()}» ${caja(b)}`).join(", ")}; `
      + `de los botones al borde de abajo del recuadro: ${botones.length ? `${Math.round(g.getBoundingClientRect().bottom - finBotones)} px` : "sin botones"}`;
  });
}

// `npm run capturas` busca /@capturas/, que también casaría con @capturas-9-a-15: las escenas solo se declaran con su
// config, que pone esta marca
if (process.env.CAPTURAS_9_A_15 === "1") {
  // la cuenta del «Google de mentira» de la escena 15, que se olvida al acabar (pase o falle); las demás se quedan
  let google: string | null = null;

  test.afterEach(async ({ request }) => {
    if (!google) return;
    const respuesta = await request.post("/api/dev/cuenta", { data: { accion: "olvidar", email: google } });
    google = null;
    expect(respuesta.ok(), "olvidar la cuenta de mentira").toBe(true);
  });

  test("01-bienvenida: un dispositivo nuevo abre la app y llega a la bienvenida @capturas-9-a-15", async ({ page }, info) => {
    await bienvenida(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await foto(page, info, "01-bienvenida");
  });

  test("02-entrar-sin-casilla: «Entrar sin cuenta →» sin marcar «Tengo 18 años o más» @capturas-9-a-15", async ({ page }, info) => {
    await bienvenida(page);
    const casilla = page.getByRole("checkbox", { name: "Tengo 18 años o más" });
    await expect(casilla).not.toBeChecked();
    const entrar = page.getByRole("button", { name: "Entrar sin cuenta →" });
    const gris = await pulsar(entrar);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/bienvenida$/);   // sin la casilla no se entra, ni antes ni después
    // después del arreglo, el aviso va justo debajo del botón (y la casilla, desde el 10, arriba de los dos caminos)
    const aviso = page.getByRole("alert").first();
    const hayAviso = await aviso.isVisible();
    await aLaVista(page, hayAviso ? [casilla, entrar, aviso] : [casilla, entrar]);
    console.log(`[02 ${info.project.name}] «Entrar sin cuenta →» ${gris ? "gris (deshabilitado)" : "activo"}; `
      + `aviso: ${hayAviso ? `«${(await aviso.innerText()).trim()}»` : "ninguno"}; casilla con el foco: ${await casilla.evaluate((e) => e === document.activeElement)}`);
    await foto(page, info, "02-entrar-sin-casilla");
  });

  test("03-hoja-entrar-sin-casilla: «Continuar con Google» en la hoja de «Entrar», sin la casilla @capturas-9-a-15", async ({ page }, info) => {
    await bienvenida(page);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const hoja = page.getByRole("dialog", { name: "Entra en tu cuenta" });
    await expect(hoja).toBeVisible();
    const casilla = hoja.getByRole("checkbox", { name: "Tengo 18 años o más" });
    await expect(casilla).not.toBeChecked();
    const google = hoja.getByRole("button", { name: "Continuar con Google" });
    // abrir la hoja prepara la cuenta del dispositivo: se espera a que acabe, para que lo único que falte sea la casilla
    await expect(google).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
    const gris = await pulsar(google);
    await page.waitForTimeout(500);
    await expect(hoja).toBeVisible();   // sin la casilla no se registra
    const aviso = hoja.getByRole("alert").first();
    const hayAviso = await aviso.isVisible();
    console.log(`[03 ${info.project.name}] «Continuar con Google» de la hoja ${gris ? "gris (deshabilitado)" : "activo"}; `
      + `aviso: ${hayAviso ? `«${(await aviso.innerText()).trim()}»` : "ninguno"}; casilla con el foco: ${await casilla.evaluate((e) => e === document.activeElement)}`);
    await foto(page, info, "03-hoja-entrar-sin-casilla");
  });

  test("04-hoja-invitado-con-edad: la hoja de registro de un invitado que ya confirmó la edad @capturas-9-a-15", async ({ page }, info) => {
    await invitadoNuevo(page);   // al entrar ya marcó «Tengo 18 años o más»
    // con la barra de navegación, sin recargar: la cuenta que se abre es la que acaba de entrar
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Perfil", exact: true }).click();
    await expect(page).toHaveURL(/\/perfil$/);
    await page.getByRole("button", { name: "Crea tu cuenta gratis" }).click();
    const hoja = page.getByRole("dialog", { name: "Crea tu cuenta gratis" });
    await expect(hoja).toBeVisible();
    const casilla = hoja.getByRole("checkbox", { name: "Tengo 18 años o más" });
    await expect(casilla).toBeVisible();
    // la cuenta del invitado ya está hecha: si el botón de Google espera a algo, que acabe (así la foto es la de reposo)
    await expect(hoja.getByRole("button", { name: /^(Continuar con Google|Preparando)/ })).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
    console.log(`[04 ${info.project.name}] la casilla de la hoja sale ${await casilla.isChecked() ? "marcada" : "sin marcar"}`);
    await foto(page, info, "04-hoja-invitado-con-edad");
  });

  test("05-resumen-invitado-sin-setups: el resumen de la segunda sesión de un invitado, con 0 de 20 @capturas-9-a-15", async ({ page }, info) => {
    await invitadoNuevo(page);
    for (let tanda = 0; tanda < 2; tanda++) {   // sus 20 setups de prueba, en dos sesiones de 10
      await empezar(page, { nivel: 1, tamano: 10 });
      await jugarSesion(page, info, 1);
    }
    // el contador de la cabecera se pone al día al abrir el resumen; después del arreglo, con él cambia el botón principal
    await expect(page.getByRole("link", { name: "Te quedan 0 de 20 setups de prueba" })).toBeVisible();
    const veredicto = page.getByText(/^El veredicto frente al azar necesita al menos 30 decisiones/);
    const botones = page.getByRole("button", { name: "Cambiar filtros" }).locator("xpath=..");
    await expect(veredicto).toBeVisible();
    await aLaVista(page, [veredicto, botones]);
    console.log(`[05 ${info.project.name}] botones: ${(await botones.getByRole("button").allInnerTexts()).map((t) => `«${t.trim()}»`).join(", ")}; `
      + `veredicto: «${(await veredicto.innerText()).trim()}»`);
    await foto(page, info, "05-resumen-invitado-sin-setups");
  });

  test("06-progreso-nivel-2: el Progreso de una cuenta nueva que solo ha jugado 10 en Nivel 2 @capturas-9-a-15", async ({ page, context }, info) => {
    await comoRegistrado(context, correo("06"));
    await empezar(page, { nivel: 2, tamano: 10 });
    await jugarSesion(page, info, 2);

    await page.goto("/progreso");
    const global = page.getByRole("region", { name: "Con todo lo que has jugado" });
    await expect(global).toBeVisible();   // el mapa del nivel con que abre, ya calculado
    const nivel2 = page.getByRole("radio", { name: /^Nivel 2/ });
    console.log(`[06a ${info.project.name}] abre en ${await nivel2.isChecked() ? "Nivel 2" : "Nivel 1"}; `
      + `«Con todo lo que has jugado»: ${(await global.innerText()).replace(/\s+/g, " ")}`);
    await foto(page, info, "06a-progreso-al-abrir");

    await nivel2.click();
    await expect(nivel2).toBeChecked();
    await expect(global.getByText("10 decisiones", { exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    console.log(`[06b ${info.project.name}] filas con «Falta(n) …» en la página (no solo en la ventana): ${await page.getByText(/^Faltan? \d+ decisi/).filter({ visible: true }).count()}`);
    await foto(page, info, "06b-progreso-nivel-2");
  });

  test("07-duelo-sin-portapapeles: la página del duelo recién creado, sin poder compartir ni copiar @capturas-9-a-15", async ({ page, context }, info) => {
    await comoRegistrado(context, correo("07"));
    // un navegador que no deja compartir ni copiar (pasa en algunos dentro de otras apps): sin el botón de compartir del
    // sistema y con un portapapeles que rechaza
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: () => Promise.reject(new DOMException("Sin permiso para copiar", "NotAllowedError")) }, configurable: true,
      });
    });
    await elegirApodo(page);   // retar pide apodo
    await page.goto("/competir");
    await page.getByRole("button", { name: "Retar a alguien" }).click();
    await page.waitForURL(/\/duelo\/[A-Za-z0-9_-]{16}$/);
    const llegada = Date.now();
    await expect(page.getByRole("heading", { level: 1, name: "Tu duelo" })).toBeVisible();

    await esperarHasta(page, llegada + 800);
    const aviso = avisosBreves(page);
    const avisoAlCrear = await aviso.count() ? `«${(await aviso.first().innerText()).replace(/\s+/g, " ")}»` : "ninguno";
    await foto(page, info, "07a-duelo-al-crear", { conAviso: true });
    console.log(`[07a ${info.project.name}] foto hecha a los ${Date.now() - llegada} ms de llegar; aviso: ${avisoAlCrear}`);

    await esperarHasta(page, llegada + 6_000);
    const enlace = page.getByRole("textbox");   // después del arreglo, el campo con el enlace del duelo
    const campo = await enlace.count() ? `«${await enlace.first().inputValue()}»` : "ninguno";
    await foto(page, info, "07b-duelo-pasados-6-s");
    console.log(`[07b ${info.project.name}] foto hecha a los ${Date.now() - llegada} ms; avisos breves: ${await aviso.count()}; campo con el enlace: ${campo}; `
      + await medidasDelRecuadro(page));
  });

  test("08-tarjeta-resultado: la tarjeta del resultado del primer setup de una sesión de Nivel 2, intradía @capturas-9-a-15", async ({ page, context }, info) => {
    await comoRegistrado(context, correo("08"));
    await page.goto("/entrenar");
    await page.getByRole("radio", { name: /^Dirección/ }).click();
    await page.getByRole("radio", { name: "10", exact: true }).click();
    // solo intradía (Estilo → Intradía): la señal se busca en M5 y el contexto en H1, los que nombra el arreglo 14
    await page.getByRole("button", { name: /^Estilo/ }).click();
    const panel = page.getByRole("dialog", { name: "Estilo" });
    const intradia = panel.getByRole("button", { name: "Intradía", exact: true });
    await intradia.click();
    await expect(intradia).toHaveAttribute("aria-pressed", "true");
    await panel.getByRole("button", { name: "Listo" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Estilo/ })).toContainText("Intradía");
    const empezarSesion = page.getByRole("button", { name: /^Empezar/ });
    await expect(empezarSesion).toBeEnabled();
    await empezarSesion.click();
    await expect(page).toHaveURL(/\/sesion$/);

    const barra = page.getByRole("group", { name: "Tu decisión" });
    await expect(barra).toHaveCount(1);
    await expect(barra.getByRole("button").first()).toBeEnabled();
    const datos = (await page.getByText(/^(Intradía|Swing) · /).first().innerText()).trim();
    await barra.getByRole("button", { name: /^Comprar/ }).click();
    // la tarjeta sale al acabar la animación del resultado
    const tarjeta = page.locator("section[aria-live=polite]").filter({ has: page.locator("dl") });
    await expect(tarjeta.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
    await aLaVista(page, [tarjeta]);
    console.log(`[08 ${info.project.name}] setup: ${datos}; filas: ${(await tarjeta.locator("dl > div").allInnerTexts()).map((t) => `«${t.replace(/\s+/g, " ").trim()}»`).join(" ")}`);
    await foto(page, info, "08-tarjeta-resultado");
  });

  test("09-duelo-invitado-espera: la espera de un invitado que ya ha jugado los 10 de un duelo, con el enlace a la vista @capturas-9-a-15", async ({ page, context, browser }, info) => {
    // el botón de compartir del sistema no se abre en las pruebas (y este Chromium no lo trae): uno que no abre nada, como en
    // competir.spec.ts. Así «Retar a alguien» no se queda esperando y, en el móvil, la espera enseña «Compartir» junto a
    // «Copiar», como en un teléfono de verdad
    const compartirDePrueba = () => Object.defineProperty(Navigator.prototype, "share", { value: async () => undefined, configurable: true });

    // quien reta, en otro navegador: una cuenta registrada nueva con apodo, que crea el duelo desde Competir
    const otro = await otroNavegador(browser, info);
    try {
      await comoRegistrado(otro, correo("09"));
      await otro.addInitScript(compartirDePrueba);
      const retador = await otro.newPage();
      const apodo = await elegirApodo(retador);   // retar pide apodo
      await retador.goto("/competir");
      await retador.getByRole("button", { name: "Retar a alguien" }).click();
      await retador.waitForURL(/\/duelo\/[A-Za-z0-9_-]{16}$/);
      const codigo = new URL(retador.url()).pathname.split("/").pop()!;

      // el invitado, en la página del proyecto para que la foto salga a 393×852 o a 1280×800: abre el enlace, confirma la
      // edad en la bienvenida, vuelve al duelo y juega los 10
      await context.addInitScript(compartirDePrueba);
      await page.goto(`/duelo/${codigo}`);
      await expect(page).toHaveURL(/\/bienvenida$/);
      await entrarSinCuenta(page);
      await expect(page).toHaveURL(new RegExp(`/duelo/${codigo}$`));
      await page.getByRole("button", { name: "Jugar" }).click();
      await jugarOcultos(page, 10);
      const esperando = page.getByText(new RegExp(`^Esperando a ${apodo} · quedan `));
      await expect(esperando).toBeVisible();

      // su tarjeta, la que empieza por «Guarda este enlace…» en las dos fases (después del arreglo 13, con el recuadro del
      // enlace dentro); lo último que sale es «Avísame cuando termine», cuando sabe que los avisos no están activos
      const tarjeta = page.getByText(/^Guarda este enlace/).locator("xpath=..");
      await expect(tarjeta.getByRole("button", { name: "Avísame cuando termine" }).or(tarjeta.getByText("Te avisaremos cuando termine."))).toBeVisible();
      await aLaVista(page, [tarjeta, esperando]);
      // para el informe: sin doble borde ni doble relleno, el recuadro empieza donde empieza el texto de la tarjeta
      const enLaTarjeta = await tarjeta.evaluate((t) => {
        const r = t.getBoundingClientRect();
        const s = getComputedStyle(t);
        const grupo = t.querySelector("[role=group]");
        const g = grupo?.getBoundingClientRect();
        const despues = grupo?.nextElementSibling?.getBoundingClientRect();
        return `tarjeta ${Math.round(r.width)}×${Math.round(r.height)} en (${Math.round(r.x)}, ${Math.round(r.y)}), borde ${s.borderTopWidth}, `
          + `relleno ${s.paddingTop} ${s.paddingLeft}, fondo ${s.backgroundColor}`
          + (g ? `; el recuadro, a ${Math.round(g.x - r.x)} px de su borde izquierdo y a ${Math.round(r.right - g.right)} del derecho`
            + (despues ? `, y a ${Math.round(despues.top - g.bottom)} px de lo siguiente` : "") : "");
      });
      console.log(`[09 ${info.project.name}] ${enLaTarjeta}; ${await medidasDelRecuadro(page)}`);
      await foto(page, info, "09-duelo-invitado-espera");
    } finally {
      await otro.close();
    }
  });

  test("15-preferencias-al-registrarse: las peticiones al crear la cuenta con Google desde la bienvenida @capturas-9-a-15", async ({ page, context }, info) => {
    google = `capturas-15-${crypto.randomUUID()}@prueba.local`;
    await googleDePrueba(context, google);

    // cada petición a /api/, en el orden en que sale, con su estado y los ms desde el principio
    const inicio = Date.now();
    const ms = () => Date.now() - inicio;
    let apuntando = true;
    const peticiones: { n: number; metodo: string; ruta: string; estado: number | "sin respuesta"; ms: number; msRespuesta?: number; cuerpo?: string }[] = [];
    const porPeticion = new Map<Request, (typeof peticiones)[number]>();
    page.on("request", (peticion) => {
      const url = new URL(peticion.url());
      if (!apuntando || !url.pathname.startsWith("/api/")) return;
      const fila: (typeof peticiones)[number] = { n: peticiones.length + 1, metodo: peticion.method(), ruta: url.pathname + url.search, estado: "sin respuesta", ms: ms() };
      if (fila.metodo === "PUT" && url.pathname === "/api/yo/preferencias") fila.cuerpo = peticion.postData() ?? "";
      peticiones.push(fila);
      porPeticion.set(peticion, fila);
    });
    page.on("response", (respuesta) => {
      const fila = porPeticion.get(respuesta.request());
      if (fila) Object.assign(fila, { estado: respuesta.status(), msRespuesta: ms() });
    });
    const hitos: Record<string, number> = {};

    await page.goto("/bienvenida");
    await expect(page.getByRole("button", { name: "Entrar sin cuenta →" })).toBeVisible();
    hitos.bienvenida = ms();
    // la casilla de la bienvenida, si la hay (antes, la del invitado; después del arreglo 10, la de arriba, que prepara la cuenta)
    const casilla = page.getByRole("checkbox", { name: "Tengo 18 años o más" });
    if (await casilla.count() > 0) {
      await casilla.first().check();
      hitos.casillaBienvenida = ms();
    }
    // si la cuenta aún se prepara (después: «Preparando…»), el botón espera a volver a llamarse así
    await page.getByRole("button", { name: "Continuar con Google" }).click();
    hitos.googleBienvenida = ms();
    // antes: abre la hoja de registro, con su casilla y su «Continuar con Google»; después: entra ya
    const hoja = page.getByRole("dialog");
    const creada = page.getByText("Cuenta creada", { exact: true });
    await expect(hoja.or(creada).first()).toBeVisible();
    if (await hoja.isVisible()) {
      hitos.hoja = ms();
      await hoja.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();   // check() no desmarca la que ya venga marcada
      await hoja.getByRole("button", { name: "Continuar con Google" }).click();     // espera a que la cuenta esté preparada
      hitos.googleHoja = ms();
    }
    // el aviso «Cuenta creada», mirado en cada fotograma (las esperas de los localizadores pueden llegar medio segundo tarde)
    await page.waitForFunction(() => [...document.querySelectorAll("[role=status]")].some((e) => e.textContent?.trim() === "Cuenta creada"),
      null, { polling: "raf" });
    hitos.cuentaCreada = ms();
    await page.waitForTimeout(8_000);
    apuntando = false;

    const puts = peticiones.filter((p) => p.metodo === "PUT" && p.ruta === "/api/yo/preferencias");
    const salida = path.join(info.project.outputDir, `15-peticiones-${fase()}-${info.project.name}.json`);
    mkdirSync(path.dirname(salida), { recursive: true });
    writeFileSync(salida, `${JSON.stringify({ fase: fase(), proyecto: info.project.name, email: google, putPreferencias: puts.length, hitos, peticiones }, null, 2)}\n`);
    console.log(`[15 ${info.project.name}] PUT /api/yo/preferencias al registrarse: ${puts.length} (${puts.map((p) => `a los ${p.ms} ms`).join(", ")}); `
      + `«Cuenta creada» a los ${hitos.cuentaCreada} ms; ${peticiones.length} peticiones a /api/ en ${path.relative(process.cwd(), salida)}`);
  });
}
