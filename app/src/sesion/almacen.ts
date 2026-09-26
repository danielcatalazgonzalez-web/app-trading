import { createStore, del, delMany, get, set } from "idb-keyval";
import type { Almacen } from "./tipos";

/** Sesión en curso, las aparcadas, «antes» precargados y cola de respuestas en IndexedDB (nunca en la caché del navegador). */
export function crearAlmacenDispositivo(nombre = "le-ganas-al-azar"): Almacen {
  const tienda = createStore(nombre, "datos");
  return {
    leerSesion: () => get("sesion", tienda),
    guardarSesion: (sesion) => set("sesion", sesion, tienda),
    borrarSesion: () => del("sesion", tienda),
    leerAntes: (setup) => get(`antes:${setup}`, tienda),
    guardarAntes: (setup, antes) => set(`antes:${setup}`, antes, tienda),
    borrarAntes: (setups) => delMany(setups.map((s) => `antes:${s}`), tienda),
    leerCola: async () => (await get("cola", tienda)) ?? [],
    guardarCola: (cola) => set("cola", cola, tienda),
    leerAparcadas: async () => (await get("aparcadas", tienda)) ?? [],
    guardarAparcadas: (aparcadas) => set("aparcadas", aparcadas, tienda),
  };
}
