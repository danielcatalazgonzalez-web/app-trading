import { defineConfig, devices } from "@playwright/test";

/** Todo contra el Worker local (API + app compilada en modo simulado), como en producción pero sin cuentas. */
export default defineConfig({
  testDir: "e2e",
  grepInvert: /@capturas/,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:8787", serviceWorkers: "block", trace: "retain-on-failure" },
  projects: [
    { name: "ordenador", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "movil", use: { ...devices["iPhone 14"] } },
  ],
  webServer: {
    command: "npm run build:local -w @app/app && npm run dev:local -w @app/api",
    cwd: "..",
    url: "http://localhost:8787/",
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
