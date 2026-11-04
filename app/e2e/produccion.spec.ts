import { execSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync } from "node:fs";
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
    expect(js).not.toContain("pruebas-pixeles");   // los píxeles de mentira de las pruebas (hito 11) solo van en modo local
    expect(js).toContain("securetoken");    // sí va el acceso real de Firebase
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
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
