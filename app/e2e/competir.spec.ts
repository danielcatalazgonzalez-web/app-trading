import { expect, test } from "@playwright/test";
import { cerrarTorneo, comoRegistrado, elegirApodo, entrarSinCuenta, fallosGraves, jugarOcultos, otroNavegador, semanaTorneo, sembrarCompetir } from "./ayudas";

// Necesita el catálogo local y los jugadores de prueba (npm run sembrar-rankings -w @app/api). La prueba del torneo cierra
// el de esta semana con la tarea programada: antes y después se deja en blanco (npm run sembrar-competir -w @app/api).
test.beforeAll(sembrarCompetir);
test.afterAll(sembrarCompetir);

test("el torneo semanal: un registrado con apodo juega los 20 y, al cerrarse, ve su puesto, el azar y la revisión", async ({ page, context, request }) => {
  await comoRegistrado(context);
  await elegirApodo(page);
  await page.goto("/competir");
  await expect(page.getByRole("heading", { level: 1, name: "Competir" })).toBeVisible();
  await page.getByRole("region", { name: "Torneo semanal" }).getByRole("link", { name: "Empezar" }).click();
  await expect(page.getByRole("heading", { name: "Antes de empezar" })).toBeVisible();
  expect(await fallosGraves(page)).toEqual([]);
  await page.getByRole("button", { name: "Empezar el torneo" }).click();
  await expect(page.getByText(/^Torneo semanal · Setup 1 de 20$/)).toBeVisible();
  expect(await fallosGraves(page)).toEqual([]);
  await jugarOcultos(page, 20);
  await expect(page.getByText("Ya está: los resultados salen el lunes")).toBeVisible();

  await page.goto(`/competir/semanal/${semanaTorneo().clave}`);
  await expect(page.getByText("Este torneo aún no ha cerrado: los resultados salen el lunes.")).toBeVisible();
  await cerrarTorneo(page, request);
  await expect(page.getByRole("list", { name: "Clasificación" }).getByText("El azar")).toBeVisible();
  await expect(page.getByRole("list", { name: "Los 20 setups" }).getByRole("listitem")).toHaveCount(20);
  expect(await fallosGraves(page)).toEqual([]);
});

test("un duelo por enlace: A reta, un invitado lo acepta y juega sin registrarse, y los dos ven el resultado (A, con «Revancha»; el invitado, con la invitación a registrarse)", async ({ page, context, browser }, info) => {
  await comoRegistrado(context);
  // el botón de compartir del sistema no se abre en las pruebas: se da por compartido
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "share", { value: async () => undefined, configurable: true }));
  const apodo = await elegirApodo(page);
  await page.goto("/competir");
  await page.getByRole("button", { name: "Retar a alguien" }).click();
  await expect(page).toHaveURL(/\/duelo\/[A-Za-z0-9_-]{16}$/);
  const codigo = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("heading", { level: 1, name: "Tu duelo" })).toBeVisible();
  await expect(page.getByText(/^Llevas 0 de 10 · quedan /)).toBeVisible();
  expect(await fallosGraves(page)).toEqual([]);

  const otro = await otroNavegador(browser, info);
  const invitado = await otro.newPage();
  await invitado.goto(`/duelo/${codigo}`);
  // antes de jugar por primera vez, el invitado confirma la edad en la bienvenida y vuelve al duelo
  await expect(invitado).toHaveURL(/\/bienvenida$/);
  await entrarSinCuenta(invitado);
  await expect(invitado).toHaveURL(new RegExp(`/duelo/${codigo}$`));
  await expect(invitado.getByRole("heading", { level: 1, name: `${apodo} te reta a 10 setups. ¿Le ganas?` })).toBeVisible();
  expect(await fallosGraves(invitado)).toEqual([]);
  await invitado.getByRole("button", { name: "Jugar" }).click();
  await jugarOcultos(invitado, 10);
  await expect(invitado.getByText(new RegExp(`^Esperando a ${apodo} · quedan `))).toBeVisible();
  expect(await fallosGraves(invitado)).toEqual([]);

  await page.goto(`/duelo/${codigo}`);
  await page.getByRole("button", { name: "Jugar" }).click();
  await jugarOcultos(page, 10);
  await expect(page.getByRole("heading", { level: 1, name: /^(Has ganado|Has perdido|Empate)$/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Los 10 setups" }).getByRole("listitem")).toHaveCount(10);
  await expect(page.getByRole("button", { name: "Revancha" })).toBeVisible();
  expect(await fallosGraves(page)).toEqual([]);

  await invitado.reload();
  await expect(invitado.getByRole("heading", { level: 1, name: /^(Has ganado|Has perdido|Empate)$/ })).toBeVisible();
  await expect(invitado.getByText("Crea tu cuenta gratis para conservar tu rango y retar a tus amigos.")).toBeVisible();
  await expect(invitado.getByRole("button", { name: "Revancha" })).toHaveCount(0);   // retar pide cuenta
  expect(await fallosGraves(invitado)).toEqual([]);
  await otro.close();
});
