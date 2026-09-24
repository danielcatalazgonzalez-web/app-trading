import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  grep: /@capturas/,
  grepInvert: undefined,
  projects: [
    { name: "ordenador-claro", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 }, colorScheme: "light" } },
    { name: "ordenador-oscuro", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 }, colorScheme: "dark" } },
    { name: "movil-claro", use: { ...devices["iPhone 14"], colorScheme: "light" } },
    { name: "movil-oscuro", use: { ...devices["iPhone 14"], colorScheme: "dark" } },
  ],
});
