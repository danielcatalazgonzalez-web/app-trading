import { execSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { comoRegistrado } from "./ayudas";

const APP = path.resolve(import.meta.dirname, "..");

test("la compilación de producción no contiene el Google de mentira", async ({}, info) => {
  test.skip(info.project.name !== "ordenador", "basta con comprobarlo una vez");
  const salida = path.join(APP, "dist-comprobacion");
  execSync(`npx vite build --outDir "${salida}" --emptyOutDir`, { cwd: APP, stdio: "pipe" });
  try {
    const js = readdirSync(path.join(salida, "assets")).filter((f) => f.endsWith(".js"))
      .map((f) => readFileSync(path.join(salida, "assets", f), "utf8")).join("\n");
    expect(js).not.toContain("/api/dev/token");
    expect(js).not.toContain("acceso-local-sub");
    expect(js).not.toContain("pruebas-analitica");   // el token de mentira de las pruebas solo va en modo local
    expect(js).not.toMatch(/connect\.facebook\.net|analytics\.tiktok\.com/);   // sin píxeles (auditoría del 2026-11-04, §3.1.1)
    expect(js).toContain("securetoken");    // sí va el acceso real de Firebase
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
});

test("al abrir la app no se descargan las gráficas ni las pantallas de juego (auditoría del 2026-11-04, §3.3.5)", async ({}, info) => {
  test.skip(info.project.name !== "ordenador", "basta con comprobarlo una vez");
  const salida = path.join(APP, "dist-paquete");
  execSync(`npx vite build --outDir "${salida}" --emptyOutDir`, { cwd: APP, stdio: "pipe" });
  try {
    const assets = path.join(salida, "assets");
    const todos = readdirSync(assets).filter((f) => f.endsWith(".js"));
    // el JS de entrada y lo que precarga el HTML: lo que se descarga antes de pintar la primera pantalla
    const html = readFileSync(path.join(salida, "index.html"), "utf8");
    const iniciales = [...new Set([...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((m) => m[1]))];
    const peso = iniciales.reduce((suma, f) => suma + statSync(path.join(assets, f)).size, 0);
    expect(iniciales.length).toBeGreaterThan(0);
    // la librería de gráficas (lightweight-charts), solo en un trozo aparte que no baja al abrir
    const conGraficas = todos.filter((f) => readFileSync(path.join(assets, f), "utf8").includes("lightweight"));
    expect(conGraficas.length).toBeGreaterThan(0);
    expect(conGraficas.filter((f) => iniciales.includes(f))).toEqual([]);
    // antes, un solo JS de 1.043 KB con todo; ahora ninguno pasa de los 500 KB a partir de los que avisa Vite, y lo que
    // baja al abrir se queda por debajo de 750 KB
    for (const f of todos) expect(statSync(path.join(assets, f)).size, f).toBeLessThan(500_000);
    expect(peso).toBeLessThan(750_000);
    expect(todos.length).toBeGreaterThan(iniciales.length + 10);   // el resto, al entrar en cada pantalla
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
});

test("/robots.txt es un robots.txt de verdad, no la página de la app (auditoría del 2026-11-04, §3.4.6)", async ({ request }, info) => {
  test.skip(info.project.name !== "ordenador", "basta con comprobarlo una vez");
  const r = await request.get("/robots.txt");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("text/plain");
  const texto = await r.text();
  expect(texto).toMatch(/^User-agent: \*$/m);
  expect(texto).toMatch(/^Disallow: \/api\/$/m);
});

test("la app ya abierta una vez abre sin conexión (PWA)", async ({ browser }, info) => {
  test.skip(info.project.name !== "ordenador", "el service worker se prueba en Chromium");
  const context = await browser.newContext({ serviceWorkers: "allow", baseURL: "http://localhost:8787" });
  await comoRegistrado(context);
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();                                   // ya controlada por el service worker
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("¿Le ganas al azar?");
  await context.close();
});

test("el service worker deja pasar /__/auth/* a la red (acceso con Google)", async ({ browser }, info) => {
  test.skip(info.project.name !== "ordenador", "el service worker se prueba en Chromium");
  const context = await browser.newContext({ serviceWorkers: "allow", baseURL: "http://localhost:8787" });
  await comoRegistrado(context);
  const page = await context.newPage();
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();                                   // ya controlada por el service worker
  // Sustituye al dominio de acceso de Firebase: solo llega aquí si el service worker no la ha respondido él.
  await context.route("**/__/auth/**", (ruta) => ruta.fulfill({ contentType: "text/html; charset=utf-8", body: "<p>página de acceso</p>" }));
  const respuesta = await page.goto("/__/auth/handler?apiKey=x");
  expect(respuesta?.fromServiceWorker()).toBe(false);
  await expect(page.locator("body")).toHaveText("página de acceso");
  await context.close();
});
