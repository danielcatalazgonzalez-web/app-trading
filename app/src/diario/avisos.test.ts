import { afterEach, describe, expect, it, vi } from "vitest";
import { avisosActivos, soporteAvisos } from "./avisos";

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
