/**
 * Cloudflare Web Analytics, lo único de terceros que queda en el navegador: no usa cookies ni guarda nada, así que no pide
 * permiso. Los píxeles de Meta y TikTok se quitaron (auditoría del 2026-11-04, §3.1.1; decisión del autor): corrían en el
 * mismo origen que la app y, con su CDN comprometido, podían leer la sesión de Firebase. Si un día hacen falta, mejor la API
 * de conversiones desde el servidor que sus scripts aquí.
 */
const SCRIPT_ANALITICA = "https://static.cloudflareinsights.com/beacon.min.js";
/** Clave de `localStorage` con la que las pruebas de extremo a extremo ponen un token falso (solo en modo local). */
const CLAVE_PRUEBAS = "pruebas-analitica";

/** El token va en un atributo: solo letras, números, «-» y «_». Uno raro se descarta. */
const valido = (v: unknown): string | undefined => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : undefined);

/** El token de Web Analytics de la build (`VITE_CF_ANALYTICS`), o ninguno. */
export function tokenAnalitica(): string | undefined {
  // Vite sustituye la constante al compilar: en la build de producción esta rama desaparece del paquete.
  if (import.meta.env.VITE_ACCESO === "local") {
    try {
      const pruebas = valido(localStorage.getItem(CLAVE_PRUEBAS));
      if (pruebas) return pruebas;
    } catch {
      // sin almacenamiento: el de la build
    }
  }
  return valido(import.meta.env.VITE_CF_ANALYTICS);
}

/** Inyecta el beacon con su token, una sola vez. Si un bloqueador lo impide, no falla nada. */
export function cargarAnalitica(token: string): void {
  if (document.querySelector(`script[src="${SCRIPT_ANALITICA}"]`)) return;
  const s = document.createElement("script");
  s.defer = true;
  s.src = SCRIPT_ANALITICA;
  s.setAttribute("data-cf-beacon", JSON.stringify({ token }));
  s.addEventListener("error", () => console.warn("No se ha podido cargar static.cloudflareinsights.com"));
  document.head.appendChild(s);
}
