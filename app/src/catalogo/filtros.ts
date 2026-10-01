import { type ActivoResumen, type FiltrosSesion, estrategiasPorIndicadores } from "@app/nucleo";
import type { FiltrosElegidos } from "../preferencias";
import { T } from "../textos";

/** Filas del índice que la API mira como mucho por sesión (diseño del hito 2): con muy pocos setups, sale corta. */
export const FILAS_VENTANA = 2000;

export function aFiltrosSesion(f: FiltrosElegidos): FiltrosSesion {
  const r: FiltrosSesion = {};
  if (f.activos.length) r.activos = f.activos;
  if (f.estilos.length) r.estilos = f.estilos;
  if (f.indicadores.length) r.estrategias = estrategiasPorIndicadores(f.indicadores);
  if (f.dificultades.length) r.dificultades = f.dificultades;
  if (f.tendencias.length) r.tendencias = f.tendencias;
  if (f.volatilidades.length) r.volatilidades = f.volatilidades;
  if (f.sesiones.length) r.sesiones = f.sesiones;
  return r;
}

export const sesionPuedeSalirCorta = (n: number, total: number, tamano: number) =>
  n > 0 && total > 0 && (n * FILAS_VENTANA) / total < tamano;

export function resumirValores(valores: string[], etiquetas: Record<string, string>, todos: string): string {
  if (valores.length === 0) return todos;
  const nombres = valores.map((v) => etiquetas[v] ?? v);
  return nombres.length <= 2 ? nombres.join(", ") : `${nombres.slice(0, 2).join(", ")} ${T.filtros.yMas(nombres.length - 2)}`;
}

const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export function buscarActivos(activos: ActivoResumen[], texto: string): ActivoResumen[] {
  const buscado = normalizar(texto);
  if (!buscado) return activos;
  return activos.filter((a) => normalizar(a.nombre).includes(buscado) || a.id.includes(buscado)
    || (a.alias ?? []).some((alias) => normalizar(alias).includes(buscado)));
}
