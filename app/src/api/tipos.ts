import type { FiltrosSesion, SetupDespues } from "@app/nucleo";

export type Nivel = 1 | 2;
export type DecisionNivel1 = "entraria" | "no_entraria" | "dudo";
export type DecisionNivel2 = "compra" | "venta" | "no_operar";
export type Decision = DecisionNivel1 | DecisionNivel2;
export type Direccion = "compra" | "venta";

/** Lo que devuelve la API al responder: el «después» más la dirección de la estrategia. */
export type ResultadoSetup = SetupDespues & { direccion: Direccion };

export interface PeticionSesion {
  tipo: "entrenamiento";
  nivel: Nivel;
  tamano: number;
  filtros: FiltrosSesion;
}

export interface SesionCreada {
  id: string;
  setups: string[];
}
