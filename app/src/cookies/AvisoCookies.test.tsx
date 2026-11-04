import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderizar } from "../test/renderizar";
import { registroCompletado } from "./scripts";

// Ajustes dibuja un gráfico de ejemplo, que jsdom no puede pintar (como en Ajustes.test.tsx)
vi.mock("../graficos/Grafico", () => ({ Grafico: () => <div /> }));
vi.mock("./scripts", async (original) => ({ ...(await original<typeof import("./scripts")>()), registroCompletado: vi.fn() }));

const ventana = window as unknown as Record<string, unknown>;
const scripts = () => [...document.querySelectorAll("script")].map((s) => s.src);
const aviso = () => screen.queryByRole("region", { name: "Aviso de cookies" });

afterEach(() => {
  document.querySelectorAll("script").forEach((s) => s.remove());
  for (const k of ["fbq", "_fbq", "ttq", "TiktokAnalyticsObject"]) delete ventana[k];
  vi.unstubAllEnvs();
  vi.mocked(registroCompletado).mockClear();
});

const conPixeles = () => {
  vi.stubEnv("VITE_PIXEL_META", "111");
  vi.stubEnv("VITE_PIXEL_TIKTOK", "AAA");
};

describe("el aviso de cookies", () => {
  it("sin píxeles no hay aviso, y Ajustes dice que no se usan cookies con permiso", async () => {
    renderizar("/ajustes");
    expect(await screen.findByText("Esta app no usa cookies que necesiten tu permiso.")).toBeInTheDocument();
    expect(aviso()).toBeNull();
    expect(screen.queryByRole("button", { name: "Cambiar tu elección" })).toBeNull();
    expect(scripts()).toEqual([]);
  });

  it("con píxeles sale en /bienvenida y en /duelo/abc; no en un ejercicio", async () => {
    conPixeles();
    const { router } = renderizar("/bienvenida", { bienvenida: true });
    expect(await screen.findByRole("region", { name: "Aviso de cookies" })).toBeInTheDocument();
    await router.navigate("/duelo/abc");
    expect(await screen.findByRole("region", { name: "Aviso de cookies" })).toBeInTheDocument();
    await router.navigate("/diario");
    await vi.waitFor(() => expect(aviso()).toBeNull());
    await router.navigate("/");
    expect(await screen.findByRole("region", { name: "Aviso de cookies" })).toBeInTheDocument();
  });

  it("Aceptar y Rechazar tienen la misma clase", async () => {
    conPixeles();
    renderizar("/");
    const region = await screen.findByRole("region", { name: "Aviso de cookies" });
    const aceptar = within(region).getByRole("button", { name: "Aceptar" });
    const rechazar = within(region).getByRole("button", { name: "Rechazar" });
    expect(aceptar.className).toBe(rechazar.className);
    expect(within(region).getByRole("link", { name: "Más información" })).toHaveAttribute("href", "/legal/cookies");
  });

  it("rechazar lo cierra sin cargar ningún script", async () => {
    conPixeles();
    const { router } = renderizar("/");
    await userEvent.click(within(await screen.findByRole("region", { name: "Aviso de cookies" })).getByRole("button", { name: "Rechazar" }));
    expect(aviso()).toBeNull();
    await router.navigate("/entrenar");
    expect(scripts()).toEqual([]);
    expect(ventana.fbq).toBeUndefined();
    expect(JSON.parse(localStorage.getItem("consentimiento-cookies")!)).toMatchObject({ decision: "rechazar", version: "meta+tiktok" });
  });

  it("aceptar carga los scripts y lo cierra; cada cambio de pantalla es una visita", async () => {
    conPixeles();
    const { router } = renderizar("/");
    await userEvent.click(within(await screen.findByRole("region", { name: "Aviso de cookies" })).getByRole("button", { name: "Aceptar" }));
    expect(aviso()).toBeNull();
    expect(scripts().sort()).toEqual([
      "https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=AAA&lib=ttq",
      "https://connect.facebook.net/en_US/fbevents.js",
    ]);
    const visitas = () => (ventana.fbq as { queue: unknown[][] }).queue.filter((a) => a[1] === "PageView").length;
    expect(visitas()).toBe(1);
    await router.navigate("/entrenar");
    await vi.waitFor(() => expect(visitas()).toBe(2));
  });

  it("una elección guardada no vuelve a preguntar y, si fue aceptar, carga al abrir", async () => {
    conPixeles();
    localStorage.setItem("consentimiento-cookies", JSON.stringify({ decision: "aceptar", fecha: new Date().toISOString(), version: "meta+tiktok" }));
    renderizar("/");
    await vi.waitFor(() => expect(scripts()).toHaveLength(2));
    expect(aviso()).toBeNull();
  });

  it("Ajustes → Cambiar tu elección lo vuelve a abrir con la elección actual marcada", async () => {
    conPixeles();
    localStorage.setItem("consentimiento-cookies", JSON.stringify({ decision: "rechazar", fecha: new Date().toISOString(), version: "meta+tiktok" }));
    renderizar("/ajustes");
    expect(await screen.findByText("Tu elección: rechazadas")).toBeInTheDocument();
    expect(aviso()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cambiar tu elección" }));
    const region = await screen.findByRole("region", { name: "Aviso de cookies" });
    expect(within(region).getByRole("button", { name: "Rechazar" })).toHaveAttribute("aria-pressed", "true");
    expect(within(region).getByRole("button", { name: "Aceptar" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(within(region).getByRole("button", { name: "Aceptar" }));
    expect(await screen.findByText("Tu elección: aceptadas")).toBeInTheDocument();
    expect(scripts()).toHaveLength(2);
  });

  it("de aceptar a rechazar borra las cookies de los píxeles y recarga", async () => {
    conPixeles();
    localStorage.setItem("consentimiento-cookies", JSON.stringify({ decision: "aceptar", fecha: new Date().toISOString(), version: "meta+tiktok" }));
    const recargar = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, hostname: "localhost", reload: recargar } as Location);
    document.cookie = "_fbp=fb.1.2; path=/";
    renderizar("/ajustes");
    await userEvent.click(await screen.findByRole("button", { name: "Cambiar tu elección" }));
    await userEvent.click(within(await screen.findByRole("region", { name: "Aviso de cookies" })).getByRole("button", { name: "Rechazar" }));
    expect(recargar).toHaveBeenCalled();
    expect(document.cookie).not.toContain("_fbp");
    vi.restoreAllMocks();
  });

  it("en /acceso/email no se cargan los píxeles aunque estén aceptados: su URL lleva el código de acceso (revisión final)", async () => {
    conPixeles();
    localStorage.setItem("consentimiento-cookies", JSON.stringify({ decision: "aceptar", fecha: new Date().toISOString(), version: "meta+tiktok" }));
    const { router } = renderizar("/acceso/email?apiKey=k&oobCode=SECRETO&mode=signIn", { acceso: { completarEnlaceEmail: () => new Promise(() => {}) } });
    expect(await screen.findByRole("heading", { name: "Completando el acceso…" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(scripts()).toEqual([]);
    expect(ventana.fbq).toBeUndefined();
    await router.navigate("/");
    await vi.waitFor(() => expect(scripts()).toHaveLength(2));
  });

  it("el aviso no mueve el foco", async () => {
    conPixeles();
    renderizar("/");
    await screen.findByRole("region", { name: "Aviso de cookies" });
    expect(document.activeElement).toBe(document.body);
  });
});

describe("registro completado", () => {
  const invitado = () => ({ yo: vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 2, mayorEdad: false })) });

  async function registrarse() {
    await userEvent.click(await screen.findByRole("button", { name: "Crea tu cuenta gratis" }));
    const panel = await screen.findByRole("dialog");
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Tengo 18 años o más" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Continuar con Google" }));
  }

  it("crear la cuenta llama a registroCompletado y entrar en una existente no", async () => {
    const r = renderizar("/perfil", { cliente: invitado() });
    await registrarse();
    expect(await screen.findByText("Cuenta creada")).toBeInTheDocument();
    expect(registroCompletado).toHaveBeenCalledTimes(1);
    r.unmount();

    renderizar("/perfil", { acceso: { registrarConGoogle: async () => ({ tipo: "existente", paseInvitado: "p" }) }, cliente: invitado() });
    await registrarse();
    expect(await screen.findByText("Has entrado en tu cuenta")).toBeInTheDocument();
    expect(registroCompletado).toHaveBeenCalledTimes(1);
  });
});
