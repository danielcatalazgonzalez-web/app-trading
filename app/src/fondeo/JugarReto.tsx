import { ESTRATEGIAS, type IdEstrategia, type IndicadorGrafico, type SetupAntes } from "@app/nucleo";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { EstadoReto, RespuestaReto } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { DatosSetup } from "../componentes/DatosSetup";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { usePreferencias, useSinAnimarResultado } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { explicar } from "../explicacion";
import { claveIndicador, tonosIndicadores } from "../graficos/datos";
import { formatearR } from "../graficos/formato";
import { MenuIndicadores } from "../graficos/MenuIndicadores";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { vistaResultado } from "../resultado";
import { T } from "../textos";
import { useEnLinea } from "../utilidades/enLinea";
import { BarraRiesgo } from "./BarraRiesgo";
import { BloqueoInvitado } from "./BloqueoInvitado";
import { CabeceraReto } from "./CabeceraReto";
import { formatearDolares } from "./formato";
import { aResultadoSetup } from "./resultado";

type Pantalla = "cargando" | "error" | "sin_reto" | "lista";

/**
 * Los indicadores del setup: los de su estrategia (que van en un chip y se quitan juntos) y los extra de las
 * preferencias, menos los quitados aquí; con el color de cada línea, sacado de todos para que quitar uno no cambie el
 * de los demás.
 */
function useIndicadores(antes: SetupAntes | null) {
  const { preferencias, cambiar } = usePreferencias();
  const [quitados, setQuitados] = useState<{ setup: string; claves: string[] }>({ setup: "", claves: [] });
  const conjunto = useMemo(() => (antes ? ESTRATEGIAS[antes.estrategia as IdEstrategia]?.grafico ?? [] : []), [antes]);
  const { indicadores, tonos } = useMemo<{ indicadores: IndicadorGrafico[]; tonos: Record<string, number[]> }>(() => {
    if (!antes) return { indicadores: [], tonos: {} };
    const quitadosAqui = quitados.setup === antes.id ? quitados.claves : [];
    const vistos = new Set<string>();
    const todos = [...conjunto, ...preferencias.indicadoresExtra].filter((i) => {
      const clave = claveIndicador(i);
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
    return { indicadores: todos.filter((i) => !quitadosAqui.includes(claveIndicador(i))), tonos: tonosIndicadores(todos) };
  }, [antes, conjunto, quitados, preferencias.indicadoresExtra]);
  const quitar = (lista: IndicadorGrafico[]) => {
    const claves = lista.map(claveIndicador);
    const delMenu = (x: IndicadorGrafico) => claves.includes(claveIndicador(x));
    if (preferencias.indicadoresExtra.some(delMenu)) {
      cambiar({ indicadoresExtra: preferencias.indicadoresExtra.filter((x) => !delMenu(x)) });
    } else if (antes) {
      setQuitados((q) => ({ setup: antes.id, claves: [...(q.setup === antes.id ? q.claves : []), ...claves] }));
    }
  };
  const anadir = (i: IndicadorGrafico) => {
    setQuitados((q) => ({ ...q, claves: q.claves.filter((c) => c !== claveIndicador(i)) }));
    if (!preferencias.indicadoresExtra.some((x) => claveIndicador(x) === claveIndicador(i))) cambiar({ indicadoresExtra: [...preferencias.indicadoresExtra, i] });
  };
  return { indicadores, conjunto, tonos, quitar, anadir };
}

/**
 * Jugar el reto de fondeo (spec del hito 7, §9): el setup que toca, la decisión con su riesgo y, tras decidir, el
 * «después» recortado con «+2,0 R · +200 $ · Saldo 10.200 $». Todo lo calcula el servidor; sin conexión no se juega.
 */
export function JugarReto() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const navegar = useNavigate();
  const { preferencias } = usePreferencias();
  const reducir = useSinAnimarResultado();
  const enLinea = useEnLinea();
  const [pantalla, setPantalla] = useState<Pantalla>("cargando");
  const [reto, setReto] = useState<EstadoReto | null>(null);
  const [antes, setAntes] = useState<SetupAntes | null>(null);
  // Cada setup nuevo empieza arriba, con la cabecera a la vista, como en el ejercicio.
  useEffect(() => {
    if (antes) window.scrollTo({ top: 0 });
  }, [antes?.id]);
  const [respuesta, setRespuesta] = useState<{ datos: RespuestaReto; riesgo: number | null } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fallida, setFallida] = useState<{ riesgo: number | null; mensaje: string } | null>(null);
  const [intento, setIntento] = useState(0);
  const [saltar, setSaltar] = useState(0);
  const [animado, setAnimado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [errorAbandonar, setErrorAbandonar] = useState(false);
  const { indicadores, conjunto, tonos, quitar, anadir } = useIndicadores(antes);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setPantalla("cargando");
    setRespuesta(null);
    setFallida(null);
    (async () => {
      const r = await cliente.retoActual();
      if (!vivo) return;
      if (!r?.setupActual) return setPantalla("sin_reto");
      const a = await cliente.antes(r.id, r.setupActual);
      if (!vivo) return;
      setReto(r);
      setAntes(a);
      setPantalla("lista");
    })().catch(() => vivo && setPantalla("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  const decidir = useCallback(async (riesgo: number | null) => {
    if (!reto || !antes || enviando || respuesta) return;
    setEnviando(true);
    setFallida(null);
    try {
      const datos = await cliente.decidirReto(reto.id, antes.id, riesgo);
      setAnimado(false);
      setRespuesta({ datos, riesgo: datos.riesgo });   // el guardado: si una respuesta anterior se perdió, manda esa
    } catch (e) {
      if (e instanceof ErrorApi && e.codigo === "reto_cerrado") navegar(`/fondeo/${reto.id}`, { replace: true });
      else if (e instanceof ErrorApi && e.codigo === "fuera_de_turno") setIntento((i) => i + 1);
      // sin red (estado 0), un límite (429, con el mensaje del servidor) o cualquier otro fallo
      else setFallida({ riesgo, mensaje: e instanceof ErrorApi && e.estado === 429 ? e.message
        : e instanceof ErrorApi && e.estado !== 0 ? T.fondeo.falloServidor : T.fondeo.falloRed });
    } finally {
      setEnviando(false);
    }
  }, [cliente, reto, antes, enviando, respuesta, navegar]);

  const siguiente = useCallback(async () => {
    if (!respuesta) return;
    const nuevo = respuesta.datos.reto;
    if (respuesta.datos.final || !nuevo.setupActual) return navegar(`/fondeo/${nuevo.id}`);
    setPantalla("cargando");
    try {
      const a = await cliente.antes(nuevo.id, nuevo.setupActual);
      setReto(nuevo);
      setAntes(a);
      setRespuesta(null);
      setPantalla("lista");
    } catch {
      setPantalla("error");
    }
  }, [cliente, respuesta, navegar]);

  useEffect(() => {
    if (!respuesta || confirmar) return;   // con el diálogo de abandonar abierto, el teclado es suyo
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === " ") {
        e.preventDefault();
        setSaltar((n) => n + 1);
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        void siguiente();
      }
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [respuesta, siguiente, confirmar]);

  async function abandonar(id: string) {
    setConfirmar(false);
    setErrorAbandonar(false);
    try {
      await cliente.abandonarReto(id);
    } catch {
      return setErrorAbandonar(true);
    }
    navegar(`/fondeo/${id}`);
  }

  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6"><BloqueoInvitado /></section>;
  if (pantalla === "sin_reto") return <Navigate to="/fondeo" replace />;
  if (pantalla === "error") return <ErrorVista mensaje={T.fondeo.errorCargar} onReintentar={() => setIntento((i) => i + 1)} />;
  if (pantalla === "cargando" || !reto || !antes) return <Cargando forma="ejercicio" etiqueta={T.fondeo.cargando} />;

  const resultado = respuesta ? aResultadoSetup(respuesta.datos.despues) : null;
  const decision = respuesta?.riesgo === null ? "no_entraria" : "entraria";
  const animar = !!resultado && !reducir && !animado;
  return (
    <section className="flex flex-col gap-4 py-4">
      {/* tras decidir sigue en el día del setup que se ve, con el saldo nuevo, hasta «Siguiente» */}
      <CabeceraReto reto={respuesta ? { ...reto, saldo: respuesta.datos.reto.saldo } : reto} accion={(
        <Dialog.Root open={confirmar} onOpenChange={setConfirmar}>
          <Dialog.Trigger asChild>
            <button type="button" aria-label={T.fondeo.abandonarReto} title={T.fondeo.abandonarReto}
              className="-mr-2 shrink-0 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
              <X size={18} aria-hidden="true" />
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
            <Dialog.Content className="fixed inset-x-4 top-1/3 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
              <Dialog.Title className="font-titular text-2xl leading-none">{T.fondeo.abandonarTitulo}</Dialog.Title>
              <Dialog.Description className="text-sm text-tinta-2">{T.fondeo.abandonarTexto}</Dialog.Description>
              <div className="flex flex-wrap gap-2">
                <Boton variante="principal" onClick={() => void abandonar(reto.id)}>{T.fondeo.abandonarConfirmar}</Boton>
                <Dialog.Close asChild><Boton variante="secundario">{T.fondeo.seguir}</Boton></Dialog.Close>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )} />
      {errorAbandonar && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.fondeo.errorAbandonar}</p>}
      <DatosSetup antes={antes} nivel={1} zona={preferencias.zonaHoraria} euros={false} />
      <MenuIndicadores activos={indicadores} conjunto={conjunto} tonos={tonos} onQuitar={quitar} onAnadir={anadir} />
      <PanelGraficos antes={antes} nivel={1} resultado={resultado} lado={resultado?.direccion ?? null} animar={animar} saltar={saltar}
        indicadores={indicadores} tonos={tonos} alTerminarAnimacion={() => setAnimado(true)} />
      {respuesta && resultado && (
        <>
          <TarjetaResultado vista={vistaResultado(1, decision, resultado)} explicacion={explicar(antes, resultado.direccion)} />
          <p className="cifras font-bold">
            {T.fondeo.resultado(formatearR(respuesta.datos.r), formatearDolares(respuesta.datos.cambio, true), formatearDolares(respuesta.datos.reto.saldo))}
          </p>
          <div className="flex flex-wrap gap-2">
            {animar && <Boton variante="fantasma" onClick={() => setSaltar((n) => n + 1)}>{T.resultado.saltar}</Boton>}
            <Boton variante="tinta" onClick={() => void siguiente()}>{respuesta.datos.final ? T.fondeo.verResultado : T.fondeo.siguiente}</Boton>
          </div>
        </>
      )}
      {fallida && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl bg-aviso-suave p-4 text-sm text-aviso">
          {fallida.mensaje}
          <Boton variante="tinta" className="self-start" onClick={() => void decidir(fallida.riesgo)}>{T.comun.reintentar}</Boton>
        </div>
      )}
      {!respuesta && <BarraRiesgo saldo={reto.saldo} desactivada={!enLinea} sinAtajos={confirmar} onDecidir={(r) => void decidir(r)} />}
    </section>
  );
}
