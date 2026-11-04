/**
 * Qué píxeles y qué analítica hay configurados (spec del hito 11, §6.1): los identificadores van en la build
 * (`VITE_PIXEL_META`, `VITE_PIXEL_TIKTOK` y `VITE_CF_ANALYTICS`). Sin ninguno de los dos píxeles no hay aviso de
 * cookies ni se carga nada que necesite permiso.
 */
export interface ConfigCookies {
  meta?: string;
  tiktok?: string;
  analitica?: string;
}

/** Clave de `localStorage` con la que las pruebas de extremo a extremo ponen identificadores falsos (solo en modo local). */
const CLAVE_PRUEBAS = "pruebas-pixeles";

/** Los identificadores van en URLs y atributos: solo letras, números, «-» y «_». Uno raro se descarta. */
const valido = (v: unknown): string | undefined => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : undefined);

function limpiar(c: { meta?: unknown; tiktok?: unknown; analitica?: unknown }): ConfigCookies {
  const r: ConfigCookies = {};
  const meta = valido(c.meta), tiktok = valido(c.tiktok), analitica = valido(c.analitica);
  if (meta) r.meta = meta;
  if (tiktok) r.tiktok = tiktok;
  if (analitica) r.analitica = analitica;
  return r;
}

export function leerConfiguracion(): ConfigCookies {
  // Vite sustituye la constante al compilar: en la build de producción esta rama desaparece del paquete.
  if (import.meta.env.VITE_ACCESO === "local") {
    try {
      const pruebas = localStorage.getItem(CLAVE_PRUEBAS);
      if (pruebas) return limpiar(JSON.parse(pruebas) as ConfigCookies);
    } catch {
      // sin almacenamiento o con un valor estropeado: los de la build
    }
  }
  return limpiar({
    meta: import.meta.env.VITE_PIXEL_META, tiktok: import.meta.env.VITE_PIXEL_TIKTOK, analitica: import.meta.env.VITE_CF_ANALYTICS,
  });
}

export const hayPixeles = (c: ConfigCookies): boolean => !!(c.meta || c.tiktok);

/** Los proveedores configurados, en orden («meta+tiktok»): si cambian, se vuelve a preguntar. */
export const versionPixeles = (c: ConfigCookies): string => (["meta", "tiktok"] as const).filter((k) => c[k]).join("+");
