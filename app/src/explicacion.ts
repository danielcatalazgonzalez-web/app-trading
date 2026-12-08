import { ESTRATEGIAS, type IdEstrategia, type SetupAntes, TF_CONTEXTO, TF_ENTRADA, type Temporalidad, macd, rsi } from "@app/nucleo";
import type { Direccion } from "./api/tipos";
import { T } from "./textos";

/** `tfSenal` y `tfContexto`: el gráfico donde se ve cada cosa (prueba en el navegador del 2026-12-07, punto 14). */
export interface Explicacion { porQue: string; contexto: string; indicadores: string; dificultad: string; tfSenal: Temporalidad; tfContexto: Temporalidad }

const unir = (partes: string[]) => (partes.length <= 1 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`);

/**
 * «Por qué salió», el contexto (etiquetas de la fábrica), los indicadores en la vela de entrada (calculados aquí) y los
 * motivos de la dificultad, deducidos con las reglas de fabrica/src/fabrica/contexto.py. Si no cuadran, solo el nivel.
 */
export function explicar(antes: SetupAntes, direccion: Direccion): Explicacion {
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia];
  const e = antes.etiquetas;
  const cierres = (antes.velas[TF_ENTRADA[antes.estilo]] ?? []).map((v) => v[4]);
  const valorRsi = rsi(cierres, 14).at(-1) ?? null;
  const hist = macd(cierres).hist.at(-1) ?? null;
  const indicadores = valorRsi === null || hist === null
    ? T.explicacion.sinDatos
    : T.explicacion.indicadores(Math.round(valorRsi), (hist > 0) === (direccion === "compra"));

  const contra = e.tendencia === "rango" || (e.tendencia === "alcista" && direccion === "venta") || (e.tendencia === "bajista" && direccion === "compra") ? 1 : 0;
  const indicadoresContra = valorRsi !== null && hist !== null && !estrategia?.rebote
    && (direccion === "compra" ? valorRsi > 70 || hist < 0 : valorRsi < 30 || hist > 0) ? 1 : 0;
  const volatilidad = e.puntos_dificultad - contra - indicadoresContra;
  const nivel = T.explicacion.niveles[e.dificultad] ?? e.dificultad;
  let dificultad = `${nivel}.`;
  if (volatilidad === 0 || volatilidad === 1) {
    // la volatilidad extrema son las dos colas (por debajo del percentil 10 o por encima del 90, fabrica/contexto.py):
    // se dice cuál, o «volatilidad baja» y «era extrema» parecían contradecirse (auditoría del 2026-11-04, §6.4.1)
    const motivos = [
      contra ? T.explicacion.motivoContexto : "",
      indicadoresContra ? T.explicacion.motivoIndicadores : "",
      volatilidad ? T.explicacion.motivoVolatilidad(e.volatilidad) : "",
    ].filter(Boolean);
    dificultad = `${nivel}: ${motivos.length ? unir(motivos) : T.explicacion.todoAcompana}.`;
  }

  return {
    porQue: estrategia ? estrategia.porQue[direccion] : "",
    contexto: T.explicacion.contexto(T.explicacion.tendencias[e.tendencia] ?? e.tendencia, T.explicacion.volatilidades[e.volatilidad] ?? e.volatilidad, T.explicacion.sesiones[e.sesion] ?? e.sesion),
    indicadores,
    dificultad,
    tfSenal: TF_ENTRADA[antes.estilo],
    tfContexto: TF_CONTEXTO[antes.estilo],
  };
}
