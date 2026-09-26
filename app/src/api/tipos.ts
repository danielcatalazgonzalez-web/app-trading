import type { DecisionRevelada, Estado, FiltrosSesion, RevisionExamen, SetupDespues } from "@app/nucleo";

export type Nivel = 1 | 2;
export type DecisionNivel1 = "entraria" | "no_entraria" | "dudo";
export type DecisionNivel2 = "compra" | "venta" | "no_operar";
export type Decision = DecisionNivel1 | DecisionNivel2;
export type Direccion = "compra" | "venta";

/** Lo que devuelve la API al responder: el «después» más la dirección de la estrategia. */
export type ResultadoSetup = SetupDespues & { direccion: Direccion };

export interface PeticionSesion {
  tipo: "entrenamiento" | "examen";
  nivel: Nivel;
  tamano: number;
  filtros: FiltrosSesion;
}

export interface SesionCreada {
  id: string;
  setups: string[];
}

/** Quién eres para la API: tipo de acceso, respuestas dadas (el contador del invitado) y edad confirmada. */
export interface Yo {
  id: string;
  anonimo: boolean;
  respondidos: number;
  mayorEdad: boolean;
}

/** En Entrenamiento, el resultado; en un examen, solo la confirmación. */
export type RespuestaApi = ResultadoSetup | { ok: true };

export interface Posicion {
  percentil: number | null;
  comparables: number;
}
export type RevisionConPosicion = RevisionExamen & { id: string; posicion: Posicion };

export interface ExamenActual {
  id: string;
  nivel: Nivel;
  tamano: number;
  filtros: FiltrosSesion;
  setups: string[];
  respondidos: string[];
}

export interface FilaExamen {
  id: string;
  creada: string;
  nivel: Nivel;
  tamano: number;
  estado: "en_curso" | "terminada";
  completa: boolean;
  respondidas: number;
  veredicto: { estado: Estado; ventaja: number | null; p: number | null } | null;
}

export interface PaginaDecisiones {
  decisiones: DecisionRevelada[];
  siguiente: number | null;
  version: number;
}
