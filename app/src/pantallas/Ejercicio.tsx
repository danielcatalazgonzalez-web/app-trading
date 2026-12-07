import type { SetupAntes } from "@app/nucleo";
import { BarraProgreso } from "../componentes/BarraProgreso";
import { CalendarClock, Hourglass, WifiOff, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { Navigate, useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { Decision, Nivel } from "../api/tipos";
import { useAvisar } from "../componentes/Avisos";
import { BarraDecision } from "../componentes/BarraDecision";
import { Boton } from "../componentes/Boton";
import { DatosSetup } from "../componentes/DatosSetup";
import { Cargando, Vacio } from "../componentes/Estados";
import { Aparece } from "../componentes/Aparece";
import { Latido } from "../componentes/Latido";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { usePreferencias, useSinAnimarResultado } from "../contexto/Preferencias";
import { useCuenta } from "../cuenta/Cuenta";
import { cn } from "../utilidades/cn";
import { quedanInvitado } from "../cuenta/invitado";
import { useRegistro } from "../cuenta/registro-contexto";
import { explicar } from "../explicacion";
import { formatearImporte } from "../graficos/formato";
import { MenuIndicadores } from "../graficos/MenuIndicadores";
import { useIndicadoresSetup } from "../graficos/useIndicadoresSetup";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { eurosDeDistancia } from "../lotes";
import { costeSpreadR, ladoDelResultado, vistaResultado } from "../resultado";
import { useRevelacion } from "../revelacion";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";
import { entrarEscalonado, useTrasRetraso } from "../utilidades/movimiento";

/**
 * Contador, barra de progreso y la acción de salir (abandonar o terminar el examen) en una fila; debajo, el setup.
 * `spreadR`: el coste exacto del spread, ya revelado el resultado (null: la estimación).
 */
function Cabecera({ antes, nivel, posicion, total, pendientes, zona, examen, accion, spreadR }: {
  antes: SetupAntes; nivel: Nivel; posicion: number; total: number; pendientes: number; zona: string; examen: boolean; accion: ReactNode;
  spreadR: number | null;
}) {
  const porLlegar = useTrasRetraso(pendientes > 0, 1500);   // solo si tardan: el envío normal dura unos 50 ms
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className={cn("shrink-0 text-xs text-gris", !examen && "cifras")}>{examen ? T.examen.cabecera(posicion, total) : `${posicion} / ${total}`}</span>
        <BarraProgreso valor={posicion / total} etiqueta={examen ? T.examen.cabecera(posicion, total) : `${posicion} / ${total}`} className="flex-1" />
        {accion}
      </div>
      {porLlegar && <p className="-mt-2 text-xs text-gris">{T.ejercicio.porLlegar(pendientes)}</p>}
      <DatosSetup antes={antes} nivel={nivel} zona={zona} spreadR={spreadR} />
    </header>
  );
}

export function Ejercicio() {
  const { motor, estado } = useMotor();
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  const { preferencias } = usePreferencias();
  const avisar = useAvisar();
  const reducir = useSinAnimarResultado();
  const [saltar, setSaltar] = useState(0);
  const [animados, setAnimados] = useState<ReadonlySet<string>>(new Set());
  const seccion = useRef<HTMLElement>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [abandonar, setAbandonar] = useState(false);
  const [cierre, setCierre] = useState<"cerrando" | "error" | "limite" | null>(null);
  const navegar = useNavigate();

  const s = estado.sesion;
  const id = motor.actual();
  const antes = id ? estado.antes[id] : undefined;
  const respuesta = id && s ? s.respuestas[id] : undefined;
  // el aviso de «pendiente» solo si de verdad tarda (sin conexión): si no, parpadea al decidir y la pantalla salta
  const pendienteLargo = useTrasRetraso(respuesta?.estado === "pendiente", 1500);

  // Resultados que llegan tarde (tras un corte de red, o al pasar antes de que llegue): aviso breve con sus euros y
  // su R. Los euros de 1 R van guardados en la respuesta: el «antes» se borra al pasar al siguiente.
  useEffect(() => motor.alLlegar((setup) => {
    const { sesion: ses, antes: descargados } = motor.obtener();
    const r = ses?.respuestas[setup];
    if (!ses || !r?.resultado || setup === motor.actual()) return;
    const datos = descargados[setup];
    const eurosPorR = r.eurosPorR ?? (datos ? eurosDeDistancia(datos.activo, datos.stop) : null);
    const v = vistaResultado(ses.nivel, r.decision, r.resultado, eurosPorR);
    avisar(T.ejercicio.llego(ses.ids.indexOf(setup) + 1, formatearImporte(v.r, eurosPorR)), v.r > 0 ? "exito" : "neutro");
  }), [motor, avisar]);

  // Cada setup nuevo empieza arriba, con su cabecera a la vista (el «Siguiente» queda abajo, tras el resultado), y
  // entra en orden de lectura: la cabecera, los indicadores y el gráfico.
  const conAntes = !!antes;
  useEffect(() => {
    if (!id) return;
    window.scrollTo({ top: 0 });
    // la barra de decisión entra por su cuenta (sube desde abajo)
    if (seccion.current) entrarEscalonado([...seccion.current.children].filter((e) => !e.hasAttribute("data-barra-abajo")), { reducir });
  }, [id, conAntes]);

  const { indicadores, conjunto, tonos, quitar, anadir, conVolumen } = useIndicadoresSetup(antes, cuenta.anonimo);

  const decidir = useCallback((d: Decision) => void motor.responder(d), [motor]);

  // En un examen no hay resultado que ver: con el setup ya respondido se pasa solo al siguiente. Es el único camino
  // (también tras recargar justo después de responder), así que nunca se salta uno dos veces.
  const examenRespondido = s?.tipo === "examen" && !!respuesta;
  useEffect(() => {
    if (examenRespondido) void motor.siguiente();
  }, [examenRespondido, id, motor]);

  const cerrarExamen = useCallback(async () => {
    setConfirmar(false);
    setCierre("cerrando");
    try {
      const { id: idExamen, puntuacion } = await motor.terminarExamen();
      navegar(`/examenes/${idExamen}`, { replace: true, state: { puntuacion } });
    } catch (e) {
      setCierre(e instanceof ErrorApi && e.codigo === "limite_dia" ? "limite" : "error");
    }
  }, [motor, navegar]);

  // Respondido el último setup del examen, se cierra solo y se va a la revisión.
  // (o ya cerrado en el servidor, por ejemplo desde otro dispositivo: entonces se va a su revisión).
  const examenAcabado = s?.tipo === "examen" && (estado.fase === "terminada" || estado.examenCerrado);
  useEffect(() => {
    if (examenAcabado && cierre === null) void cerrarExamen();
  }, [examenAcabado, cierre, cerrarExamen]);
  const siguiente = useCallback(() => void motor.siguiente(), [motor]);

  useEffect(() => {
    if (!respuesta) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === " ") {
        e.preventDefault();
        setSaltar((n) => n + 1);
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        siguiente();
      }
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [respuesta, siguiente]);

  // El resultado y su revelación (aquí, antes de los «return», porque es un hook; la misma que en el reto): con
  // animación, la tarjeta y el latido esperan a que acabe (o a «Saltar animación»), así no chafan el final.
  const resultado = respuesta?.estado === "enviada" ? respuesta.resultado ?? null : null;
  const animar = !!resultado && !reducir && !!id && !animados.has(id);
  const spreadR = resultado && antes ? costeSpreadR(antes, resultado) : null;
  const vista = resultado && respuesta && s && antes
    ? vistaResultado(s.nivel, respuesta.decision, resultado, eurosDeDistancia(antes.activo, antes.stop), spreadR)
    : null;
  const revelacion = useRevelacion(id ?? null, vista, animar, reducir);

  if (!estado.cargado) return <Cargando forma="ejercicio" etiqueta={T.ejercicio.cargando} />;
  // Mientras se cierra el examen el motor ya no tiene sesión: esta pantalla manda hasta ir a la revisión.
  if (cierre === "cerrando" || (examenAcabado && cierre === null)) return <Cargando etiqueta={T.examen.cerrando} />;
  if (cierre === "limite") {
    return <Vacio icono={CalendarClock} titulo={T.ejercicio.limiteDiaTitulo} texto={T.examen.limiteCerrar}
      accion={<Boton variante="tinta" onClick={() => void cerrarExamen()}>{T.comun.reintentar}</Boton>} />;
  }
  if (cierre === "error") {
    return <Vacio icono={WifiOff} titulo={T.ejercicio.sinConexionTitulo} texto={T.examen.errorCerrar}
      accion={<Boton variante="tinta" onClick={() => void cerrarExamen()}>{T.comun.reintentar}</Boton>} />;
  }
  if (estado.fase === "sin_sesion" || estado.fase === "creando") return <Navigate to="/entrenar" replace />;
  if (estado.fase === "terminada" || !s || !id) return <Navigate to="/sesion/resumen" replace />;
  if (!antes) {
    // Nunca una carga sin fin: con el límite diario no llegarán más setups hoy; sin conexión, se puede reintentar ya.
    if (estado.limiteDia) return <Vacio icono={CalendarClock} titulo={T.ejercicio.limiteDiaTitulo} texto={T.ejercicio.limiteDia} />;
    // el servidor pidió ir más despacio: no es un corte, el siguiente llega solo
    if (estado.ritmo && !estado.sinConexion) return <Vacio icono={Hourglass} titulo={T.ejercicio.ritmoTitulo} texto={T.ejercicio.ritmoTexto} />;
    return estado.sinConexion
      ? <Vacio icono={WifiOff} titulo={T.ejercicio.sinConexionTitulo} texto={T.ejercicio.sinConexionTexto}
          accion={<Boton variante="tinta" onClick={() => motor.reanudar()}>{T.comun.reintentar}</Boton>} />
      : <Cargando forma="ejercicio" etiqueta={T.ejercicio.cargando} />;
  }

  // El invitado sin setups de prueba no puede responder más: en vez de los botones, el aviso para crear la cuenta.
  const sinPrueba = cuenta.anonimo && (estado.limiteInvitado || quedanInvitado(cuenta.respondidos) === 0);
  const lado = resultado && respuesta ? ladoDelResultado(s.nivel, respuesta.decision, resultado) : null;
  const ultimo = s.ids.slice(s.indice + 1).every((x) => s.saltados.includes(x));
  const botonSiguiente = <Boton variante="tinta" onClick={siguiente}>{ultimo ? T.resultado.verResumen : T.resultado.siguiente}</Boton>;

  // Abandonar (entrenamiento) o «Terminar ahora» (examen): en la fila de la cabecera, con su confirmación.
  const accionSalir = s.tipo === "examen" ? (
    <Dialog.Root open={confirmar} onOpenChange={setConfirmar}>
      <Dialog.Trigger asChild>
        <button type="button" className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-gris hover:bg-hundido hover:text-tinta">{T.examen.terminarAhora}</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
        <Dialog.Content className="fixed inset-x-4 top-1/3 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
          <Dialog.Title className="font-titular text-2xl leading-none">{T.examen.confirmarTitulo}</Dialog.Title>
          <Dialog.Description className="text-sm text-tinta-2">{T.examen.confirmarTexto}</Dialog.Description>
          <div className="flex flex-wrap gap-2">
            <Boton variante="principal" onClick={() => void cerrarExamen()}>{T.examen.confirmar}</Boton>
            <Dialog.Close asChild><Boton variante="secundario">{T.examen.seguir}</Boton></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  ) : (
    <Dialog.Root open={abandonar} onOpenChange={setAbandonar}>
      <Dialog.Trigger asChild>
        <button type="button" aria-label={T.ejercicio.abandonar} title={T.ejercicio.abandonar}
          className="-mr-2 shrink-0 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
          <X size={18} aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
        <Dialog.Content className="fixed inset-x-4 top-1/3 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
          <Dialog.Title className="font-titular text-2xl leading-none">{T.ejercicio.abandonarTitulo}</Dialog.Title>
          <Dialog.Description className="text-sm text-tinta-2">{T.ejercicio.abandonarTexto}</Dialog.Description>
          <div className="flex flex-wrap gap-2">
            <Boton variante="principal" onClick={() => void motor.abandonar().then(() => navegar("/", { replace: true }))}>
              {T.ejercicio.abandonarConfirmar}
            </Boton>
            <Dialog.Close asChild><Boton variante="secundario">{T.ejercicio.abandonarSeguir}</Boton></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );

  return (
    <>
    <Latido senal={revelacion.senal} reducir={reducir} />
    <section ref={seccion} className="flex flex-col gap-4 py-4">
      {/* el spread exacto, con la tarjeta del resultado (que ya lo enseña): antes, la estimación con «≈» */}
      <Cabecera antes={antes} nivel={s.nivel} posicion={s.indice + 1} total={s.ids.length} pendientes={estado.pendientes} zona={preferencias.zonaHoraria}
        examen={s.tipo === "examen"} accion={accionSalir} spreadR={vista && revelacion.revelado ? spreadR : null} />
      {estado.limiteDia && <p role="status" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.ejercicio.limiteDia}</p>}
      <MenuIndicadores activos={indicadores} conjunto={conjunto} tonos={tonos} onQuitar={quitar} onAnadir={anadir} invitado={cuenta.anonimo}
        sinVolumen={!conVolumen} />
      <PanelGraficos antes={antes} nivel={s.nivel} resultado={resultado} lado={lado} animar={animar} saltar={saltar} indicadores={indicadores} tonos={tonos}
        alTerminarAnimacion={() => {
          revelacion.alTerminar();   // al acabar (o al saltarla): el latido del borde y la tarjeta, juntos
          setAnimados((a) => new Set(a).add(id));
        }} />
      {vista && resultado && (
        <>
          {/* sin puntos: Entrenar no puntúa (spec del 2026-10-29, §4.6) */}
          {revelacion.revelado && <TarjetaResultado vista={vista} explicacion={explicar(antes, resultado.direccion)} animar={revelacion.tarjetaAnimada} reducir={reducir} />}
          <Aparece retraso={reducir ? 0 : 280} reducir={reducir} className="flex flex-wrap gap-2">
            {animar && <Boton variante="fantasma" onClick={() => setSaltar((n) => n + 1)}>{T.resultado.saltar}</Boton>}
            {botonSiguiente}
          </Aparece>
        </>
      )}
      {pendienteLargo && <div className="flex flex-col gap-3 rounded-xl bg-aviso-suave p-4 text-sm text-aviso">{T.resultado.pendiente}{botonSiguiente}</div>}
      {respuesta?.estado === "fallida" && <div className="flex flex-col gap-3 rounded-xl bg-hundido p-4 text-sm">{T.resultado.fallida}{botonSiguiente}</div>}
      {sinPrueba && !respuesta && (
        <div role="status" className="flex flex-col gap-2 rounded-xl bg-hundido p-4 text-sm">
          <p className="font-bold">{T.candados.limiteTitulo}</p>
          <p className="text-tinta-2">{T.candados.limiteTexto}</p>
          <Boton variante="principal" className="self-start" onClick={() => abrir("crear")}>{T.invitado.crearCuenta}</Boton>
        </div>
      )}
      <AnimatePresence>
        {!respuesta && !sinPrueba && <BarraDecision key={id} nivel={s.nivel} animada={s.tipo !== "examen"} onDecidir={decidir} />}
      </AnimatePresence>
    </section>
    </>
  );
}
