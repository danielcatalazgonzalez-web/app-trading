import { DIAS_MINIMOS_TORNEO, type ModoReto, type MotivoFinal, SETUPS_MINIMOS_TORNEO } from "@app/nucleo";
import { UNIDAD, formatearNumero } from "../graficos/formato";
import { T } from "../textos";

/** Los puntos del competitivo (rentabilidad − ½ peor caída, spec del hito 8, §17), con signo: «+3,40». */
export const formatearPuntosCompetitivo = (puntos: number) => formatearNumero(puntos, 2);

/** La peor caída, sin signo: «1,60 %». */
export const formatearCaida = (caida: number) => `${formatearNumero(caida, 2, false)}${UNIDAD}%`;

/** Si llega a los mínimos para clasificar al cerrar la temporada. */
export const clasifica = (dias: number, setups: number) => dias >= DIAS_MINIMOS_TORNEO && setups >= SETUPS_MINIMOS_TORNEO;

/** Lo que lleva para clasificar: «4/10 días · 12/50 setups» (pasado un mínimo, solo la cuenta). */
export const progresoCompetitivo = (dias: number, setups: number) =>
  `${T.torneo.dias(dias, DIAS_MINIMOS_TORNEO)} · ${T.torneo.setups(setups, SETUPS_MINIMOS_TORNEO)}`;

/** «No clasificado: llevabas 34 setups en 7 días (hacían falta 50 en 10)». */
export const textoNoClasificado = (dias: number, setups: number) =>
  T.torneo.noClasificado(dias, DIAS_MINIMOS_TORNEO, setups, SETUPS_MINIMOS_TORNEO);

/** Por qué terminó un reto. En el competitivo, quedarse sin setups no es «acabar el mes sin llegar al objetivo». */
export const textoMotivo = (modo: ModoReto | undefined, motivo: MotivoFinal) =>
  modo === "torneo" && motivo === "fin_mes" ? T.torneo.finSetups : T.fondeo.motivos[motivo];
