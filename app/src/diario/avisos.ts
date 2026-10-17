/**
 * Los avisos del reto diario en el dispositivo (spec del hito 6, §8): si puede recibirlos y si ya están activos. El
 * permiso solo se pide al pulsar «Activar avisos» (tarea 7 del plan), nunca al abrir nada.
 */
export type SoporteAvisos = "si" | "instalar_iphone" | "ios_viejo" | "no";

function entornoActual(): { ua: string; standalone: boolean; push: boolean } {
  const standalone = (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches)
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const push = "serviceWorker" in navigator && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;
  return { ua: navigator.userAgent, standalone, push };
}

/**
 * «si» con Web Push; en iPhone, los avisos solo llegan con la app en la pantalla de inicio (iOS 16.4 o posterior): sin
 * instalar, la guía; antes de 16.4, no se puede.
 */
export function soporteAvisos(entorno = entornoActual()): SoporteAvisos {
  const ios = /\b(?:iPhone|iPad|iPod)\b.*? OS (\d+)_(\d+)/.exec(entorno.ua);
  if (ios) {
    const [mayor, menor] = [Number(ios[1]), Number(ios[2])];
    if (mayor < 16 || (mayor === 16 && menor < 4)) return "ios_viejo";
    if (!entorno.standalone) return "instalar_iphone";
  }
  return entorno.push ? "si" : "no";
}

/** Con el permiso concedido y una suscripción en el service worker (si el service worker no responde en 3 s, no). */
export async function avisosActivos(): Promise<boolean> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return false;
  try {
    const registro = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
    return !!registro && !!(await registro.pushManager.getSubscription());
  } catch {
    return false;
  }
}
