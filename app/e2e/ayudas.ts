import { type BrowserContext, type Page, expect } from "@playwright/test";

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
export async function empezar(page: Page, { nivel = 1, tamano = 10 }: { nivel?: 1 | 2; tamano?: 10 | 20 | 50 } = {}) {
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
