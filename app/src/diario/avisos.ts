/**
 * Los avisos del reto diario en el dispositivo (spec del hito 6, §8): si puede recibirlos, si ya están activos, y
 * activarlos o quitarlos. El permiso solo se pide al activarlos (al pulsar el interruptor), nunca al abrir nada.
 */
import type { Cliente } from "../api/cliente";
import { zonaDispositivo } from "./fecha";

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

/** El permiso de avisos del navegador («no» si no hay API de avisos). */
export function permisoAvisos(): NotificationPermission | "no" {
  return typeof Notification === "undefined" ? "no" : Notification.permission;
}

const deB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/**
 * Pide el permiso y, si lo da, suscribe el service worker con la clave pública del servidor (reutiliza la suscripción
 * si ya había una) y la guarda con la zona del dispositivo, la hora del aviso y el recordatorio.
 */
export async function activarAvisos(cliente: Cliente, o: { horaAviso: string; recordatorio: boolean }): Promise<"activados" | "denegado" | "no_soportado"> {
  if (soporteAvisos() !== "si") return "no_soportado";
  if ((await Notification.requestPermission()) !== "granted") return "denegado";
  const registro = await navigator.serviceWorker.ready;
  const suscripcion = await registro.pushManager.getSubscription()
    ?? await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64u(await cliente.claveAvisos()) });
  const { endpoint, keys } = suscripcion.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await cliente.guardarSuscripcion({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, zona: zonaDispositivo(), ...o });
  return "activados";
}

/** Quita la suscripción, en el servidor y en el navegador. */
export async function desactivarAvisos(cliente: Cliente): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const suscripcion = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!suscripcion) return;
  await cliente.borrarSuscripcion(suscripcion.endpoint);
  await suscripcion.unsubscribe();
}
