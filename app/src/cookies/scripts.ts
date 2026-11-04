/**
 * La carga de los píxeles de Meta y TikTok y de Cloudflare Web Analytics (spec del hito 11, §6.1). La CSP no admite
 * scripts en línea, así que los «snippets» oficiales se reproducen aquí: crean la cola (`fbq`, `ttq`) que guarda las
 * llamadas hasta que llega el script, y solo se inyecta `<script src>`. Sin coincidencia avanzada: nunca se envía el
 * email ni otro dato de la cuenta. Si un bloqueador impide el script, la cola se queda sin leer y nada falla.
 */
import type { ConfigCookies } from "./configuracion";

const SCRIPT_META = "https://connect.facebook.net/en_US/fbevents.js";
const SCRIPT_TIKTOK = "https://analytics.tiktok.com/i18n/pixel/events.js";
const SCRIPT_ANALITICA = "https://static.cloudflareinsights.com/beacon.min.js";

type Llamadas = (...args: unknown[]) => void;
interface Fbq extends Llamadas { queue: unknown[][]; callMethod?: Llamadas; push: Fbq; loaded: boolean; version: string }
type Ttq = unknown[][] & Record<string, Llamadas>;
interface Ventana { fbq?: Fbq; _fbq?: Fbq; ttq?: Ttq; TiktokAnalyticsObject?: string }
const ventana = () => window as unknown as Ventana;

function inyectar(src: string, atributos: Record<string, string> = {}): void {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  for (const [k, v] of Object.entries(atributos)) s.setAttribute(k, v);
  s.addEventListener("error", () => console.warn(`No se ha podido cargar ${new URL(src).hostname}`));
  document.head.appendChild(s);
}

/** El snippet de Meta (fbevents), sin el script en línea. */
function cargarMeta(id: string): void {
  const w = ventana();
  if (w.fbq) return;
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  w.fbq = fbq;
  w._fbq ??= fbq;
  inyectar(SCRIPT_META);
  fbq("init", id);
  fbq("track", "PageView");
}

const METODOS_TIKTOK = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie",
  "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];

/** El snippet de TikTok (ttq), sin el script en línea. */
function cargarTiktok(id: string): void {
  const w = ventana();
  if (w.ttq) return;
  w.TiktokAnalyticsObject = "ttq";
  const ttq = [] as unknown as Ttq & { _i?: Record<string, unknown>; _t?: Record<string, number>; _o?: Record<string, unknown> };
  for (const m of METODOS_TIKTOK) ttq[m] = (...args: unknown[]) => { ttq.push([m, ...args]); };
  ttq._i = { [id]: Object.assign([], { _u: SCRIPT_TIKTOK }) };
  ttq._t = { [id]: Date.now() };
  ttq._o = { [id]: {} };
  w.ttq = ttq;
  inyectar(`${SCRIPT_TIKTOK}?sdkid=${encodeURIComponent(id)}&lib=ttq`);
  ttq.page();
}

/** Carga los píxeles configurados y envía la primera visita de página. Llamarla otra vez no hace nada. */
export function cargarPixeles(c: ConfigCookies): void {
  if (c.meta) cargarMeta(c.meta);
  if (c.tiktok) cargarTiktok(c.tiktok);
}

/** Una visita de página nueva (cambio de ruta). Sin píxeles cargados, nada. */
export function paginaVista(): void {
  const w = ventana();
  w.fbq?.("track", "PageView");
  w.ttq?.page?.();
}

/** La cuenta recién creada. Sin píxeles cargados, nada. */
export function registroCompletado(): void {
  const w = ventana();
  w.fbq?.("track", "CompleteRegistration");
  w.ttq?.track?.("CompleteRegistration");
}

/**
 * Caduca las cookies propias de los píxeles (las que la app puede borrar: `_fbp`, `_fbc` y `_ttp`), en la ruta raíz,
 * sin dominio y con el de la página y sus padres (los píxeles las ponen en el dominio de primer nivel).
 */
export function borrarCookiesPixeles(): void {
  const partes = location.hostname.split(".");
  const dominios = [""];
  for (let i = 0; i < partes.length - 1; i++) dominios.push(`; domain=.${partes.slice(i).join(".")}`);
  for (const nombre of ["_fbp", "_fbc", "_ttp"]) {
    for (const dominio of dominios) document.cookie = `${nombre}=; Max-Age=0; path=/${dominio}`;
  }
}

/** Cloudflare Web Analytics: sin cookies, así que no pide permiso. Una sola vez. */
export function cargarAnalitica(token: string): void {
  if (document.querySelector(`script[src="${SCRIPT_ANALITICA}"]`)) return;
  inyectar(SCRIPT_ANALITICA, { defer: "", "data-cf-beacon": JSON.stringify({ token }) });
}
