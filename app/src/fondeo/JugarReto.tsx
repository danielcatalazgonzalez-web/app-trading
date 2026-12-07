import { ESTRATEGIAS, type IdEstrategia, type IndicadorGrafico, type SetupAntes } from "@app/nucleo";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { EstadoReto, ModoReto, RespuestaReto } from "../api/tipos";
import { indiceRiesgo, pasosDe } from "./riesgo";
import { Aparece } from "../componentes/Aparece";
import { Boton } from "../componentes/Boton";
import { DatosSetup } from "../componentes/DatosSetup";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { Latido } from "../componentes/Latido";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { usePreferencias, useSinAnimarResultado } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { explicar } from "../explicacion";
import { claveIndicador, tonosIndicadores } from "../graficos/datos";
import { MenuIndicadores } from "../graficos/MenuIndicadores";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { posicionReto } from "../lotes";
import { costeSpreadR, vistaResultado } from "../resultado";
import { useRevelacion } from "../revelacion";
import { T } from "../textos";
import { useEnLinea } from "../utilidades/enLinea";
import { entrarEscalonado } from "../utilidades/movimiento";
import { BarraRiesgo } from "./BarraRiesgo";
import { BloqueoInvitado } from "./BloqueoInvitado";
import { CabeceraReto } from "./CabeceraReto";
import { formatearDolares } from "./formato";
import { aResultadoSetup, dolaresPorR } from "./resultado";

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
 * Jugar el reto de fondeo (spec del hito 7, §9): el setup que toca, la decisión con su riesgo (libre: al moverlo, la
 * tarjeta del setup, la barra del saldo y los lotes enseñan al momento lo que se juega) y, tras decidir, el
 * «después» recortado y la tarjeta como en el ejercicio, en los $ del saldo («+200 $», debajo «+2,00 R» y el spread; sin
 * entrar, en R) con «Saldo 10.200 $» debajo. Todo lo calcula el servidor; sin conexión no se juega.
 */
export function JugarReto({ modo = "libre" }: { modo?: ModoReto } = {}) {
  const torneo = modo === "torneo";
  const pasos = pasosDe(modo);
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const navegar = useNavigate();
  const { preferencias, cambiar } = usePreferencias();
  const reducir = useSinAnimarResultado();
  const enLinea = useEnLinea();
  const [pantalla, setPantalla] = useState<Pantalla>("cargando");
  const [reto, setReto] = useState<EstadoReto | null>(null);
  const [antes, setAntes] = useState<SetupAntes | null>(null);
  const seccion = useRef<HTMLElement>(null);
  // Cada setup nuevo empieza arriba, con la cabecera a la vista, y entra en orden de lectura, como en el ejercicio.
  useEffect(() => {
    if (!antes) return;
    window.scrollTo({ top: 0 });
    if (seccion.current) entrarEscalonado([...seccion.current.children].filter((e) => !e.hasAttribute("data-barra-abajo")), { reducir });
  }, [antes?.id]);
  const [respuesta, setRespuesta] = useState<{ datos: RespuestaReto; riesgo: number | null } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fallida, setFallida] = useState<{ riesgo: number | null; mensaje: string } | null>(null);
  const [intento, setIntento] = useState(0);
  const [saltar, setSaltar] = useState(0);
  const [animado, setAnimado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [errorAbandonar, setErrorAbandonar] = useState(false);
  const [elegida, setElegida] = useState<{ riesgo: number | null } | null>(null);   // la que se está enviando: se queda encendida
  // el último que se usó (1 % la primera vez), llevado a los pasos del modo: en el torneo, del 0,25 % al 2 %
  const [riesgo, setRiesgo] = useState(() => pasos[indiceRiesgo(preferencias.riesgoReto, pasos)]);
  const { indicadores, conjunto, tonos, quitar, anadir } = useIndicadores(antes);

  // El resultado y su revelación, como en el ejercicio (antes de los «return», porque es un hook): con animación, la
  // tarjeta, el saldo nuevo (también el de arriba) y el latido esperan a que el «después» acabe (o a «Saltar animación»).
  const resultado = respuesta ? aResultadoSetup(respuesta.datos.despues) : null;
  const decision = respuesta?.riesgo === null ? "no_entraria" : "entraria";
  const animar = !!resultado && !reducir && !animado;
  const dolares = respuesta && respuesta.riesgo !== null ? dolaresPorR(respuesta.datos.cambio, respuesta.datos.r) : null;   // sin entrar, en R
  const spreadR = resultado && antes ? costeSpreadR(antes, resultado) : null;
  const vista = resultado && antes ? vistaResultado(1, decision, resultado, dolares, spreadR) : null;
  const revelacion = useRevelacion(antes?.id ?? null, vista, animar, reducir);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setPantalla("cargando");
    setRespuesta(null);
    setFallida(null);
    (async () => {
      const r = await cliente.retoActual(modo);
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
    setElegida({ riesgo });
    if (riesgo !== null) cambiar({ riesgoReto: riesgo });   // el siguiente setup empieza con este
    try {
      const datos = await cliente.decidirReto(reto.id, antes.id, riesgo);
      setAnimado(false);
      setElegida(null);   // la barra ya se va; la del siguiente setup empieza sin ninguna elegida
      setRespuesta({ datos, riesgo: datos.riesgo });   // el guardado: si una respuesta anterior se perdió, manda esa
    } catch (e) {
      setElegida(null);
      if (e instanceof ErrorApi && (e.codigo === "reto_cerrado" || e.codigo === "temporada_cerrada")) navegar(`/fondeo/${reto.id}`, { replace: true });
      else if (e instanceof ErrorApi && e.codigo === "fuera_de_turno") setIntento((i) => i + 1);
      // sin red (estado 0), un límite (429, con el mensaje del servidor) o cualquier otro fallo
      else setFallida({ riesgo, mensaje: e instanceof ErrorApi && e.estado === 429 ? e.message
        : e instanceof ErrorApi && e.estado !== 0 ? T.fondeo.falloServidor : T.fondeo.falloRed });
    } finally {
      setEnviando(false);
    }
  }, [cliente, reto, antes, enviando, respuesta, navegar, cambiar]);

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

  // Lo que vale 1 R con el riesgo elegido (o, tras decidir, con el que se guardó), del saldo antes de esta decisión.
  const enJuego = ((respuesta?.riesgo ?? riesgo) * reto.saldo) / 100;   // céntimos
  const previsto = respuesta ? null : { stop: Math.round(enJuego), objetivo: Math.round(enJuego * antes.ratio) };
  // Revelado el resultado, la tarjeta del setup pasa al spread exacto (antes, la estimación con «≈»). Si la del resultado
  // dice «Incluye el spread», también a sus $ de 1 R, los del cambio del saldo, como el repaso: el riesgo por el saldo se
  // desvía de ese cambio, redondeado al céntimo, y el spread salía a veces un céntimo distinto. Sin esa línea no hay nada
  // que cuadrar, y con el r pequeño de un cierre por tiempo esos $ (cambio ÷ r) moverían el stop y el objetivo sin motivo.
  const revelado = !!vista && revelacion.revelado;
  const porR = revelado && vista?.spread != null && dolares ? dolares : enJuego / 100;

  return (
    <>
    <Latido senal={revelacion.senal} reducir={reducir} />
    {/* En pantallas anchas, dos columnas: la gráfica a la izquierda y, a la derecha, los datos del setup y el panel de riesgo.
        Con el panel fijo abajo, en un portátil de 1366×768 la gráfica quedaba tapada casi entera al abrir cada setup
        (auditoría del 2026-11-04, §6.5.1). La última fila se lleva el alto que sobra, para que el panel vaya justo bajo los
        datos y sus botones se vean sin bajar; al bajar a las otras gráficas, se queda pegado arriba. En el móvil, como antes:
        todo en una columna y el panel fijo abajo. */}
    <section ref={seccion} className="flex flex-col gap-4 py-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-6 lg:gap-y-4">
      <div className="lg:col-span-2">
      {/* tras decidir sigue en el día del setup que se ve, con el saldo nuevo (al revelarse: antes chafaría el final), hasta «Siguiente» */}
      <CabeceraReto reto={respuesta && revelacion.revelado ? { ...reto, saldo: respuesta.datos.reto.saldo, torneo: respuesta.datos.reto.torneo ?? reto.torneo } : reto} previsto={previsto} accion={(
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
              <Dialog.Title className="font-titular text-2xl leading-none">{torneo ? T.torneo.salirTitulo : T.fondeo.abandonarTitulo}</Dialog.Title>
              <Dialog.Description className="text-sm text-tinta-2">{torneo ? T.torneo.salirTexto : T.fondeo.abandonarTexto}</Dialog.Description>
              <div className="flex flex-wrap gap-2">
                <Boton variante="principal" onClick={() => void abandonar(reto.id)}>{torneo ? T.torneo.salirConfirmar : T.fondeo.abandonarConfirmar}</Boton>
                <Dialog.Close asChild><Boton variante="secundario">{T.fondeo.seguir}</Boton></Dialog.Close>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )} />
      </div>
      {errorAbandonar && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso lg:col-span-2">{T.fondeo.errorAbandonar}</p>}
      <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-2">
        <DatosSetup antes={antes} nivel={1} zona={preferencias.zonaHoraria} dolaresPorR={porR} spreadR={revelado ? spreadR : null} />
        <MenuIndicadores activos={indicadores} conjunto={conjunto} tonos={tonos} onQuitar={quitar} onAnadir={anadir} />
      </div>
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-2">
      <PanelGraficos antes={antes} nivel={1} resultado={resultado} lado={resultado?.direccion ?? null} animar={animar} saltar={saltar}
        indicadores={indicadores} tonos={tonos} alTerminarAnimacion={() => {
          revelacion.alTerminar();   // al acabar (o al saltarla): el latido, la tarjeta y el saldo nuevo, juntos
          setAnimado(true);
        }} />
      {respuesta && resultado && vista && (
        <>
          {revelacion.revelado && (
            <>
              {/* sin puntos: el fondeo no puntúa (spec del 2026-10-29, §4.2) */}
              <TarjetaResultado vista={vista} explicacion={explicar(antes, resultado.direccion)} animar={revelacion.tarjetaAnimada} reducir={reducir} moneda="$" />
              <p className="text-sm text-gris">{T.fondeo.saldoNuevo(formatearDolares(respuesta.datos.reto.saldo))}</p>
            </>
          )}
          <Aparece retraso={reducir ? 0 : 280} reducir={reducir} className="flex flex-wrap gap-2">
            {animar && <Boton variante="fantasma" onClick={() => setSaltar((n) => n + 1)}>{T.resultado.saltar}</Boton>}
            <Boton variante="tinta" onClick={() => void siguiente()}>{respuesta.datos.final ? T.fondeo.verResultado : T.fondeo.siguiente}</Boton>
          </Aparece>
        </>
      )}
      {fallida && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl bg-aviso-suave p-4 text-sm text-aviso">
          {fallida.mensaje}
          <Boton variante="tinta" className="self-start" onClick={() => void decidir(fallida.riesgo)}>{T.comun.reintentar}</Boton>
        </div>
      )}
      </div>
      <AnimatePresence>
        {!respuesta && <BarraRiesgo key={antes.id} reto={reto} riesgo={riesgo} onRiesgo={setRiesgo} pasos={pasos}
          posicion={posicionReto(antes.activo, antes.stop, enJuego / 100)} desactivada={!enLinea} sinAtajos={confirmar} elegida={elegida}
          onDecidir={(r) => void decidir(r)} />}
      </AnimatePresence>
    </section>
    </>
  );
}
