import { afterEach, describe, expect, it, vi } from "vitest";
import type { Cliente } from "../api/cliente";
import { activarAvisos, avisosActivos, desactivarAvisos, soporteAvisos } from "./avisos";
import { zonaDispositivo } from "./fecha";

const IPHONE_17 = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPHONE_16_0 = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

afterEach(() => vi.unstubAllGlobals());

describe("¿puede recibir avisos este dispositivo?", () => {
  it("iPhone sin instalar → la guía; iOS anterior a 16.4 → no puede; Chrome con PushManager → sí; sin push → no", () => {
    expect(soporteAvisos({ ua: IPHONE_17, standalone: false, push: false })).toBe("instalar_iphone");
    expect(soporteAvisos({ ua: IPHONE_17, standalone: true, push: true })).toBe("si");
    expect(soporteAvisos({ ua: IPHONE_16_0, standalone: false, push: false })).toBe("ios_viejo");
    expect(soporteAvisos({ ua: CHROME, standalone: false, push: true })).toBe("si");
    expect(soporteAvisos({ ua: CHROME, standalone: false, push: false })).toBe("no");
  });

  it("activos: con el permiso concedido y una suscripción en el service worker", async () => {
    const getSubscription = vi.fn(async (): Promise<object | null> => ({ endpoint: "https://fcm.googleapis.com/x" }));
    vi.stubGlobal("Notification", { permission: "granted" });
    Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager: { getSubscription } }) }, configurable: true });
    expect(await avisosActivos()).toBe(true);
    getSubscription.mockResolvedValueOnce(null);
    expect(await avisosActivos()).toBe(false);
    vi.stubGlobal("Notification", { permission: "denied" });
    expect(await avisosActivos()).toBe(false);
  });
});

describe("activar y desactivar los avisos", () => {
  const CHROME_PUSH = () => {
    Object.defineProperty(navigator, "userAgent", { value: CHROME, configurable: true });
    vi.stubGlobal("PushManager", function PushManager() {});
  };
  // la clave pública VAPID en base64url: 65 bytes (0x04 ‖ x ‖ y)
  const CLAVE = btoa(String.fromCharCode(4, ...Array.from({ length: 64 }, (_, i) => i))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  function navegadorConPush(permiso: NotificationPermission) {
    CHROME_PUSH();
    const requestPermission = vi.fn(async () => permiso);
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: vi.fn(async () => true) };
    const subscribe = vi.fn(async () => sub);
    const getSubscription = vi.fn(async () => null as typeof sub | null);
    Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }) }, configurable: true });
    return { requestPermission, subscribe, getSubscription, sub };
  }
  const clienteAvisos = () => ({ claveAvisos: vi.fn(async () => CLAVE), guardarSuscripcion: vi.fn(async () => {}), borrarSuscripcion: vi.fn(async () => {}) });

  it("con el permiso concedido: se suscribe con la clave del servidor y guarda la suscripción con la zona y la hora", async () => {
    const n = navegadorConPush("granted");
    const c = clienteAvisos();
    expect(await activarAvisos(c as unknown as Cliente, { horaAviso: "08:30", recordatorio: false })).toBe("activados");
    expect(n.requestPermission).toHaveBeenCalledTimes(1);
    const opciones = (n.subscribe.mock.calls[0] as unknown as [PushSubscriptionOptionsInit])[0];
    expect(opciones.userVisibleOnly).toBe(true);
    expect(Array.from(opciones.applicationServerKey as Uint8Array)).toEqual([4, ...Array.from({ length: 64 }, (_, i) => i)]);
    expect(c.guardarSuscripcion).toHaveBeenCalledWith({ endpoint: n.sub.endpoint, keys: { p256dh: "p", auth: "a" }, zona: zonaDispositivo(),
      horaAviso: "08:30", recordatorio: false });
  });

  it("con el permiso denegado: «denegado» y no se suscribe", async () => {
    const n = navegadorConPush("denied");
    const c = clienteAvisos();
    expect(await activarAvisos(c as unknown as Cliente, { horaAviso: "09:00", recordatorio: true })).toBe("denegado");
    expect(n.subscribe).not.toHaveBeenCalled();
    expect(c.guardarSuscripcion).not.toHaveBeenCalled();
  });

  it("desactivar borra la suscripción en el servidor y en el navegador", async () => {
    const n = navegadorConPush("granted");
    n.getSubscription.mockResolvedValue(n.sub);
    const c = clienteAvisos();
    await desactivarAvisos(c as unknown as Cliente);
    expect(c.borrarSuscripcion).toHaveBeenCalledWith(n.sub.endpoint);
    expect(n.sub.unsubscribe).toHaveBeenCalled();
  });
});
