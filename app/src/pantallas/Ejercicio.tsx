import { ESTRATEGIAS, type IdEstrategia, type IndicadorGrafico, type SetupAntes } from "@app/nucleo";
import { CalendarClock, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router";
import type { Decision, Nivel } from "../api/tipos";
import { useAvisar } from "../componentes/Avisos";
import { BarraDecision } from "../componentes/BarraDecision";
import { Boton } from "../componentes/Boton";
import { Cargando, Vacio } from "../componentes/Estados";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { usePreferencias, useSinAnimarResultado } from "../contexto/Preferencias";
import { useCuenta } from "../cuenta/Cuenta";
import { useRegistro } from "../cuenta/registro-contexto";
import { explicar } from "../explicacion";
import { claveIndicador } from "../graficos/datos";
import { formatearDistancia, formatearNumero, formatearR } from "../graficos/formato";
import { MenuIndicadores } from "../graficos/MenuIndicadores";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { desfaseMinutos, momentoSetup, textoHora, tiempoVela } from "../graficos/tiempo";
import { ladoDelResultado, vistaResultado } from "../resultado";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

function Cabecera({ antes, nivel, posicion, total, pendientes, zona }: {
  antes: SetupAntes; nivel: Nivel; posicion: number; total: number; pendientes: number; zona: string;
}) {
  const hora = textoHora(tiempoVela(momentoSetup(antes.dia_semana, antes.hora_utc), 0, desfaseMinutos(zona)));
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia]?.nombre ?? antes.estrategia;
  const signo = antes.direccion === "venta" ? -1 : 1;
  return (
    <header className="flex flex-col gap-2">
      <div className="cifras flex justify-between text-xs text-gris">
        <span>{posicion} / {total}</span>
        {pendientes > 0 && <span>{T.ejercicio.porLlegar(pendientes)}</span>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-hundido">
        <div className="h-full rounded-full bg-acento transition-[width]" style={{ width: `${(posicion / total) * 100}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {nivel === 1 && antes.direccion && (
          <span className={cn("rounded-full px-3 py-1 font-titular text-xl", antes.direccion === "compra" ? "bg-sube-suave text-sube" : "bg-baja-suave text-baja")}>
            {antes.direccion === "compra" ? T.ejercicio.compra : T.ejercicio.venta}
          </span>
        )}
        <div className="text-xs leading-relaxed text-gris">
          <p>{antes.nombre} · {antes.estilo === "intradia" ? "intradía" : "swing"} · {estrategia} · {hora}</p>
          <p className="cifras">
            {nivel === 1 && antes.direccion ? (
              <>
                <span className="text-baja">stop {formatearDistancia(-signo * antes.stop, antes.unidad, antes.decimales)}</span>
                {" · "}<span className="text-sube">obj. {formatearDistancia(signo * antes.objetivo, antes.unidad, antes.decimales)}</span>
              </>
            ) : (
              <>
                stop {formatearNumero(antes.stop, antes.decimales, false)} {antes.unidad} · obj. {formatearNumero(antes.objetivo, antes.decimales, false)} {antes.unidad} ({T.ejercicio.ambosLados})
              </>
            )}
            {" · "}{T.ejercicio.ratio(antes.ratio)}
          </p>
        </div>
      </div>
    </header>
  );
}

export function Ejercicio() {
  const { motor, estado } = useMotor();
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  const { preferencias, cambiar } = usePreferencias();
  const avisar = useAvisar();
  const reducir = useSinAnimarResultado();
  const [saltar, setSaltar] = useState(0);
  const [animados, setAnimados] = useState<ReadonlySet<string>>(new Set());
  const [quitados, setQuitados] = useState<{ setup: string; claves: string[] }>({ setup: "", claves: [] });

  const s = estado.sesion;
  const id = motor.actual();
  const antes = id ? estado.antes[id] : undefined;
  const respuesta = id && s ? s.respuestas[id] : undefined;

  // Resultados que llegan tarde (tras un corte de red): aviso breve con su R.
  useEffect(() => motor.alLlegar((setup) => {
    const ses = motor.obtener().sesion;
    const r = ses?.respuestas[setup];
    if (!ses || !r?.resultado || setup === motor.actual()) return;
    const v = vistaResultado(ses.nivel, r.decision, r.resultado);
    avisar(T.ejercicio.llego(ses.ids.indexOf(setup) + 1, formatearR(v.r)), v.r > 0 ? "exito" : "neutro");
  }), [motor, avisar]);

  const indicadores = useMemo<IndicadorGrafico[]>(() => {
    if (!antes) return [];
    const quitadosAqui = quitados.setup === antes.id ? quitados.claves : [];
    const lista: IndicadorGrafico[] = [];
    const vistos = new Set<string>();
    for (const i of [...(ESTRATEGIAS[antes.estrategia as IdEstrategia]?.grafico ?? []), ...preferencias.indicadoresExtra]) {
      const clave = claveIndicador(i);
      if (vistos.has(clave) || quitadosAqui.includes(clave)) continue;
      vistos.add(clave);
      lista.push(i);
    }
    return lista;
  }, [antes, quitados, preferencias.indicadoresExtra]);

  const decidir = useCallback((d: Decision) => void motor.responder(d), [motor]);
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

  if (!estado.cargado) return <Cargando forma="ejercicio" etiqueta={T.ejercicio.cargando} />;
  if (estado.fase === "sin_sesion" || estado.fase === "creando") return <Navigate to="/entrenar" replace />;
  if (estado.fase === "terminada" || !s || !id) return <Navigate to="/sesion/resumen" replace />;
  if (!antes) {
    // Nunca una carga sin fin: con el límite diario no llegarán más setups hoy; sin conexión, se puede reintentar ya.
    if (estado.limiteDia) return <Vacio icono={CalendarClock} titulo={T.ejercicio.limiteDiaTitulo} texto={T.ejercicio.limiteDia} />;
    return estado.sinConexion
      ? <Vacio icono={WifiOff} titulo={T.ejercicio.sinConexionTitulo} texto={T.ejercicio.sinConexionTexto}
          accion={<Boton variante="tinta" onClick={() => motor.reanudar()}>{T.comun.reintentar}</Boton>} />
      : <Cargando forma="ejercicio" etiqueta={T.ejercicio.cargando} />;
  }

  const resultado = respuesta?.estado === "enviada" ? respuesta.resultado ?? null : null;
  const lado = resultado && respuesta ? ladoDelResultado(s.nivel, respuesta.decision, resultado) : null;
  const animar = !!resultado && !reducir && !animados.has(id);
  const ultimo = s.ids.slice(s.indice + 1).every((x) => s.saltados.includes(x));
  const botonSiguiente = <Boton variante="tinta" onClick={siguiente}>{ultimo ? T.resultado.verResumen : T.resultado.siguiente}</Boton>;

  function quitar(i: IndicadorGrafico) {
    const clave = claveIndicador(i);
    if (preferencias.indicadoresExtra.some((x) => claveIndicador(x) === clave)) {
      cambiar({ indicadoresExtra: preferencias.indicadoresExtra.filter((x) => claveIndicador(x) !== clave) });
    } else {
      setQuitados((q) => ({ setup: antes!.id, claves: [...(q.setup === antes!.id ? q.claves : []), clave] }));
    }
  }
  function anadir(i: IndicadorGrafico) {
    setQuitados((q) => ({ ...q, claves: q.claves.filter((c) => c !== claveIndicador(i)) }));
    if (!preferencias.indicadoresExtra.some((x) => claveIndicador(x) === claveIndicador(i))) cambiar({ indicadoresExtra: [...preferencias.indicadoresExtra, i] });
  }

  return (
    <section className="flex flex-col gap-4 py-4">
      <Cabecera antes={antes} nivel={s.nivel} posicion={s.indice + 1} total={s.ids.length} pendientes={estado.pendientes} zona={preferencias.zonaHoraria} />
      {estado.limiteDia && <p role="status" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.ejercicio.limiteDia}</p>}
      {estado.limiteInvitado && (
        <div role="status" className="flex flex-col gap-2 rounded-xl bg-hundido p-4 text-sm">
          <p className="font-bold">{T.candados.limiteTitulo}</p>
          <p className="text-tinta-2">{T.candados.limiteTexto}</p>
          <Boton variante="principal" className="self-start" onClick={() => abrir("crear")}>{T.invitado.crearCuenta}</Boton>
        </div>
      )}
      <MenuIndicadores activos={indicadores} onQuitar={quitar} onAnadir={anadir} bloqueado={cuenta.anonimo} />
      <PanelGraficos antes={antes} nivel={s.nivel} resultado={resultado} lado={lado} animar={animar} saltar={saltar} indicadores={indicadores}
        alTerminarAnimacion={() => setAnimados((a) => new Set(a).add(id))} />
      {resultado && respuesta && (
        <>
          <TarjetaResultado vista={vistaResultado(s.nivel, respuesta.decision, resultado)} explicacion={explicar(antes, resultado.direccion)} />
          <div className="flex flex-wrap gap-2">
            {animar && <Boton variante="fantasma" onClick={() => setSaltar((n) => n + 1)}>{T.resultado.saltar}</Boton>}
            {botonSiguiente}
          </div>
        </>
      )}
      {respuesta?.estado === "pendiente" && <div className="flex flex-col gap-3 rounded-xl bg-aviso-suave p-4 text-sm text-aviso">{T.resultado.pendiente}{botonSiguiente}</div>}
      {respuesta?.estado === "fallida" && <div className="flex flex-col gap-3 rounded-xl bg-hundido p-4 text-sm">{T.resultado.fallida}{botonSiguiente}</div>}
      <p className="cifras text-[11px] text-gris">{T.ejercicio.setup(id)}</p>
      {!respuesta && <BarraDecision nivel={s.nivel} onDecidir={decidir} />}
    </section>
  );
}
