import type { SetupAntes } from "@app/nucleo";
import { CalendarX, WifiOff, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { Decision, DecisionNivel1 } from "../api/tipos";
import { BarraDecision } from "../componentes/BarraDecision";
import { Boton } from "../componentes/Boton";
import { DatosSetup } from "../componentes/DatosSetup";
import { Cargando, Vacio } from "../componentes/Estados";
import { usePreferencias, useSinAnimarResultado } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { MenuIndicadores } from "../graficos/MenuIndicadores";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { useIndicadoresSetup } from "../graficos/useIndicadoresSetup";
import { T } from "../textos";
import { useEnLinea } from "../utilidades/enLinea";
import { entrarEscalonado } from "../utilidades/movimiento";
import { hoyLocal } from "./fecha";

type Pantalla = "cargando" | "lista" | "error" | "fecha_pasada" | "sin_reto";

/**
 * Jugar el reto diario (spec del hito 6, §9): como el ejercicio del examen, con «Reto #6 · Setup 2 de 5», la barra de
 * progreso y la ✕ para salir en una fila (lo respondido se queda y se sigue luego); debajo, la tarjeta del setup, los
 * indicadores y el gráfico. Cada respuesta solo se confirma: nada del resultado hasta acabar los 5, y entonces, a los
 * resultados. Se juega contra el servidor: sin conexión, la barra se desactiva. Los invitados también juegan.
 */
export function JugarDiario() {
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const { preferencias } = usePreferencias();
  const reducir = useSinAnimarResultado();
  const enLinea = useEnLinea();
  const navegar = useNavigate();
  const [fecha] = useState(hoyLocal);
  const [pantalla, setPantalla] = useState<Pantalla>("cargando");
  const [reto, setReto] = useState<{ numero: number; sesion: string; setups: string[] } | null>(null);
  const [indice, setIndice] = useState(0);
  const [antes, setAntes] = useState<SetupAntes | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fallida, setFallida] = useState<{ decision: Decision; mensaje: string } | null>(null);
  const [intento, setIntento] = useState(0);
  const seccion = useRef<HTMLElement>(null);
  const { indicadores, conjunto, tonos, quitar, anadir, conVolumen } = useIndicadoresSetup(antes, cuenta.anonimo);

  useEffect(() => {
    let vivo = true;
    setPantalla("cargando");
    (async () => {
      const estado = await cliente.diario(fecha);
      if (!vivo) return;
      if (estado.completado) return navegar(`/diario/${fecha}`, { replace: true });
      const { sesion, setups } = await cliente.empezarDiario(fecha);
      const i = Math.min(estado.respondidos, setups.length - 1);   // sigue por el primero sin responder
      const a = await cliente.antes(sesion, setups[i]);
      if (!vivo) return;
      setReto({ numero: estado.numero, sesion, setups });
      setIndice(i);
      setAntes(a);
      setPantalla("lista");
    })().catch((e) => {
      if (!vivo) return;
      setPantalla(e instanceof ErrorApi && e.codigo === "fecha_pasada" ? "fecha_pasada" : e instanceof ErrorApi && e.codigo === "sin_reto" ? "sin_reto" : "error");
    });
    return () => {
      vivo = false;
    };
  }, [cliente, fecha, intento]);

  // Cada setup nuevo empieza arriba y entra en orden de lectura, como en el ejercicio (la barra entra por su cuenta).
  useEffect(() => {
    if (!antes) return;
    window.scrollTo({ top: 0 });
    if (seccion.current) entrarEscalonado([...seccion.current.children].filter((e) => !e.hasAttribute("data-barra-abajo")), { reducir });
  }, [antes?.id]);

  const decidir = useCallback(async (decision: Decision) => {
    if (!reto || enviando) return;
    setEnviando(true);
    setFallida(null);
    try {
      const { completado, puntuacion } = await cliente.responderDiario(reto.sesion, reto.setups[indice], decision as DecisionNivel1);
      if (completado || indice + 1 >= reto.setups.length) {
        navegar(`/diario/${fecha}`, { replace: true, state: { puntuacion } });
        return;
      }
      // si esto falla, la decisión ya está guardada: reintentar la vuelve a mandar (un 409 «respondido» vale) y sigue
      const a = await cliente.antes(reto.sesion, reto.setups[indice + 1]);
      setIndice(indice + 1);
      setAntes(a);
    } catch (e) {
      setFallida({ decision, mensaje: e instanceof ErrorApi && e.codigo === "fecha_fuera" ? T.diario.fechaFuera
        : e instanceof ErrorApi && e.estado === 429 ? e.message
        : e instanceof ErrorApi && e.estado !== 0 ? T.fondeo.falloServidor : T.fondeo.falloRed });
    } finally {
      setEnviando(false);
    }
  }, [cliente, reto, indice, enviando, fecha, navegar]);

  if (pantalla === "fecha_pasada") return <Vacio icono={CalendarX} titulo={T.diario.titulo} texto={T.diario.fechaPasada} />;
  if (pantalla === "sin_reto") return <Vacio icono={CalendarX} titulo={T.diario.titulo} texto={T.diario.sinReto} />;
  if (pantalla === "error") {
    return <Vacio icono={WifiOff} titulo={T.diario.titulo} texto={T.diario.errorCargar}
      accion={<Boton variante="tinta" onClick={() => setIntento((i) => i + 1)}>{T.comun.reintentar}</Boton>} />;
  }
  if (pantalla === "cargando" || !reto || !antes) return <Cargando forma="ejercicio" etiqueta={T.diario.cargando} />;

  return (
    <section ref={seccion} className="flex flex-col gap-4 py-4">
      <header className="flex items-center gap-3">
        <span className="cifras shrink-0 text-xs text-gris">{T.diario.cabecera(reto.numero, indice + 1)}</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hundido">
          <div className="h-full rounded-full bg-acento transition-[width]" style={{ width: `${((indice + 1) / reto.setups.length) * 100}%` }} />
        </div>
        <button type="button" aria-label={T.diario.salir} title={T.diario.salir} onClick={() => navegar("/")}
          className="-mr-2 shrink-0 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <DatosSetup antes={antes} nivel={1} zona={preferencias.zonaHoraria} />
      <MenuIndicadores activos={indicadores} conjunto={conjunto} tonos={tonos} onQuitar={quitar} onAnadir={anadir} invitado={cuenta.anonimo}
        sinVolumen={!conVolumen} />
      <PanelGraficos antes={antes} nivel={1} resultado={null} lado={null} animar={false} saltar={0} indicadores={indicadores} tonos={tonos} />
      {fallida && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl bg-aviso-suave p-4 text-sm text-aviso">
          {fallida.mensaje}
          <Boton variante="tinta" className="self-start" onClick={() => void decidir(fallida.decision)}>{T.comun.reintentar}</Boton>
        </div>
      )}
      <AnimatePresence>
        {!fallida && <BarraDecision key={reto.setups[indice]} nivel={1} desactivada={!enLinea} onDecidir={(d) => void decidir(d)} />}
      </AnimatePresence>
    </section>
  );
}
