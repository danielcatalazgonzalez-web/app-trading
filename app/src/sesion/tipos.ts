import type { FiltrosSesion, SetupAntes } from "@app/nucleo";
import type { Decision, Nivel, ResultadoSetup } from "../api/tipos";

export interface RespuestaGuardada {
  decision: Decision;
  estado: "pendiente" | "enviada" | "fallida";   // fallida: el servidor no pudo resolver ese setup (400/404)
  resultado?: ResultadoSetup;
  eurosPorR?: number | null;   // euros de 1 R con 1 lote (lotes.ts), guardados al responder: el «antes» se borra al pasar
}

export interface SesionGuardada {
  id: string;
  tipo: "entrenamiento" | "examen";               // las guardadas antes del hito 5 no lo traen: entrenamiento
  nivel: Nivel;
  tamano: number;
  filtros: FiltrosSesion;
  ids: string[];
  indice: number;                                 // setup que se está viendo
  respuestas: Record<string, RespuestaGuardada>;
  respondidasPrevias?: number;                    // examen seguido desde el servidor: respuestas dadas antes en otro sitio
  saltados: string[];                             // setups que no se pudieron cargar
  creada: string;
  numero?: number;                                // «Sesión 2»: el más bajo libre entre las de entrenamiento a medias
}

export interface EnvioPendiente {
  sesion: string;
  setup: string;
  decision: Decision;
}

export interface Almacen {
  leerSesion(): Promise<SesionGuardada | undefined>;
  guardarSesion(sesion: SesionGuardada): Promise<void>;
  borrarSesion(): Promise<void>;
  leerAntes(setup: string): Promise<SetupAntes | undefined>;
  guardarAntes(setup: string, antes: SetupAntes): Promise<void>;
  borrarAntes(setups: string[]): Promise<void>;
  leerCola(): Promise<EnvioPendiente[]>;
  guardarCola(cola: EnvioPendiente[]): Promise<void>;
  leerAparcadas(): Promise<SesionGuardada[]>;      // las otras sesiones de entrenamiento a medias
  guardarAparcadas(aparcadas: SesionGuardada[]): Promise<void>;
}
