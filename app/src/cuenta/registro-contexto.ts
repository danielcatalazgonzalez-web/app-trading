import { createContext, useContext } from "react";

/** Abrir el panel de registro desde cualquier sitio (un candado, Perfil, la bienvenida). El proveedor real llega con el panel. */
export interface ValorRegistro {
  /**
   * Con `edad`, el panel empieza con «Tengo 18 años o más» marcada (la bienvenida, si ya la marcaron allí: prueba en el
   * navegador del 2026-12-07, punto 10). También empieza marcada si el invitado ya confirmó la edad.
   */
  abrir(modo: "crear" | "entrar", motivo?: string, opciones?: { edad?: boolean }): void;
}
export const ContextoRegistro = createContext<ValorRegistro>({ abrir: () => {} });
export const useRegistro = (): ValorRegistro => useContext(ContextoRegistro);
