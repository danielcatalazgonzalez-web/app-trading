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
