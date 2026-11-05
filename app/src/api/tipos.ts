import type {
  Casilla, DecisionRevelada, Division, Estado, FiltrosSesion, ModoReto, MotivoFinal, Rango, ResultadoLado, RevisionExamen, RevisionFondeo,
  SetupDespues,
} from "@app/nucleo";

export type { Casilla, Division, ModoReto, MotivoFinal, Rango, RevisionFondeo };

/** La puntuación tipo ajedrez (spec del hito 8, §4): `calibrando` = partidas mientras son menos de 20. */
export interface VistaRango { puntuacion: number; rango: Rango; division: Division; calibrando: number | null; leyenda: boolean }
export interface CambioPuntuacion { cambio: number; antes: VistaRango; despues: VistaRango }
/** Una medalla (spec del hito 9, §10): del torneo semanal (periodo = la semana) o del Competitivo (la temporada). */
export interface MedallaVista { tipo: "semanal" | "competitivo"; periodo: string; puesto: 1 | 2 | 3; cifra: number; participantes: number }
/** El rango más alto de una temporada pasada, o Leyenda (spec del hito 9, §5.3). */
export interface Insignia { temporada: string; rango: Rango; division: Division; leyenda: boolean }
export type RangoYo = VistaRango & {
  siguiente: number | null; grafica: { fecha: string; puntuacion: number }[];
  temporada: { clave: string; cierra: string }; mejor: { rango: Rango; division: Division } | null; insignias: Insignia[];
  medallas: MedallaVista[];
};
export type TipoRanking = "puntuacion" | "torneo" | "aciertos";
export type PuestoMedalla = 1 | 2 | 3;
/** El torneo semanal de esta semana (spec del hito 9, §7): cuánta gente juega y lo tuyo; nada de resultados hasta el cierre. */
export interface EstadoSemanal {
  semana: string; cierra: string; participantes: number; terminados: number;
  tuyo: { sesion: string; contestados: number } | null;
  anterior: { semana: string; puesto: number | null; total: number } | null;
  bloqueo: null | "sin_apodo" | "oculto";
}
export interface SesionSemanal { sesion: string; setups: string[]; respondidos: string[] }
/** Los duelos (spec del hito 9, §8). Un jugador null: nadie aún, o una cuenta borrada. */
export type EstadoDuelo = "abierto" | "cerrado" | "sin_rival" | "vacio";
export type GanadorDuelo = "tu" | "otro" | "empate" | null;
export interface JugadorDuelo { apodo: string | null; invitado: boolean }
export interface VistaDuelo {
  codigo: string; retador: JugadorDuelo | null; rival: JugadorDuelo | null; caduca: string; estado: EstadoDuelo;
  rol: "retador" | "rival" | null; puedesAceptar: boolean;
  tuSesion: { sesion: string; setups: string[]; respondidos: string[] } | null;
  otroTerminado: boolean;
  resultado: null | {
    tu: number; otro: number | null; azar: number; ganador: GanadorDuelo; anulados: string[];
    /** R null: lo tienes aún por jugar en un examen, un reto u otro duelo; la API no la enseña hasta que lo cierres. */
    setups: { setup: string; tu: string | null; otro: string | null; rCompra: number | null; rVenta: number | null }[];
  };
}
export interface FilaDuelo {
  codigo: string; otro: JugadorDuelo | null; rol: "retador" | "rival"; estado: EstadoDuelo; caduca: string;
  tuTerminado: boolean; otroTerminado: boolean; ganador: GanadorDuelo;
}
/** Tu revisión del torneo, setup a setup: lo no contestado va sin decisión, con 0 R y fallado. */
export interface DecisionSemanal { setup: string; decision: string | null; r: number; acierto: boolean | null }
export interface ClasificacionSemanal {
  semana: string; azar: number; total: number;
  filas: { puesto: number; apodo: string | null; cifra: number; medalla: PuestoMedalla | null }[];
  tu: { sesion: string; puesto: number | null; cifra: number; contestados: number; buenas: number; puntos: number | null;
        medalla: PuestoMedalla | null; decisiones: DecisionSemanal[] } | null;
  setups: { setup: string; orden: number; compras: number; ventas: number; noOperar: number }[];
  anterior: string | null;   // la semana anterior que tuvo torneo cerrado
}
/** Lo propio de una fila del competitivo: la cifra son los puntos, y aquí va de dónde salen (spec del hito 8, §17). */
export interface DetalleTorneo { pct: number; caida: number; dias: number; setups: number }
export interface FilaRanking extends Partial<DetalleTorneo> { puesto: number; apodo: string | null; cifra: number; leyenda?: boolean; estado?: EstadoTorneo }
export interface TuFila extends Partial<DetalleTorneo> {
  puesto: number | null; total: number; cifra: number | null;
  motivo: null | "sin_apodo" | "oculto" | "calibrando" | "inactivo" | "no_clasificado" | "faltan_decisiones" | "sin_participar" | "perdida";
  falta?: number;
}
export interface Ranking { tipo: TipoRanking; periodo: string | null; cierra: string | null; filas: FilaRanking[]; tu: TuFila }
export type MiFila = Omit<Ranking, "filas">;
export type EstadoTorneo = "en_curso" | "terminada" | "perdida";
/** La cuenta del competitivo: `pct`, `caida` y `puntos` en %; `puesto`, `total` y `motivo`, de su fila en el ranking. */
export interface InfoTorneo {
  temporada: string; cierra: string; dias: number; diasMinimos: number; setups: number; setupsMinimos: number; pct: number; caida: number;
  puntos: number; puesto: number | null; total: number; motivo: TuFila["motivo"];
}

export type Nivel = 1 | 2;
export type DecisionNivel1 = "entraria" | "no_entraria" | "dudo";
export type DecisionNivel2 = "compra" | "venta" | "no_operar";
export type Decision = DecisionNivel1 | DecisionNivel2;
export type Direccion = "compra" | "venta";

/**
 * Lo que devuelve la API al responder: el «después» más la dirección de la estrategia. `puntos`, los de un setup de
 * examen en su repaso; Entrenar no puntúa (spec del 2026-10-29, §4.6).
 */
export type ResultadoSetup = SetupDespues & { direccion: Direccion; puntos?: number | null };

/** Entrenar elige nivel, tamaño y filtros; el examen no elige nada: es igual para todos (spec del 2026-10-29, §4.3). */
export type PeticionSesion =
  | { tipo: "entrenamiento"; nivel: Nivel; tamano: number; filtros: FiltrosSesion }
  | { tipo: "examen" };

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
export type RevisionConPosicion = RevisionExamen & { id: string; posicion: Posicion; puntos?: Record<string, number>;
  /** Lo que restaron los que faltaban al cerrar un examen incompleto (auditoría del 2026-11-04, §6.3); null sin ninguno. */
  puntosSinRespuesta?: { setups: number; puntos: number } | null;
  puntuacion?: CambioPuntuacion | null };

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

/** El estilo del reto; el competitivo mezcla los dos. */
export type EstiloReto = "intradia" | "swing" | "mixto";

/** Reto de fondeo (spec del hito 7, §7). Importes en céntimos; nunca llega una fecha mientras está abierto. */
export interface EstadoReto {
  id: string; capital: number; estilo: EstiloReto; activos: string[]; saldo: number; saldoInicioDia: number;
  dia: number; dias: number; hoy: number; hoyTotal: number; respondidos: number; total: number; setupActual: string | null;
  modo?: ModoReto; torneo?: InfoTorneo;
}

/** El «después» del reto: recortado y solo con el lado de la estrategia. */
export interface ResultadoReto { v: 1; id: string; velas: SetupDespues["velas"]; direccion: Direccion; resultado: ResultadoLado;
  puntos?: number | null }

export interface FinalCorto { motivo: MotivoFinal; pct: number }

/** `riesgo`: el guardado (nulo = «No entraría»); en un 409 «respondido» manda sobre el botón que se pulsó. */
export interface RespuestaReto { despues: ResultadoReto; r: number; cambio: number; reto: EstadoReto; final?: FinalCorto; riesgo: number | null;
  puntos?: number | null }

export interface FinalReto {
  id: string; capital: number; estilo: EstiloReto; activos: string[]; desde: string; hasta: string;
  motivo: MotivoFinal; pct: number; saldo: number; curva: number[]; revision: RevisionFondeo;
  modo?: ModoReto; temporada?: string; estadoTorneo?: EstadoTorneo; torneo?: InfoTorneo;
}

export interface FilaHistorialReto {
  id: string; creada: string; capital: number; estilo: EstiloReto; activos: string[];
  estado: "en_curso" | "terminada"; motivo: MotivoFinal | null; pct: number | null;
  modo?: ModoReto; temporada?: string; estadoTorneo?: EstadoTorneo;
}

/** El reto diario de una fecha y cómo lo lleva el usuario (spec del hito 6, §7); nunca trae fechas reales ni resultados. */
export interface EstadoDiario { fecha: string; numero: number; setups: string[]; sesion: string | null; respondidos: number;
  completado: boolean; racha: number; rachaMaxima: number }
export interface FilaResultadoDiario { setup: string; decision: string; casilla: Casilla; r: number; entraron: number; jugadores: number }
export interface ResultadoDiario { fecha: string; numero: number; sesion: string; setups: FilaResultadoDiario[]; casillas: Casilla[];
  rTotal: number; racha: number; rachaMaxima: number; texto: string }
export interface FilaHistorialDiario { fecha: string; numero: number; casillas: Casilla[]; rTotal: number }
export interface Privacidad { apodo: string | null; proximoCambio: string | null; oculto: boolean; publica: boolean }
export interface PerfilPublico {
  apodo: string; rango: VistaRango;
  rankings: { tipo: TipoRanking; puesto: number; total: number; cifra: number }[];
  medallas: MedallaVista[]; insignias: Insignia[];
  publico?: {
    grafica: { fecha: string; puntuacion: number }[];
    aciertosMes: { pct: number | null; decisiones: number };   // el %, solo con las 90 decisiones del ranking
    fondeos: { modo: ModoReto; capital: number; saldo: number; pct: number | null; motivo: MotivoFinal | null; terminada: string | null }[];
    racha: { actual: number; maxima: number };
    diarios: { fecha: string; numero: number; rTotal: number }[];
  };
}
export interface Suscripcion { endpoint: string; keys: { p256dh: string; auth: string }; zona: string; horaAviso: string; recordatorio: boolean }
