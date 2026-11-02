import type { SetupAntes } from "@app/nucleo";
import { CircleSlash, WifiOff, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { Decision } from "../api/tipos";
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

export interface SesionOculta { sesion: string; setups: string[]; respondidos: string[] }

/** Errores que cierran la partida: el torneo o el duelo ya cerró, o no es de quien juega. */
const CIERRAN = ["semanal_cerrado", "duelo_cerrado", "no_encontrado"];

/**
 * Jugar sin ver ningún resultado (spec del hito 9, §7.1 y §8): el torneo semanal y los duelos, en nivel 2. Como el
 * reto diario: la cabecera con el setup que toca, la barra de progreso y la ✕ para salir (lo contestado se queda y se
 * sigue luego por el primero sin contestar); debajo, la tarjeta del setup, los indicadores y el gráfico. Cada respuesta
 * solo se confirma. Se juega contra el servidor: sin conexión, la barra se desactiva.
 */
export function JugarOculto({ titulo, cabecera, cargar, alAcabar, salir }: {
  titulo: string; cabecera: (i: number, n: number) => string; cargar: () => Promise<SesionOculta>; alAcabar: () => void; salir: string;
}) {
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const { preferencias } = usePreferencias();
  const reducir = useSinAnimarResultado();
  const enLinea = useEnLinea();
  const navegar = useNavigate();
  const [pantalla, setPantalla] = useState<"cargando" | "lista" | "error">("cargando");
  const [cerrado, setCerrado] = useState<string | null>(null);
  const [partida, setPartida] = useState<SesionOculta | null>(null);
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
      const p = await cargar();
      const i = p.setups.findIndex((s) => !p.respondidos.includes(s));
      if (i === -1) return alAcabar();
      const a = await cliente.antes(p.sesion, p.setups[i]);
      if (!vivo) return;
      setPartida(p);
      setIndice(i);
      setAntes(a);
      setPantalla("lista");
    })().catch((e) => {
      if (!vivo) return;
      if (e instanceof ErrorApi && CIERRAN.includes(e.codigo)) setCerrado(e.message);
      else setPantalla("error");
    });
    return () => {
      vivo = false;
    };
  }, [cliente, intento]);

  // Cada setup nuevo empieza arriba y entra en orden de lectura, como en el ejercicio (la barra entra por su cuenta).
  useEffect(() => {
    if (!antes) return;
    window.scrollTo({ top: 0 });
    if (seccion.current) entrarEscalonado([...seccion.current.children].filter((e) => !e.hasAttribute("data-barra-abajo")), { reducir });
  }, [antes?.id]);

  const decidir = useCallback(async (decision: Decision) => {
    if (!partida || enviando) return;
    setEnviando(true);
    setFallida(null);
    try {
      await cliente.responder(partida.sesion, partida.setups[indice], decision);   // un 409 «respondido» vale como enviado
      const siguiente = partida.setups.findIndex((s, i) => i > indice && !partida.respondidos.includes(s));
      if (siguiente === -1) {
        alAcabar();
        return;
      }
      const a = await cliente.antes(partida.sesion, partida.setups[siguiente]);
      setIndice(siguiente);
      setAntes(a);
    } catch (e) {
      if (e instanceof ErrorApi && CIERRAN.includes(e.codigo)) {
        setCerrado(e.message);
        return;
      }
      setFallida({ decision, mensaje: e instanceof ErrorApi && e.estado === 429 ? e.message
        : e instanceof ErrorApi && e.estado !== 0 ? T.fondeo.falloServidor : T.fondeo.falloRed });
    } finally {
      setEnviando(false);
    }
  }, [cliente, partida, indice, enviando, alAcabar]);

  if (cerrado) return <Vacio icono={CircleSlash} titulo={titulo} texto={cerrado} />;
  if (pantalla === "error") {
    return <Vacio icono={WifiOff} titulo={titulo} texto={T.competir.errorJugar}
      accion={<Boton variante="tinta" onClick={() => setIntento((i) => i + 1)}>{T.comun.reintentar}</Boton>} />;
  }
  if (pantalla === "cargando" || !partida || !antes) return <Cargando forma="ejercicio" etiqueta={T.competir.cargandoSetup} />;

  return (
    <section ref={seccion} className="flex flex-col gap-4 py-4">
      <header className="flex items-center gap-3">
        <span className="cifras shrink-0 text-xs text-gris">{cabecera(indice + 1, partida.setups.length)}</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hundido">
          <div className="h-full rounded-full bg-acento transition-[width]" style={{ width: `${((indice + 1) / partida.setups.length) * 100}%` }} />
        </div>
        <button type="button" aria-label={T.competir.salir} title={T.competir.salir} onClick={() => navegar(salir)}
          className="-mr-2 shrink-0 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <DatosSetup antes={antes} nivel={2} zona={preferencias.zonaHoraria} />
      <MenuIndicadores activos={indicadores} conjunto={conjunto} tonos={tonos} onQuitar={quitar} onAnadir={anadir} invitado={cuenta.anonimo}
        sinVolumen={!conVolumen} />
      <PanelGraficos antes={antes} nivel={2} resultado={null} lado={null} animar={false} saltar={0} indicadores={indicadores} tonos={tonos} />
      {fallida && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl bg-aviso-suave p-4 text-sm text-aviso">
          {fallida.mensaje}
          <Boton variante="tinta" className="self-start" onClick={() => void decidir(fallida.decision)}>{T.comun.reintentar}</Boton>
        </div>
      )}
      <AnimatePresence>
        {!fallida && <BarraDecision key={partida.setups[indice]} nivel={2} desactivada={!enLinea || enviando} onDecidir={(d) => void decidir(d)} />}
      </AnimatePresence>
    </section>
  );
}
