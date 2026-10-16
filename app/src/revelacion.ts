import { useEffect, useState } from "react";
import type { SenalLatido } from "./componentes/Latido";
import { type VistaResultado, tonoDelResultado } from "./resultado";
import { vibrar } from "./utilidades/movimiento";

/**
 * La revelación del resultado de un setup, igual en el ejercicio y en el reto (petición del autor, 2026-10-16): con
 * animación, la tarjeta y el latido del borde esperan a que el «después» acabe de dibujarse (o a «Saltar animación»),
 * para no chafar el final; sin ella (el móvil pide menos animaciones), llegan con el resultado. Una vez por setup.
 *
 * `clave`: el setup; `vista`: su resultado (null mientras no hay); `animar`: el gráfico lo está animando.
 */
export function useRevelacion(clave: string | null, vista: VistaResultado | null, animar: boolean, reducir: boolean) {
  const [revelados, setRevelados] = useState<ReadonlySet<string>>(new Set());
  const [senal, setSenal] = useState<SenalLatido | null>(null);
  const latir = (v: VistaResultado, c: string) => {
    const tono = tonoDelResultado(v);
    if (!tono) return;
    setSenal({ clave: c, ...tono });
    vibrar(!tono.fuerte ? 10 : tono.bueno ? 20 : [35, 70, 35]);   // dos golpes si es malo y entraste; uno si es bueno; un roce si no
  };
  const llegado = clave && vista ? clave : null;
  useEffect(() => {
    if (reducir && llegado && vista) latir(vista, llegado);
  }, [llegado]);
  const yaRevelado = clave !== null && revelados.has(clave);
  return {
    /** se ve la tarjeta del resultado */
    revelado: !animar || yaRevelado,
    /** la tarjeta entra animada (recién revelada, o sin animación: solo aparece) */
    tarjetaAnimada: yaRevelado || reducir,
    /** para `alTerminarAnimacion` del gráfico: revela y late */
    alTerminar: () => {
      if (!clave || !vista || revelados.has(clave)) return;
      setRevelados((r) => new Set(r).add(clave));
      latir(vista, clave);
    },
    senal,
  };
}
