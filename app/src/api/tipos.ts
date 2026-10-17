import type {
  Casilla, DecisionRevelada, Estado, FiltrosSesion, MotivoFinal, ResultadoLado, RevisionExamen, RevisionFondeo, SetupDespues,
} from "@app/nucleo";

export type { Casilla, MotivoFinal, RevisionFondeo };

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

/** Reto de fondeo (spec del hito 7, §7). Importes en céntimos; nunca llega una fecha mientras está abierto. */
export interface EstadoReto {
  id: string; capital: number; estilo: "intradia" | "swing"; activos: string[]; saldo: number; saldoInicioDia: number;
  dia: number; dias: number; hoy: number; hoyTotal: number; respondidos: number; total: number; setupActual: string | null;
}

/** El «después» del reto: recortado y solo con el lado de la estrategia. */
export interface ResultadoReto { v: 1; id: string; velas: SetupDespues["velas"]; direccion: Direccion; resultado: ResultadoLado }

export interface FinalCorto { motivo: MotivoFinal; pct: number }

/** `riesgo`: el guardado (nulo = «No entraría»); en un 409 «respondido» manda sobre el botón que se pulsó. */
export interface RespuestaReto { despues: ResultadoReto; r: number; cambio: number; reto: EstadoReto; final?: FinalCorto; riesgo: number | null }

export interface FinalReto {
  id: string; capital: number; estilo: "intradia" | "swing"; activos: string[]; desde: string; hasta: string;
  motivo: MotivoFinal; pct: number; saldo: number; curva: number[]; revision: RevisionFondeo;
}

export interface FilaHistorialReto {
  id: string; creada: string; capital: number; estilo: "intradia" | "swing"; activos: string[];
  estado: "en_curso" | "terminada"; motivo: MotivoFinal | null; pct: number | null;
}

/** El reto diario de una fecha y cómo lo lleva el usuario (spec del hito 6, §7); nunca trae fechas reales ni resultados. */
export interface EstadoDiario { fecha: string; numero: number; setups: string[]; sesion: string | null; respondidos: number;
  completado: boolean; racha: number; rachaMaxima: number }
export interface FilaResultadoDiario { setup: string; decision: string; casilla: Casilla; r: number; entraron: number; jugadores: number }
export interface ResultadoDiario { fecha: string; numero: number; sesion: string; setups: FilaResultadoDiario[]; casillas: Casilla[];
  rTotal: number; racha: number; rachaMaxima: number; texto: string }
export interface FilaHistorialDiario { fecha: string; numero: number; casillas: Casilla[]; rTotal: number }
export interface Suscripcion { endpoint: string; keys: { p256dh: string; auth: string }; zona: string; horaAviso: string; recordatorio: boolean }
