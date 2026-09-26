import { createContext, useContext } from "react";

/** Abrir el panel de registro desde cualquier sitio (un candado, Perfil, la bienvenida). El proveedor real llega con el panel. */
export interface ValorRegistro {
  abrir(modo: "crear" | "entrar", motivo?: string): void;
}
export const ContextoRegistro = createContext<ValorRegistro>({ abrir: () => {} });
export const useRegistro = (): ValorRegistro => useContext(ContextoRegistro);
