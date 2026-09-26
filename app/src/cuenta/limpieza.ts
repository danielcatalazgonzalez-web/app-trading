import { clear, createStore } from "idb-keyval";

/**
 * Deja el dispositivo como nuevo al cerrar sesión o borrar la cuenta: sesión, setups descargados, cola, copia del
 * progreso, preferencias y marcas (bienvenida, acceso local). Si algo no se puede borrar, se sigue: nunca bloquea.
 */
export async function limpiarDispositivo(): Promise<void> {
  try {
    localStorage.clear();
  } catch {
    // almacenamiento bloqueado: no hay nada guardado
  }
  await Promise.all(["le-ganas-al-azar", "le-ganas-al-azar-progreso"].map((nombre) => clear(createStore(nombre, "datos")).catch(() => {})));
}
