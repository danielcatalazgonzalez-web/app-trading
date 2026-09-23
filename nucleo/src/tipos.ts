/** Formato de los ficheros que genera la fábrica (versión 1). */

export type Temporalidad = "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1";

/** [segundos respecto al momento del setup, open, high, low, close, volumen]; precios como distancia a la entrada. */
export type Vela = [number, number, number, number, number, number];

export interface Etiquetas {
  tendencia: "alcista" | "bajista" | "rango";
  volatilidad: "baja" | "normal" | "alta";
  sesion: "asia" | "londres" | "nueva_york" | "cierre";
  dificultad: "facil" | "media" | "dificil";
  puntos_dificultad: number;
  indicadores: string[];
}

export interface SetupAntes {
  v: 1;
  id: string;
  activo: string;
  nombre: string;
  familia: string;
  estilo: "intradia" | "swing";
  estrategia: string;
  direccion?: "compra" | "venta";   // la API la quita en el nivel 2
  unidad: string;
  decimales: number;
  stop: number;
  objetivo: number;
  ratio: number;
  dia_semana: number;
  hora_utc: string;
  etiquetas: Etiquetas;
  velas: Partial<Record<Temporalidad, Vela[]>>;
}

export interface ResultadoLado {
  r: number;
  toca: "objetivo" | "stop" | "tiempo";
  minutos: number;
}

export interface SetupDespues {
  v: 1;
  id: string;
  velas: Partial<Record<Temporalidad, Vela[]>>;
  compra: ResultadoLado;
  venta: ResultadoLado;
}

export interface EntradaCatalogo {
  id: string;
  estrategia: string;
  direccion: "compra" | "venta";
  etiquetas: Etiquetas;
}
