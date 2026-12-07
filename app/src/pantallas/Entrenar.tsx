import { DIFICULTADES, ESTILOS, SESIONES, TENDENCIAS, VOLATILIDADES, contarSetups } from "@app/nucleo";
import { FilterX, Lock } from "lucide-react";
import { type ComponentPropsWithRef, type ReactElement, type ReactNode, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { aFiltrosSesion, resumirValores, sesionPuedeSalirCorta } from "../catalogo/filtros";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { Chip, Etiqueta } from "../componentes/Chip";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Descargo } from "../componentes/Descargo";
import { Candado, IconoCandado } from "../componentes/Candado";
import { ErrorVista, Vacio } from "../componentes/Estados";
import { PanelDesplegable } from "../componentes/PanelDesplegable";
import { usePreferencias } from "../contexto/Preferencias";
import { useCuenta } from "../cuenta/Cuenta";
import { TAMANO_INVITADO, limitarFiltrosInvitado, quedanInvitado, unaOpcion } from "../cuenta/invitado";
import { useRegistro } from "../cuenta/registro-contexto";
import { type FiltrosElegidos, OPCIONES_INDICADOR, TAMANOS_SESION, type TamanoSesion } from "../preferencias";
import { MAX_SESIONES, NIVEL_EXAMEN, TAMANO_EXAMEN } from "../sesion/motor";
import { sesionesAMedias } from "../sesion/nombre";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";
import { PanelActivos } from "./PanelActivos";

type Panel = "activos" | "estilo" | "indicadores" | "mas";
const alternar = <V extends string>(lista: V[], v: V): V[] => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

function Grupo<V extends string>({ titulo, valores, elegidos, etiquetas, onCambiar, bloqueados = {} }: {
  titulo?: string; valores: readonly V[]; elegidos: V[]; etiquetas: Record<string, string>; onCambiar: (v: V[]) => void;
  bloqueados?: Partial<Record<V, string>>;   // valor → motivo del candado (invitado)
}) {
  return (
    <section className="flex flex-col gap-2">
      {titulo && <h3 className="text-sm font-bold">{titulo}</h3>}
      <div className="flex flex-wrap gap-2">
        {valores.map((v) => {
          const motivo = bloqueados[v];
          const chip = (
            <Chip key={v} activo={!motivo && elegidos.includes(v)} onClick={() => onCambiar(alternar(elegidos, v))}>
              <span className="flex items-center gap-1">{etiquetas[v] ?? v}{motivo && <IconoCandado />}</span>
            </Chip>
          );
          return motivo ? <Candado key={v} motivo={motivo}>{chip}</Candado> : chip;
        })}
      </div>
    </section>
  );
}

/** Fila plegada de un filtro. Reenvía las props del disparador del panel (Radix `asChild`: clic, ref y aria). */
function Fila({ titulo, resumen, candado, ...resto }: { titulo: string; resumen: string; candado?: boolean } & ComponentPropsWithRef<"button">): ReactElement {
  return (
    <button type="button" {...resto} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-hundido">
      <span className="flex items-center gap-1 text-gris">{titulo}{candado && <IconoCandado />}</span>
      <span className="truncate font-semibold">{resumen} ›</span>
    </button>
  );
}

export function Entrenar() {
  const { preferencias, cambiar } = usePreferencias();
  const { motor, estado } = useMotor();
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  const invitado = cuenta.anonimo;
  const quedan = quedanInvitado(cuenta.respondidos);
  const navegar = useNavigate();
  const catalogo = useResumenCatalogo();
  const [abierto, setAbierto] = useState<Panel | null>(null);
  // El modo no se guarda (arreglo 6): guardado, tras «Haz un examen» Entrenar abría siempre en Examen y un toque sin leer
  // empezaba un examen que puntúa. Abre en Entrenamiento, salvo si llega con el estado de ruta { modo: "examen" }.
  const { pathname, state } = useLocation();
  const pideExamen = (state as { modo?: unknown } | null)?.modo === "examen";
  const [modoElegido, setModoElegido] = useState<"entrenamiento" | "examen">(pideExamen ? "examen" : "entrenamiento");
  // y solo esa vez: se quita del historial, así que volver atrás a esta entrada (desde la revisión del examen) o recargar
  // abren en Entrenamiento. Lo que se ve no cambia: la pantalla no se vuelve a montar y el modo ya es suyo.
  useEffect(() => {
    if (pideExamen) navegar(pathname, { replace: true, state: null });
  }, [pideExamen, navegar, pathname]);

  if (catalogo.estado === "error") return <ErrorVista mensaje={T.entrenar.errorCatalogo} onReintentar={catalogo.reintentar} />;
  // Mientras llega el catálogo (solo sirve para contar setups y nombrar activos), la pantalla ya se ve y solo el contador
  // espera: «Cargando el catálogo» era lo único que se pintaba al abrir (brief de calidad, LCP en el móvil).
  const resumen = catalogo.estado === "listo" ? catalogo.resumen : null;
  // El invitado ve y usa los filtros recortados (una opción por filtro básico), aunque haya otros guardados.
  const f = invitado ? limitarFiltrosInvitado(preferencias.filtros) : preferencias.filtros;
  const cambiarFiltros = (cambios: Partial<FiltrosElegidos>) => cambiar({ filtros: { ...f, ...cambios } });
  const unaSiInvitado = <V extends string>(nuevo: V[], viejo: V[]) => (invitado ? unaOpcion(nuevo, viejo) : nuevo);
  const nivel = invitado ? 1 : preferencias.nivel;
  const modo = invitado ? "entrenamiento" : modoElegido;
  // el invitado juega de 10 en 10 (20 y 50 llevan candado), o lo que le quede si son menos
  const tamanoElegido = invitado ? TAMANO_INVITADO : preferencias.tamano;
  const tamano = invitado ? Math.min(TAMANO_INVITADO, quedan) : preferencias.tamano;
  const sinPrueba = invitado && (quedan === 0 || estado.limiteInvitado || estado.errorCreacion?.error.codigo === "limite_invitado");
  const filtrosSesion = aFiltrosSesion(f);
  const n = resumen ? contarSetups(resumen, filtrosSesion) : null;
  // con activos elegidos la API recorre solo esos (spec del hito 10, §8 bis): el aviso se calcula sobre ellos
  const totalElegidos = !resumen ? 0 : filtrosSesion.activos?.length ? contarSetups(resumen, { activos: filtrosSesion.activos }) : resumen.total;
  const nombres: Record<string, string> = resumen ? Object.fromEntries(resumen.activos.map((a) => [a.id, a.nombre])) : {};
  const masElegidos = f.dificultades.length + f.tendencias.length + f.volatilidades.length + f.sesiones.length;
  // el error del último «empezar», solo en el modo que lo dio: el motor lo guarda hasta crear otra sesión, y uno del examen
  // salía bajo Entrenamiento al volver (que abre en él desde el arreglo 6) o al cambiar de modo (revisión final)
  const error = estado.errorCreacion?.tipo === modo ? estado.errorCreacion.error : null;
  const abiertas = sesionesAMedias(estado.sesion, estado.aparcadas).length;
  const panel = (id: Panel, titulo: string, disparador: ReactElement, contenido: ReactNode) => (
    <PanelDesplegable titulo={titulo} abierto={abierto === id} onCambiar={(v) => setAbierto(v ? id : null)} disparador={disparador}>
      {contenido}
    </PanelDesplegable>
  );

  // Sin setups de prueba no queda nada que configurar: solo el aviso, arriba, para que en el móvil se vea sin bajar.
  if (sinPrueba) {
    return (
      <section className="pagina flex flex-col gap-5 py-6">
        <h1 className="font-titular text-4xl">{T.entrenar.titulo}</h1>
        <Vacio icono={Lock} titulo={T.candados.limiteTitulo} texto={T.candados.limiteTexto}
          accion={<Boton variante="principal" onClick={() => abrir("crear")}>{T.invitado.crearCuenta}</Boton>} />
        <Descargo />
      </section>
    );
  }

  async function empezar() {
    const creada = modo === "examen" ? motor.empezar({ tipo: "examen" }) : motor.empezar({ tipo: "entrenamiento", nivel, tamano, filtros: filtrosSesion });
    if (await creada) navegar("/sesion");
  }

  return (
    <section className="pagina flex flex-col gap-5 py-6">
      <h1 className="font-titular text-4xl">{T.entrenar.titulo}</h1>

      {invitado && <p className="text-sm text-tinta-2">{T.invitado.quedan(quedan)}</p>}

      <ControlSegmentado etiqueta={T.examen.modo} id="modo" valor={modo} onCambiar={setModoElegido}
        opciones={[{ valor: "entrenamiento", etiqueta: T.examen.entrenamiento, detalle: T.examen.entrenamientoDetalle },
          { valor: "examen", etiqueta: T.examen.examen, detalle: T.examen.examenDetalle, bloqueada: invitado ? T.candados.examen : undefined }]} />

      {/* El examen no elige nada: es igual para todos (spec del 2026-10-29, §4.3). */}
      {modo === "examen" ? (
        <section aria-labelledby="reglas-examen" className="flex flex-col gap-1 rounded-xl border border-linea bg-papel px-4 py-3">
          <h2 id="reglas-examen" className="text-sm font-bold">{T.examen.reglasTitulo}</h2>
          <p className="text-sm">{T.examen.reglas(TAMANO_EXAMEN, NIVEL_EXAMEN)}</p>
          <p className="text-sm text-gris">{T.examen.reglasRango}</p>
          <p className="text-sm text-gris">{T.examen.reglasTerminar}</p>
        </section>
      ) : (
        <>
          <ControlSegmentado etiqueta={T.entrenar.nivel} id="nivel" valor={String(nivel) as "1" | "2"}
            onCambiar={(v) => cambiar({ nivel: v === "2" ? 2 : 1 })}
            opciones={[{ valor: "1", etiqueta: T.entrenar.nivel1, detalle: T.entrenar.nivel1Detalle },
              { valor: "2", etiqueta: T.entrenar.nivel2, detalle: T.entrenar.nivel2Detalle, bloqueada: invitado ? T.candados.nivel2 : undefined }]} />

          <div className="flex flex-col gap-2">
            <p className="text-xs text-gris">{T.entrenar.tamano}</p>
            <ControlSegmentado etiqueta={T.entrenar.tamano} id="tamano" valor={String(tamanoElegido)}
              onCambiar={(v) => cambiar({ tamano: Number(v) as TamanoSesion })}
              opciones={TAMANOS_SESION.map((n) => ({ valor: String(n), etiqueta: String(n),
                bloqueada: invitado && n > TAMANO_INVITADO ? T.candados.tamano : undefined }))} />
          </div>

          <div className="divide-y divide-linea rounded-xl border border-linea bg-papel">
            <div className="flex flex-col gap-2 px-4 py-3">
              <p className="text-sm text-gris">{T.filtros.activos}</p>
              <div className="flex flex-wrap items-center gap-2">
                {f.activos.length === 0 && <span className="text-sm font-semibold">{T.filtros.todos}</span>}
                {f.activos.map((id) => (
                  <Etiqueta key={id} onQuitar={() => cambiarFiltros({ activos: f.activos.filter((x) => x !== id) })} textoQuitar={T.filtros.quitar(nombres[id] ?? id)}>
                    {nombres[id] ?? id}
                  </Etiqueta>
                ))}
                {panel("activos", T.filtros.activos,
                  <button type="button" aria-label={T.filtros.anadirActivo} disabled={!resumen} className="rounded-full border border-dashed border-linea-fuerte px-2.5 py-0.5 text-sm font-bold text-tinta-2 hover:border-tinta hover:text-tinta disabled:opacity-50">+</button>,
                  <PanelActivos activos={resumen?.activos ?? []} elegidos={f.activos} onCambiar={(activos) => cambiarFiltros({ activos: unaSiInvitado(activos, f.activos) })} />)}
              </div>
            </div>
            {panel("estilo", T.filtros.estilo, <Fila titulo={T.filtros.estilo} resumen={resumirValores(f.estilos, T.filtros.estilos, T.filtros.todos)} />,
              <Grupo valores={ESTILOS} elegidos={f.estilos} etiquetas={T.filtros.estilos} onCambiar={(estilos) => cambiarFiltros({ estilos: unaSiInvitado(estilos, f.estilos) })} />)}
            {invitado
              ? <Candado motivo={T.candados.indicadores}><Fila titulo={T.filtros.indicadores} resumen={T.filtros.todos} candado /></Candado>
              : panel("indicadores", T.filtros.indicadores, <Fila titulo={T.filtros.indicadores} resumen={resumirValores(f.indicadores, T.filtros.opcionesIndicador, T.filtros.todos)} />,
                <Grupo valores={OPCIONES_INDICADOR} elegidos={f.indicadores} etiquetas={T.filtros.opcionesIndicador} onCambiar={(indicadores) => cambiarFiltros({ indicadores })} />)}
            {panel("mas", T.filtros.mas, <Fila titulo={T.filtros.mas} resumen={masElegidos ? T.filtros.elegidos(masElegidos) : T.filtros.ninguno} />,
              invitado ? (
                <div className="flex flex-col gap-4">
                  <Grupo titulo={T.filtros.dificultad} valores={DIFICULTADES} elegidos={f.dificultades} etiquetas={T.filtros.dificultades}
                    bloqueados={{ dificil: T.candados.dificil }} onCambiar={(dificultades) => cambiarFiltros({ dificultades: unaOpcion(dificultades, f.dificultades) })} />
                  <Candado motivo={T.candados.avanzados}>
                    <Fila titulo={T.candados.avanzadosTitulo} resumen={T.filtros.ninguno} candado />
                  </Candado>
                </div>
              ) : (
              <div className="flex flex-col gap-4">
                <Grupo titulo={T.filtros.dificultad} valores={DIFICULTADES} elegidos={f.dificultades} etiquetas={T.filtros.dificultades} onCambiar={(dificultades) => cambiarFiltros({ dificultades })} />
                <Grupo titulo={T.filtros.tendencia} valores={TENDENCIAS} elegidos={f.tendencias} etiquetas={T.filtros.tendencias} onCambiar={(tendencias) => cambiarFiltros({ tendencias })} />
                <Grupo titulo={T.filtros.volatilidad} valores={VOLATILIDADES} elegidos={f.volatilidades} etiquetas={T.filtros.volatilidades} onCambiar={(volatilidades) => cambiarFiltros({ volatilidades })} />
                <Grupo titulo={T.filtros.sesion} valores={SESIONES} elegidos={f.sesiones} etiquetas={T.filtros.sesiones} onCambiar={(sesiones) => cambiarFiltros({ sesiones })} />
              </div>
              ))}
          </div>

          <p aria-live="polite" className="text-center text-sm text-gris">
            {n === null ? T.entrenar.cargandoCatalogo : n > 0 ? T.entrenar.contador(n) : T.entrenar.ninguno}
            {n !== null && sesionPuedeSalirCorta(n, totalElegidos, preferencias.tamano) && <span className="block">{T.entrenar.corta}</span>}
          </p>
        </>
      )}

      {error?.codigo === "sin_setups" && (modo === "examen"
        ? <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.examen.sinSetups}</p>
        : <Vacio icono={FilterX} titulo={T.entrenar.sinSetupsTitulo} texto={T.entrenar.sinSetupsTexto} />)}
      {error?.codigo === "examen_abierto" && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.examen.abierto}</p>}
      {error?.codigo === "limite_sesiones" && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.entrenar.limiteSesiones(Math.max(1, Math.ceil((error.reintentarEn ?? 60) / 60)))}</p>}
      {error && !["sin_setups", "limite_sesiones", "examen_abierto", "limite_invitado"].includes(error.codigo) && <p role="alert" className="rounded-lg bg-baja-suave p-3 text-sm text-baja">{T.entrenar.errorCrear}</p>}
      {abiertas > 0 && modo === "entrenamiento" && (
        <p className="text-xs text-gris">{abiertas >= MAX_SESIONES ? T.entrenar.demasiadas(abiertas) : T.entrenar.aMedias(abiertas)}</p>
      )}

      {/* sin catálogo aún, ya en su sitio (no empuja lo de abajo al llegar) pero sin poder pulsarse */}
      {(modo === "examen" || n === null || n > 0) && (
        <Boton variante="principal" onClick={empezar} aria-busy={estado.fase === "creando"}
          disabled={estado.fase === "creando" || (modo === "entrenamiento" && (n === null || abiertas >= MAX_SESIONES))}>
          {estado.fase === "creando" ? T.entrenar.creando : modo === "examen" ? T.examen.empezar(TAMANO_EXAMEN) : T.entrenar.empezar(tamano)}
        </Boton>
      )}
      <Descargo />
    </section>
  );
}
