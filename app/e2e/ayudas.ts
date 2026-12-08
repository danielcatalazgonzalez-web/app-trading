import { execSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, type Browser, type BrowserContext, type Page, type TestInfo, devices, expect } from "@playwright/test";

/**
 * Entra como un usuario registrado (cuenta local con «Google» y un email único) sin pasar por la bienvenida:
 * las pruebas del hito 3 siguen probando lo mismo, sin los límites del invitado.
 */
export async function comoRegistrado(context: BrowserContext, email = `e2e-${crypto.randomUUID()}@prueba.local`) {
  await context.addInitScript((correo) => {
    if (!localStorage.getItem("acceso-local-cuenta")) localStorage.setItem("acceso-local-cuenta", JSON.stringify({ proveedor: "google.com", email: correo }));
    localStorage.setItem("bienvenida-vista", "1");
  }, email);
}

/** El email que usará el «Google» de mentira en este contexto (cada prueba, el suyo). */
export async function googleDePrueba(context: BrowserContext, email: string) {
  await context.addInitScript((correo) => localStorage.setItem("acceso-local-google", correo), email);
}

/** «Entrar sin cuenta» desde la bienvenida: antes, como al registrarse, marca «Tengo 18 años o más». */
export async function entrarSinCuenta(page: Page) {
  await page.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await page.getByRole("button", { name: "Entrar sin cuenta →" }).click();
}

/**
 * Registro por la hoja que abren otras pantallas (Perfil, los candados): la abre, marca la edad y continúa con «Google».
 * La de un invitado que ya confirmó la edad viene marcada: `check()` la deja así (un `click()` la desmarcaría).
 */
export async function registrarseConGoogle(page: Page, boton: string | RegExp = "Crea tu cuenta gratis") {
  await page.getByRole("button", { name: boton }).first().click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await panel.getByRole("button", { name: "Continuar con Google" }).click();
}

/**
 * Registro desde la bienvenida, sin hoja (prueba en el navegador del 2026-12-07, punto 10): marca «Tengo 18 años o más»,
 * que prepara la cuenta, y pulsa «Continuar con Google» en cuanto deja de decir «Preparando…».
 */
export async function registrarseEnLaBienvenida(page: Page) {
  await page.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await page.getByRole("button", { name: "Continuar con Google" }).click();
}

export async function fallosGraves(page: Page) {
  // con la pantalla quieta: a media entrada (opacidad baja) o con el latido del borde encima, el contraste medido no es
  // el que se lee. Las que no acaban nunca (el brillo de Leyenda, en una copia oculta del texto) no se esperan.
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY), null, { timeout: 10_000 });
  // los avisos entran con motion (no con la Web Animations API): hasta que no se ven del todo, el contraste medido miente
  await page.waitForFunction(() => [...document.querySelectorAll("[role=status].shadow-lg")].every((e) => getComputedStyle(e).opacity === "1"),
    null, { timeout: 10_000 });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.nodes.length})`);
}

/** En un examen, ninguna respuesta de red trae resultados (R ni velas del «después») antes de cerrarlo. */
export function vigilarExamen(page: Page): string[] {
  const fugas: string[] = [];
  page.on("response", async (r) => {
    const url = new URL(r.url());
    if (!url.pathname.startsWith("/api/") || url.pathname.endsWith("/terminar") || url.pathname.endsWith("/revision") || url.pathname.endsWith("/resultado")) return;
    const cuerpo = await r.text().catch(() => "");
    if (/"(compra|venta)":\{/.test(cuerpo) || cuerpo.includes('"toca"')) fugas.push(`${r.request().method()} ${url.pathname}`);
  });
  return fugas;
}

/** Fija el tema de la app (claro u oscuro) en todas las páginas del contexto, conservando las demás preferencias. */
export async function fijarModo(context: BrowserContext, modo: "claro" | "oscuro") {
  await context.addInitScript((m) => {
    let p: Record<string, unknown> = {};
    try {
      p = JSON.parse(localStorage.getItem("preferencias") ?? "{}");
    } catch {
      // preferencias rotas: se sustituyen
    }
    localStorage.setItem("preferencias", JSON.stringify({ ...p, modo: m }));
  }, modo);
}

/** Abre Entrenar, elige nivel y tamaño, y empieza (sin filtros). */
export async function empezar(page: Page, { nivel = 1, tamano = 10 }: { nivel?: 1 | 2; tamano?: 10 | 15 | 20 | 30 | 50 } = {}) {
  await page.goto("/entrenar");
  await page.getByRole("radio", { name: nivel === 1 ? /¿Entrarías\?/ : /^Dirección/ }).click();
  await page.getByRole("radio", { name: String(tamano), exact: true }).click();
  await page.getByRole("button", { name: /Empezar/ }).click();
  await expect(page).toHaveURL(/\/sesion$/);
  await expect(page.getByRole("group", { name: "Tu decisión" })).toBeVisible();
}

/** Posición y total que muestra la cabecera («3 / 20»). */
export async function progreso(page: Page): Promise<[number, number]> {
  const texto = await page.getByText(/^\d+ \/ \d+$/).first().textContent();
  const [a, b] = (texto ?? "0 / 0").split("/").map((x) => Number(x.trim()));
  return [a, b];
}

/** Apunta cualquier GET de la API que traiga resultados («después» o R): nunca debe pasar. */
export function vigilarResultados(page: Page): string[] {
  const fugas: string[] = [];
  page.on("response", async (r) => {
    const url = new URL(r.url());
    if (!url.pathname.startsWith("/api/") || r.request().method() !== "GET") return;
    const cuerpo = await r.text().catch(() => "");
    if (/"(compra|venta)":\{/.test(cuerpo) || cuerpo.includes('"toca"')) fugas.push(url.pathname);
  });
  return fugas;
}

/** Apunta cualquier bloqueo de la política de seguridad (CSP). */
export async function vigilarCsp(page: Page): Promise<string[]> {
  const bloqueos: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) bloqueos.push(m.text());
  });
  await page.exposeFunction("__bloqueoCsp", (texto: string) => bloqueos.push(texto));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __bloqueoCsp: (t: string) => void }).__bloqueoCsp(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return bloqueos;
}

/** Responde el setup actual y pasa al siguiente (con teclado en el ordenador, tocando en el móvil). */
export async function responderYSeguir(page: Page, { teclado, tecla, boton }: { teclado: boolean; tecla: string; boton: RegExp }) {
  if (teclado) await page.keyboard.press(tecla);
  else await page.getByRole("button", { name: boton }).click();
  await expect(page.getByText(/^(Tocó el|Se cerró)/)).toBeVisible();
  if (teclado) {
    await page.keyboard.press(" ");      // salta la animación
    await page.keyboard.press("Enter");  // siguiente
  } else {
    await page.getByRole("button", { name: /Siguiente|Ver resumen/ }).click();
  }
}

/**
 * En el reto de fondeo, ninguna respuesta de sus rutas trae fechas, cierres ni el lado contrario a la estrategia
 * (spec del hito 7, §6). El final (`GET /api/fondeo/<id>`) y el historial sí llevan fechas: se revelan al terminar.
 */
export function vigilarReto(page: Page): string[] {
  const fugas: string[] = [];
  page.on("response", async (r) => {
    const url = new URL(r.url());
    const metodo = r.request().method();
    const delReto = url.pathname.startsWith("/api/fondeo") || url.pathname === "/api/respuestas" || /^\/api\/sesiones\/[^/]+\/setups\//.test(url.pathname);
    if (!delReto || (metodo === "GET" && /^\/api\/fondeo(\/[0-9a-f-]{36})?$/.test(url.pathname))) return;
    const cuerpo = await r.text().catch(() => "");
    // solo como claves: «cierre» también es una sesión de mercado (etiquetas.sesion) y puede salir en un «antes»
    if (/"(momento|cierre)":|"(compra|venta)":\{|"20\d\d-\d\d-\d\dT/.test(cuerpo)) fugas.push(`${metodo} ${url.pathname}`);
  });
  return fugas;
}

/** Abre la configuración del reto, elige el oro en intradía y lo empieza; espera al primer setup. */
export async function empezarReto(page: Page) {
  await page.goto("/fondeo");
  await page.getByRole("radio", { name: "Intradía" }).click();
  await page.getByRole("searchbox").fill("oro");
  await page.getByRole("button", { name: "Oro", exact: true }).click();
  await page.getByRole("button", { name: "Empezar reto" }).click();
  await expect(page.getByText(/^Día 1 de \d+ · 1 de \d+ hoy$/)).toBeVisible();
}

/**
 * En el reto diario, hasta responder el 5.º, ninguna respuesta de sus rutas trae fechas, cierres, el «después» ni
 * resultados (spec del hito 6, §4). Después se revelan: deja de mirar.
 */
export function vigilarDiario(page: Page): string[] {
  const fugas: string[] = [];
  let respondidas = 0;
  page.on("response", async (r) => {
    const url = new URL(r.url());
    const metodo = r.request().method();
    const delReto = url.pathname.startsWith("/api/diario") || url.pathname === "/api/respuestas" || /^\/api\/sesiones\/[^/]+\/setups\//.test(url.pathname);
    if (!delReto || respondidas >= 5) return;
    if (metodo === "POST" && url.pathname === "/api/respuestas") respondidas++;
    const cuerpo = await r.text().catch(() => "");
    // como claves: «cierre» también es una sesión de mercado (etiquetas.sesion) y puede salir en un «antes»
    if (/"(momento|cierre)":|"(compra|venta)":\{|"resultado"|"20\d\d-\d\d-\d\dT/.test(cuerpo)) fugas.push(`${metodo} ${url.pathname}`);
  });
  return fugas;
}

/** Juega los 5 setups del reto de hoy con el teclado (Entraría, No entraría y Dudo, por turnos) y espera al resultado. */
export async function jugarDiario(page: Page, { ir = true }: { ir?: boolean } = {}) {
  if (ir) await page.goto("/diario");
  const teclas = ["s", "n", "d", "s", "s"];
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByText(new RegExp(`^Reto #[0-9]+ · Setup ${i} de 5$`))).toBeVisible();
    // la barra del setup anterior sale con una animación: hasta que se va, la nueva puede no escuchar aún el teclado
    await expect(page.getByRole("group", { name: "Tu decisión" })).toHaveCount(1);
    await expect(page.getByRole("group", { name: "Tu decisión" }).getByRole("button").first()).toBeEnabled();
    await page.keyboard.press(teclas[i - 1]);
  }
  await expect(page).toHaveURL(/\/diario\/\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("img", { name: /^Tus 5 setups: / })).toBeVisible();
}

/**
 * Deja en blanco el torneo de esta semana y siembra la pasada ya cerrada (npm run sembrar-competir -w @app/api; antes,
 * sembrar-rankings). Las pruebas que cierran el torneo con la tarea programada la llaman antes y después.
 */
export const sembrarCompetir = () =>
  execSync("npm run sembrar-competir -w @app/api", { cwd: path.resolve(import.meta.dirname, "../.."), stdio: "ignore" });

/** La semana del torneo (de lunes a domingo, en UTC): su clave, su fin y la clave de la anterior. */
export function semanaTorneo(instante = Date.now()) {
  const dia = 86_400_000;
  const hoy = new Date(instante);
  const lunes = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() - ((hoy.getUTCDay() + 6) % 7));
  const clave = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { clave: clave(lunes), fin: lunes + 7 * dia, anterior: clave(lunes - 7 * dia) };
}

/** Elige un apodo nuevo en Ajustes (el torneo y los duelos lo piden) y lo devuelve. */
export async function elegirApodo(page: Page): Promise<string> {
  const apodo = `e2e_${Math.random().toString(36).slice(2, 10)}`;
  await page.goto("/ajustes");
  await page.getByLabel("Apodo").fill(apodo);
  await expect(page.getByText("Disponible")).toBeVisible();
  await page.getByRole("button", { name: "Guardar apodo" }).click();
  await expect(page.getByText(/^Podrás cambiarlo el /)).toBeVisible();
  return apodo;
}

/** Contesta seguidos los setups ocultos del torneo o del duelo, siempre «Comprar». */
export async function jugarOcultos(page: Page, n: number) {
  for (let i = 1; i <= n; i++) {
    await expect(page.getByText(new RegExp(`Setup ${i} de ${n}$`))).toBeVisible();
    // la barra del setup anterior sale con una animación: hasta que se va, hay dos
    const barra = page.getByRole("group", { name: "Tu decisión" });
    await expect(barra).toHaveCount(1);
    await expect(barra.getByRole("button", { name: /^Comprar/ })).toBeEnabled();
    await barra.getByRole("button", { name: /^Comprar/ }).click();
  }
}

/**
 * Cierra el torneo de esta semana como el lunes a las 00:01 UTC: la tarea programada (wrangler dev con --test-scheduled),
 * pasada a pasada porque hace un mantenimiento en cada una, hasta que su resultado sale con tu puesto.
 */
export async function cerrarTorneo(page: Page, request: APIRequestContext) {
  const { clave, fin } = semanaTorneo();
  await expect(async () => {
    expect((await request.get(`/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("*/15 * * * *")}&time=${fin + 60_000}`)).ok()).toBe(true);
    await page.goto(`/competir/semanal/${clave}`);
    await expect(page.getByRole("heading", { level: 1, name: /^\d+\.º de \d+$/ })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 90_000 });
}

/** Otro navegador (otra persona) con el mismo dispositivo y el mismo tema que el proyecto. */
export async function otroNavegador(browser: Browser, info: TestInfo): Promise<BrowserContext> {
  const { defaultBrowserType: _, ...dispositivo } = info.project.name.startsWith("movil")
    ? devices["iPhone 14"] : { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } };
  return browser.newContext({ ...dispositivo, colorScheme: info.project.use.colorScheme, baseURL: "http://localhost:8787", serviceWorkers: "block" });
}

/**
 * Terceros vigilados: pone un token falso de Web Analytics (la build local lo lee de «pruebas-analitica»), intercepta con
 * un JS vacío Web Analytics y los dominios de Meta y TikTok (ya sin píxeles, auditoría del 2026-11-04, §3.1.1: no debe
 * ir nada allí) y apunta cada petición y cualquier bloqueo de la CSP.
 */
export async function vigilarTerceros(context: BrowserContext): Promise<{ peticiones: string[]; violaciones: string[] }> {
  const peticiones: string[] = [];
  const violaciones: string[] = [];
  await context.addInitScript(() => localStorage.setItem("pruebas-analitica", "tok"));
  for (const dominio of ["connect.facebook.net", "analytics.tiktok.com", "www.facebook.com", "static.cloudflareinsights.com", "cloudflareinsights.com"]) {
    await context.route(`https://${dominio}/**`, (ruta) => {
      peticiones.push(ruta.request().url());
      return ruta.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    });
  }
  context.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violaciones.push(m.text());
  });
  await context.exposeFunction("__bloqueoCspPixeles", (texto: string) => violaciones.push(texto));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __bloqueoCspPixeles: (t: string) => void }).__bloqueoCspPixeles(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return { peticiones, violaciones };
}

/** Las peticiones a Meta o TikTok (Web Analytics no cuenta: no usa cookies). */
export const dePixeles = (peticiones: string[]) => peticiones.filter((u) => /facebook|tiktok/.test(u));
