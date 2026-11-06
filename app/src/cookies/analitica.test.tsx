/**
 * Sin píxeles de terceros (auditoría del 2026-11-04, §3.1.1; decisión del autor: quitarlos): corrían en el mismo origen que
 * la app y, con su CDN comprometido, podían leer la sesión de Firebase. Queda Cloudflare Web Analytics, que no usa cookies,
 * y tampoco se carga en /acceso/email, cuya dirección lleva el código del enlace (§3.1.6).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";
import { cargarAnalitica } from "./analitica";

const scripts = () => [...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((s) => s.src);
afterEach(() => {
  vi.unstubAllEnvs();
  document.querySelectorAll("script[src]").forEach((s) => s.remove());
});

describe("sin píxeles", () => {
  it("aunque la build traiga identificadores de Meta y TikTok, no hay aviso de cookies ni se cargan sus scripts", async () => {
    vi.stubEnv("VITE_PIXEL_META", "111");
    vi.stubEnv("VITE_PIXEL_TIKTOK", "AAA");
    renderizar("/");
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Aviso de cookies" })).toBeNull();
    expect(scripts().filter((s) => /facebook|tiktok/.test(s))).toEqual([]);
  });

  it("la CSP ya no deja cargar nada de Meta ni de TikTok", () => {
    const cabeceras = readFileSync(path.resolve(import.meta.dirname, "../../public/_headers"), "utf8");
    expect(cabeceras).toContain("Content-Security-Policy");
    expect(cabeceras).not.toMatch(/facebook|tiktok/);
  });
});

describe("Cloudflare Web Analytics", () => {
  it("inyecta el beacon con su token, una sola vez", () => {
    cargarAnalitica("tok123");
    cargarAnalitica("tok123");
    const beacons = [...document.querySelectorAll<HTMLScriptElement>("script[data-cf-beacon]")];
    expect(beacons).toHaveLength(1);
    expect(beacons[0].src).toBe("https://static.cloudflareinsights.com/beacon.min.js");
    expect(JSON.parse(beacons[0].dataset.cfBeacon!)).toEqual({ token: "tok123" });
  });

  it("no se carga en /acceso/email (su dirección lleva el código del enlace) y sí al salir de ahí", async () => {
    vi.stubEnv("VITE_CF_ANALYTICS", "tok123");
    renderizar("/acceso/email?apiKey=x&oobCode=secreto&mode=signIn");
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(scripts().filter((s) => s.includes("cloudflareinsights"))).toEqual([]);
    await userEvent.click(screen.getAllByRole("link")[0]);   // la marca, a Inicio
    await vi.waitFor(() => expect(scripts().filter((s) => s.includes("cloudflareinsights"))).toHaveLength(1));
  });
});
