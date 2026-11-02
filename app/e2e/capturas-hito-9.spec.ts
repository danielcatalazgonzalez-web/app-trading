import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { cerrarTorneo, comoRegistrado, elegirApodo, fijarModo, jugarOcultos, otroNavegador, sembrarCompetir } from "./ayudas";

const CARPETA = path.resolve(import.meta.dirname, "../../docs/capturas/hito-9");

// con los jugadores de prueba sembrados (npm run sembrar-rankings -w @app/api); el torneo de esta semana se deja en blanco
// antes y después, porque se cierra con la tarea programada
test.beforeAll(sembrarCompetir);
test.afterAll(sembrarCompetir);

test("capturas de las pantallas del hito 9 @capturas", async ({ page, context, browser, request }, info) => {
  const modo = info.project.name.endsWith("claro") ? "claro" : "oscuro";
  const foto = async (p: Page, nombre: string) => {
    await p.waitForTimeout(500);   // que acaben las entradas animadas
    await p.screenshot({ path: path.join(CARPETA, `${nombre}-${info.project.name}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
  };
  await fijarModo(context, modo);
  await comoRegistrado(context);
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "share", { value: async () => undefined, configurable: true }));
  const apodo = await elegirApodo(page);

  await page.goto("/competir");
  await expect(page.getByRole("region", { name: "Torneo semanal" })).toBeVisible();
  await foto(page, "00-competir");
  await page.getByRole("region", { name: "Torneo semanal" }).getByRole("link", { name: "Empezar" }).click();
  await expect(page.getByRole("heading", { name: "Antes de empezar" })).toBeVisible();
  await foto(page, "01-torneo-aviso");
  await page.getByRole("button", { name: "Empezar el torneo" }).click();
  await expect(page.getByText(/^Torneo semanal · Setup 1 de 20$/)).toBeVisible();
  await foto(page, "02-torneo-jugar");
  await jugarOcultos(page, 20);
  await expect(page.getByText("Ya está: los resultados salen el lunes")).toBeVisible();
  await foto(page, "03-torneo-terminado");
  await cerrarTorneo(page, request);
  await foto(page, "04-torneo-resultado");

  // un duelo: el reto, la invitación del invitado, su juego, su espera y el resultado
  await page.goto("/competir");
  await page.getByRole("button", { name: "Retar a alguien" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tu duelo" })).toBeVisible();
  const codigo = new URL(page.url()).pathname.split("/").pop()!;
  await foto(page, "05-duelo-creado");
  const otro = await otroNavegador(browser, info);
  await fijarModo(otro, modo);
  const invitado = await otro.newPage();
  await invitado.goto(`/duelo/${codigo}`);
  await expect(invitado.getByRole("heading", { level: 1, name: `${apodo} te reta a 10 setups. ¿Le ganas?` })).toBeVisible();
  await foto(invitado, "06-duelo-invitacion");
  await invitado.getByRole("button", { name: "Jugar" }).click();
  await expect(invitado.getByText(/Setup 1 de 10$/)).toBeVisible();
  await foto(invitado, "07-duelo-jugar");
  await jugarOcultos(invitado, 10);
  await expect(invitado.getByText(new RegExp(`^Esperando a ${apodo} · quedan `))).toBeVisible();
  await foto(invitado, "08-duelo-esperando");
  await page.goto(`/duelo/${codigo}`);
  await page.getByRole("button", { name: "Jugar" }).click();
  await jugarOcultos(page, 10);
  await expect(page.getByRole("button", { name: "Revancha" })).toBeVisible();
  await foto(page, "09-duelo-resultado");
  await otro.close();

  await page.goto("/rango");
  await expect(page.getByRole("heading", { level: 1, name: "Tu rango" })).toBeVisible();
  await foto(page, "10-tu-rango");
  await page.goto("/jugador/Toro_Toro0");
  await expect(page.getByRole("list", { name: "Sus medallas" })).toBeVisible();
  await foto(page, "11-perfil-medallas-insignias");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Torneo semanal" })).toBeVisible();
  await foto(page, "12-inicio");
});
