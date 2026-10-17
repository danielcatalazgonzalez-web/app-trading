import { ESTRATEGIAS, type IdEstrategia, type IndicadorGrafico, type SetupAntes } from "@app/nucleo";
import { useMemo, useState } from "react";
import { usePreferencias } from "../contexto/Preferencias";
import { claveIndicador, tieneVolumen, tonosIndicadores } from "./datos";

/**
 * Los indicadores de un setup, como en el ejercicio (lo comparten el ejercicio y el reto diario): los de su estrategia
 * van en un chip («EMA 21 · 50 · 200») y se quitan juntos. Con cuenta, además los suyos, que se recuerdan; el invitado
 * ve uno en cada setup, el que eligió para ese o, si no eligió, el de su estrategia. Los colores salen de todos,
 * también de los quitados: quitar uno no cambia el color de los demás.
 */
export function useIndicadoresSetup(antes: SetupAntes | null | undefined, invitado: boolean) {
  const { preferencias, cambiar } = usePreferencias();
  const [quitados, setQuitados] = useState<{ setup: string; claves: string[] }>({ setup: "", claves: [] });
  // el indicador que eligió el invitado, solo para ese setup (no se guarda: el siguiente empieza con el de su estrategia)
  const [elegido, setElegido] = useState<{ setup: string; indicador: IndicadorGrafico } | null>(null);

  const conVolumen = useMemo(() => !!antes && Object.values(antes.velas).some((v) => v && tieneVolumen(v)), [antes]);
  const conjunto = useMemo(() => (antes ? ESTRATEGIAS[antes.estrategia as IdEstrategia]?.grafico ?? [] : []), [antes]);

  const { indicadores, tonos } = useMemo<{ indicadores: IndicadorGrafico[]; tonos: Record<string, number[]> }>(() => {
    if (!antes) return { indicadores: [], tonos: {} };
    const quitadosAqui = quitados.setup === antes.id ? quitados.claves : [];
    const todos: IndicadorGrafico[] = [];
    const vistos = new Set<string>();
    // sin datos de volumen en el activo, el volumen no se dibuja: no cuenta
    const extra = preferencias.indicadoresExtra.filter((i) => conVolumen || i.tipo !== "volumen");
    const suyo = elegido?.setup === antes.id ? elegido.indicador : null;
    const base = invitado ? (suyo ? [suyo] : conjunto) : [...conjunto, ...extra];
    for (const i of base) {
      const clave = claveIndicador(i);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      todos.push(i);
    }
    return { indicadores: todos.filter((i) => !quitadosAqui.includes(claveIndicador(i))), tonos: tonosIndicadores(todos) };
  }, [antes, conjunto, quitados, elegido, preferencias.indicadoresExtra, invitado, conVolumen]);

  function quitar(lista: IndicadorGrafico[]) {
    if (!antes) return;
    const claves = lista.map(claveIndicador);
    const delMenu = (x: IndicadorGrafico) => claves.includes(claveIndicador(x));
    if (invitado && elegido?.setup === antes.id && delMenu(elegido.indicador)) {
      setElegido(null);   // quitar el que eligió devuelve el de la estrategia
    } else if (!invitado && preferencias.indicadoresExtra.some(delMenu)) {
      cambiar({ indicadoresExtra: preferencias.indicadoresExtra.filter((x) => !delMenu(x)) });
    } else {
      setQuitados((q) => ({ setup: antes.id, claves: [...(q.setup === antes.id ? q.claves : []), ...claves] }));
    }
  }

  function anadir(i: IndicadorGrafico) {
    if (!antes) return;
    const clave = claveIndicador(i);
    if (invitado) {
      // uno en el setup: el elegido sustituye a lo que hubiera; elegir uno de la estrategia es volver a los de la
      // estrategia, enteros
      const deLaEstrategia = conjunto.some((x) => claveIndicador(x) === clave);
      const delConjunto = new Set(conjunto.map(claveIndicador));
      setQuitados((q) => ({ ...q, claves: q.claves.filter((c) => c !== clave && !(deLaEstrategia && delConjunto.has(c))) }));
      setElegido(deLaEstrategia ? null : { setup: antes.id, indicador: i });
      return;
    }
    setQuitados((q) => ({ ...q, claves: q.claves.filter((c) => c !== clave) }));
    if (!preferencias.indicadoresExtra.some((x) => claveIndicador(x) === clave)) cambiar({ indicadoresExtra: [...preferencias.indicadoresExtra, i] });
  }

  return { indicadores, conjunto, tonos, quitar, anadir, conVolumen };
}
