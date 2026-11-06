/**
 * Los manejadores de avisos del service worker (public/sw-push.js), cargados con un `self` de mentira. Al tocar un aviso
 * solo se abren direcciones de la propia app (auditoría del 2026-11-04, §3.1.7: abría cualquier URL absoluta).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";

const codigo = readFileSync(path.resolve(import.meta.dirname, "../public/sw-push.js"), "utf8");

async function tocarAviso(url: unknown): Promise<string[]> {
  const oyentes: Record<string, (e: unknown) => void> = {};
  const abiertas: string[] = [];
  const self = {
    location: { origin: "https://app.prueba" },
    addEventListener: (tipo: string, f: (e: unknown) => void) => { oyentes[tipo] = f; },
    registration: { showNotification: vi.fn() },
    clients: { matchAll: async () => [], openWindow: async (u: string) => { abiertas.push(u); } },
  };
  new Function("self", codigo)(self);
  let espera: Promise<unknown> = Promise.resolve();
  oyentes.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (p: Promise<unknown>) => { espera = p; } });
  await espera;
  return abiertas;
}

it("al tocar un aviso solo abre direcciones de la app: una de otro sitio lleva al reto diario", async () => {
  expect(await tocarAviso("https://malo.example/robar")).toEqual(["https://app.prueba/diario"]);
  expect(await tocarAviso("//malo.example/x")).toEqual(["https://app.prueba/diario"]);
  expect(await tocarAviso("javascript:alert(1)")).toEqual(["https://app.prueba/diario"]);
  expect(await tocarAviso("/duelo/abcdefghijkmnpqr")).toEqual(["https://app.prueba/duelo/abcdefghijkmnpqr"]);
  expect(await tocarAviso(undefined)).toEqual(["https://app.prueba/diario"]);
});
