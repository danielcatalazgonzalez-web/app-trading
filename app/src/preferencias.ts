import {
  DIFICULTADES, ESTILOS, type IndicadorGrafico, type OpcionIndicador, SESIONES, TENDENCIAS, type Temporalidad, VOLATILIDADES, riesgoValido,
} from "@app/nucleo";

export type ModoTema = "claro" | "oscuro" | "sistema";
export type ModoAnimacion = "sistema" | "siempre";
export type ModoSesion = "entrenamiento" | "examen";
export type TamanoExamen = 30 | 60 | 100;   // «sistema»: sin animar si el móvil pide menos animaciones
export interface ColoresAMano { sube?: string; baja?: string; fondo?: string; cuadricula?: string }
export type TresGraficos = [Temporalidad, Temporalidad, Temporalidad];

export interface FiltrosElegidos {
  activos: string[];
  estilos: string[];
  indicadores: OpcionIndicador[];
  dificultades: string[];
  tendencias: string[];
  volatilidades: string[];
  sesiones: string[];
}

export const TAMANOS_SESION = [10, 15, 20, 30, 50] as const;
export type TamanoSesion = (typeof TAMANOS_SESION)[number];

export interface Preferencias {
  v: 1;
  modo: ModoTema;
  aMano: ColoresAMano;
  cuadricula: boolean;
  animacion: ModoAnimacion;
  graficos: { intradia: TresGraficos; swing: TresGraficos };
  zonaHoraria: string;          // "dispositivo" o una zona IANA
  nivel: 1 | 2;
  tamano: TamanoSesion;
  modoSesion: ModoSesion;
  tamanoExamen: TamanoExamen;
  filtros: FiltrosElegidos;
  indicadoresExtra: IndicadorGrafico[];   // añadidos con «+ Indicador»; se recuerdan entre setups
  riesgoReto: number;                     // el último riesgo del reto de fondeo, en % del saldo
}

export const OPCIONES_INDICADOR: readonly OpcionIndicador[] = ["EMA", "RSI", "MACD", "Bollinger", "solo_precio"];
const MODOS: readonly ModoTema[] = ["claro", "oscuro", "sistema"];
const ANIMACIONES: readonly ModoAnimacion[] = ["sistema", "siempre"];
const TEMPORALIDADES: readonly Temporalidad[] = ["M1", "M5", "M15", "M30", "H1", "H4", "D1"];
const CLAVE = "preferencias";
const HEX = /^#[0-9a-f]{6}$/i;

export const PREFERENCIAS_INICIALES: Preferencias = {
  v: 1,
  modo: "oscuro",               // petición del autor (26-09-2026): la app, en negro por defecto
  aMano: {},
  cuadricula: false,
  animacion: "sistema",
  graficos: { intradia: ["M1", "M15", "H1"], swing: ["H1", "H4", "D1"] },
  zonaHoraria: "dispositivo",
  nivel: 1,
  tamano: 20,
  modoSesion: "entrenamiento",
  tamanoExamen: 30,
  filtros: { activos: [], estilos: [], indicadores: [], dificultades: [], tendencias: [], volatilidades: [], sesiones: [] },
  indicadoresExtra: [],
  riesgoReto: 1,
};

const uno = <V extends string>(valor: unknown, validos: readonly V[], porDefecto: V): V =>
  (validos as readonly unknown[]).includes(valor) ? (valor as V) : porDefecto;

function lista<V extends string>(valor: unknown, esValido: (x: string) => boolean): V[] {
  return Array.isArray(valor) ? (valor.filter((x) => typeof x === "string" && esValido(x)) as V[]) : [];
}

const tres = (valor: unknown, porDefecto: TresGraficos): TresGraficos =>
  Array.isArray(valor) && valor.length === 3 && valor.every((t) => TEMPORALIDADES.includes(t)) ? (valor as TresGraficos) : porDefecto;

function zonaValida(zona: unknown): zona is string {
  if (zona === "dispositivo") return true;
  if (typeof zona !== "string") return false;
  try {
    new Intl.DateTimeFormat("es", { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

export function esIndicadorGrafico(v: unknown): v is IndicadorGrafico {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  const entero = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 500;
  switch (o.tipo) {
    case "ema": case "sma": case "rsi": case "atr": return entero(o.periodo);
    case "bollinger": return entero(o.periodo) && typeof o.desviaciones === "number" && o.desviaciones > 0 && o.desviaciones <= 5;
    case "macd": return entero(o.rapida) && entero(o.lenta) && entero(o.senal);
    case "volumen": return true;
    default: return false;
  }
}

/** Lee las preferencias; cualquier valor roto o desconocido vuelve a su valor inicial (nunca rompe la app). */
export function leerPreferencias(almacen?: Pick<Storage, "getItem">): Preferencias {
  let g: Record<string, unknown> = {};
  try {
    // Dentro del try también el acceso a localStorage: con los datos del sitio bloqueados, leerlo ya lanza un error.
    const texto = (almacen ?? localStorage).getItem(CLAVE);
    const valor: unknown = texto ? JSON.parse(texto) : {};
    if (valor && typeof valor === "object" && !Array.isArray(valor)) g = valor as Record<string, unknown>;
  } catch {
    // JSON roto o almacenamiento bloqueado: valores iniciales
  }
  const i = PREFERENCIAS_INICIALES;
  const aMano = g.aMano && typeof g.aMano === "object"
    ? Object.fromEntries(Object.entries(g.aMano).filter(([k, v]) => ["sube", "baja", "fondo", "cuadricula"].includes(k) && typeof v === "string" && HEX.test(v)))
    : {};
  const graficos = (g.graficos ?? {}) as Record<string, unknown>;
  const f = (g.filtros ?? {}) as Record<string, unknown>;
  const en = (validos: readonly string[]) => (x: string) => validos.includes(x);
  return {
    v: 1,
    modo: uno(g.modo, MODOS, i.modo),
    aMano,
    cuadricula: g.cuadricula === true,
    animacion: uno(g.animacion, ANIMACIONES, i.animacion),
    graficos: { intradia: tres(graficos.intradia, i.graficos.intradia), swing: tres(graficos.swing, i.graficos.swing) },
    zonaHoraria: zonaValida(g.zonaHoraria) ? g.zonaHoraria : "dispositivo",
    nivel: g.nivel === 2 ? 2 : 1,
    tamano: (TAMANOS_SESION as readonly unknown[]).includes(g.tamano) ? g.tamano as TamanoSesion : 20,
    modoSesion: g.modoSesion === "examen" ? "examen" : "entrenamiento",
    tamanoExamen: g.tamanoExamen === 60 || g.tamanoExamen === 100 ? g.tamanoExamen : 30,
    filtros: {
      activos: lista(f.activos, (x) => /^[a-z0-9]{3,12}$/.test(x)),
      estilos: lista(f.estilos, en(ESTILOS)),
      indicadores: lista(f.indicadores, en(OPCIONES_INDICADOR)),
      dificultades: lista(f.dificultades, en(DIFICULTADES)),
      tendencias: lista(f.tendencias, en(TENDENCIAS)),
      volatilidades: lista(f.volatilidades, en(VOLATILIDADES)),
      sesiones: lista(f.sesiones, en(SESIONES)),
    },
    indicadoresExtra: Array.isArray(g.indicadoresExtra) ? g.indicadoresExtra.filter(esIndicadorGrafico) : [],
    riesgoReto: typeof g.riesgoReto === "number" && riesgoValido(g.riesgoReto) ? g.riesgoReto : i.riesgoReto,
  };
}

export function guardarPreferencias(p: Preferencias, almacen?: Pick<Storage, "setItem">): void {
  try {
    (almacen ?? localStorage).setItem(CLAVE, JSON.stringify(p));
  } catch {
    // almacenamiento lleno o bloqueado: la preferencia vale para esta visita
  }
}
