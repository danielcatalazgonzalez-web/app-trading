import { afterEach, describe, expect, it, vi } from "vitest";
import { hayPixeles, leerConfiguracion, versionPixeles } from "./configuracion";
import { CADUCIDAD_DIAS, guardarDecision, leerDecision } from "./consentimiento";
import { borrarCookiesPixeles, cargarAnalitica, cargarPixeles, paginaVista, registroCompletado } from "./scripts";

const DIA = 86_400_000;
const T = Date.parse("2026-11-04T10:00:00Z");
const ventana = window as unknown as Record<string, unknown>;

const scripts = () => [...document.querySelectorAll("script")].map((s) => s.src);

afterEach(() => {
  document.querySelectorAll("script").forEach((s) => s.remove());
  for (const k of ["fbq", "_fbq", "ttq", "TiktokAnalyticsObject"]) delete ventana[k];
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("configuración", () => {
  it("sin identificadores no hay píxeles", () => {
    expect(leerConfiguracion()).toEqual({});
    expect(hayPixeles({})).toBe(false);
    expect(hayPixeles({ analitica: "abc" })).toBe(false);
  });

  it("lee los identificadores de la build", () => {
    vi.stubEnv("VITE_PIXEL_META", "111");
    vi.stubEnv("VITE_CF_ANALYTICS", "tok");
    expect(leerConfiguracion()).toEqual({ meta: "111", analitica: "tok" });
  });

  it("descarta un identificador con caracteres raros", () => {
    vi.stubEnv("VITE_PIXEL_TIKTOK", "AB\"><script>");
    expect(leerConfiguracion()).toEqual({});
  });

  it("en modo local, «pruebas-pixeles» manda; fuera de él, no", () => {
    localStorage.setItem("pruebas-pixeles", JSON.stringify({ meta: "999", tiktok: "TT1" }));
    expect(leerConfiguracion()).toEqual({});
    vi.stubEnv("VITE_ACCESO", "local");
    expect(leerConfiguracion()).toEqual({ meta: "999", tiktok: "TT1" });
  });

  it("versionPixeles cambia con la lista", () => {
    expect(versionPixeles({ meta: "1" })).toBe("meta");
    expect(versionPixeles({ meta: "1", tiktok: "2", analitica: "x" })).toBe("meta+tiktok");
    expect(versionPixeles({ tiktok: "2" })).toBe("tiktok");
  });
});

describe("consentimiento", () => {
  it("la decisión se guarda y caduca a los 365 días", () => {
    guardarDecision("aceptar", "meta", T);
    expect(leerDecision("meta", T + 364 * DIA)).toBe("aceptar");
    expect(leerDecision("meta", T + (CADUCIDAD_DIAS + 1) * DIA)).toBeNull();
    expect(JSON.parse(localStorage.getItem("consentimiento-cookies")!)).toMatchObject({ decision: "aceptar", version: "meta" });
  });

  it("otra versión vuelve a preguntar", () => {
    guardarDecision("rechazar", "meta", T);
    expect(leerDecision("meta", T)).toBe("rechazar");
    expect(leerDecision("meta+tiktok", T)).toBeNull();
  });

  it("un valor estropeado vuelve a preguntar", () => {
    localStorage.setItem("consentimiento-cookies", "{no es json");
    expect(leerDecision("meta", T)).toBeNull();
    localStorage.setItem("consentimiento-cookies", JSON.stringify({ decision: "quizá", fecha: new Date(T).toISOString(), version: "meta" }));
    expect(leerDecision("meta", T)).toBeNull();
  });

  it("sin almacenamiento: null y sin errores", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("SecurityError"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("SecurityError"); });
    expect(() => guardarDecision("aceptar", "meta", T)).not.toThrow();
    expect(leerDecision("meta", T)).toBeNull();
    expect(() => leerConfiguracion()).not.toThrow();
  });
});

describe("carga de los scripts", () => {
  it("cargarPixeles inyecta un script por proveedor configurado, una sola vez", () => {
    cargarPixeles({ meta: "111", tiktok: "AAA" });
    cargarPixeles({ meta: "111", tiktok: "AAA" });
    expect(scripts().sort()).toEqual([
      "https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=AAA&lib=ttq",
      "https://connect.facebook.net/en_US/fbevents.js",
    ]);
    const fbq = ventana.fbq as { queue: unknown[][] };
    expect(fbq.queue.map((a) => [...a])).toEqual([["init", "111"], ["track", "PageView"]]);
    const ttq = ventana.ttq as unknown[][];
    expect(ttq.map((a) => a[0])).toEqual(["page"]);
  });

  it("solo carga el proveedor configurado", () => {
    cargarPixeles({ tiktok: "AAA" });
    expect(scripts()).toEqual(["https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=AAA&lib=ttq"]);
    expect(ventana.fbq).toBeUndefined();
  });

  it("paginaVista y registroCompletado van a los dos", () => {
    cargarPixeles({ meta: "111", tiktok: "AAA" });
    paginaVista();
    registroCompletado();
    const fbq = ventana.fbq as { queue: unknown[][] };
    expect(fbq.queue.slice(2).map((a) => [...a])).toEqual([["track", "PageView"], ["track", "CompleteRegistration"]]);
    expect((ventana.ttq as unknown[][]).map((a) => a[0])).toEqual(["page", "page", "track"]);
  });

  it("con el script bloqueado (onerror), registroCompletado no lanza", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    cargarPixeles({ meta: "111", tiktok: "AAA" });
    document.querySelectorAll("script").forEach((s) => s.dispatchEvent(new Event("error")));
    expect(aviso).toHaveBeenCalledTimes(2);
    expect(() => registroCompletado()).not.toThrow();
    expect(() => paginaVista()).not.toThrow();
  });

  it("registroCompletado sin píxeles cargados no hace nada", () => {
    expect(() => registroCompletado()).not.toThrow();
    expect(() => paginaVista()).not.toThrow();
    expect(ventana.fbq).toBeUndefined();
    expect(ventana.ttq).toBeUndefined();
    expect(scripts()).toEqual([]);
  });

  it("cargarAnalitica inyecta el beacon con su token una vez", () => {
    cargarAnalitica("tok123");
    cargarAnalitica("tok123");
    const beacons = [...document.querySelectorAll<HTMLScriptElement>("script[data-cf-beacon]")];
    expect(beacons).toHaveLength(1);
    expect(beacons[0].src).toBe("https://static.cloudflareinsights.com/beacon.min.js");
    expect(JSON.parse(beacons[0].dataset.cfBeacon!)).toEqual({ token: "tok123" });
  });

  it("borrarCookiesPixeles caduca las cookies de los píxeles", () => {
    document.cookie = "_fbp=fb.1.123; path=/";
    document.cookie = "_ttp=abc; path=/";
    document.cookie = "otra=1; path=/";
    borrarCookiesPixeles();
    expect(document.cookie).toBe("otra=1");
    document.cookie = "otra=; Max-Age=0; path=/";
  });
});
