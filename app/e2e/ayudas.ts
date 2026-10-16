import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, type Page, expect } from "@playwright/test";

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

/** Registro por la interfaz: abre el panel, marca la edad y continúa con «Google». */
export async function registrarseConGoogle(page: Page, boton: string | RegExp = "Crea tu cuenta gratis") {
  await page.getByRole("button", { name: boton }).first().click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("checkbox", { name: "Tengo 18 años o más" }).check();
  await panel.getByRole("button", { name: "Continuar con Google" }).click();
}

export async function fallosGraves(page: Page) {
  // con la pantalla quieta: a media entrada (opacidad baja) o con el latido del borde encima, el contraste medido no es
  // el que se lee
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10_000 });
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
