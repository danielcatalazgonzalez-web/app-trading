import { DIFICULTADES, ESTILOS, SESIONES, TENDENCIAS, VOLATILIDADES, contarSetups } from "@app/nucleo";
import { FilterX } from "lucide-react";
import { type ComponentPropsWithRef, type ReactElement, type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import { aFiltrosSesion, resumirValores, sesionPuedeSalirCorta } from "../catalogo/filtros";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { Chip, Etiqueta } from "../componentes/Chip";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Descargo } from "../componentes/Descargo";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { PanelDesplegable } from "../componentes/PanelDesplegable";
import { usePreferencias } from "../contexto/Preferencias";
import { type FiltrosElegidos, OPCIONES_INDICADOR } from "../preferencias";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";
import { PanelActivos } from "./PanelActivos";

type Panel = "activos" | "estilo" | "indicadores" | "mas";
const alternar = <V extends string>(lista: V[], v: V): V[] => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

function Grupo<V extends string>({ titulo, valores, elegidos, etiquetas, onCambiar }: {
  titulo?: string; valores: readonly V[]; elegidos: V[]; etiquetas: Record<string, string>; onCambiar: (v: V[]) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      {titulo && <h3 className="text-sm font-bold">{titulo}</h3>}
      <div className="flex flex-wrap gap-2">
        {valores.map((v) => <Chip key={v} activo={elegidos.includes(v)} onClick={() => onCambiar(alternar(elegidos, v))}>{etiquetas[v] ?? v}</Chip>)}
      </div>
    </section>
  );
}

/** Fila plegada de un filtro. Reenvía las props del disparador del panel (Radix `asChild`: clic, ref y aria). */
function Fila({ titulo, resumen, ...resto }: { titulo: string; resumen: string } & ComponentPropsWithRef<"button">): ReactElement {
  return (
    <button type="button" {...resto} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-hundido">
      <span className="text-gris">{titulo}</span>
      <span className="truncate font-semibold">{resumen} ›</span>
    </button>
  );
}

export function Entrenar() {
  const { preferencias, cambiar } = usePreferencias();
  const { motor, estado } = useMotor();
  const navegar = useNavigate();
  const catalogo = useResumenCatalogo();
  const [abierto, setAbierto] = useState<Panel | null>(null);

  if (catalogo.estado === "cargando") return <Cargando etiqueta={T.entrenar.cargandoCatalogo} />;
  if (catalogo.estado === "error") return <ErrorVista mensaje={T.entrenar.errorCatalogo} onReintentar={catalogo.reintentar} />;

  const { resumen } = catalogo;
  const f = preferencias.filtros;
  const cambiarFiltros = (cambios: Partial<FiltrosElegidos>) => cambiar({ filtros: { ...f, ...cambios } });
  const filtrosSesion = aFiltrosSesion(f);
  const n = contarSetups(resumen, filtrosSesion);
  const nombres = Object.fromEntries(resumen.activos.map((a) => [a.id, a.nombre]));
  const masElegidos = f.dificultades.length + f.tendencias.length + f.volatilidades.length + f.sesiones.length;
  const error = estado.errorCreacion;
  const panel = (id: Panel, titulo: string, disparador: ReactElement, contenido: ReactNode) => (
    <PanelDesplegable titulo={titulo} abierto={abierto === id} onCambiar={(v) => setAbierto(v ? id : null)} disparador={disparador}>
      {contenido}
    </PanelDesplegable>
  );

  async function empezar() {
    if (await motor.empezar({ nivel: preferencias.nivel, tamano: preferencias.tamano, filtros: filtrosSesion })) navegar("/sesion");
  }

  return (
    <section className="flex max-w-xl flex-col gap-5 py-6">
      <h1 className="font-titular text-2xl font-bold">{T.entrenar.titulo}</h1>

      <ControlSegmentado etiqueta={T.entrenar.nivel} id="nivel" valor={String(preferencias.nivel) as "1" | "2"}
        onCambiar={(v) => cambiar({ nivel: v === "2" ? 2 : 1 })}
        opciones={[{ valor: "1", etiqueta: T.entrenar.nivel1, detalle: T.entrenar.nivel1Detalle }, { valor: "2", etiqueta: T.entrenar.nivel2, detalle: T.entrenar.nivel2Detalle }]} />

      <div className="flex flex-col gap-2">
        <p className="text-xs text-gris">{T.entrenar.tamano}</p>
        <ControlSegmentado etiqueta={T.entrenar.tamano} id="tamano" valor={String(preferencias.tamano) as "10" | "20" | "50"}
          onCambiar={(v) => cambiar({ tamano: Number(v) as 10 | 20 | 50 })}
          opciones={[{ valor: "10", etiqueta: "10" }, { valor: "20", etiqueta: "20" }, { valor: "50", etiqueta: "50" }]} />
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
              <button type="button" aria-label={T.filtros.anadirActivo} className="rounded-full border border-dashed border-oro px-2.5 py-0.5 text-sm font-bold text-oro-texto">+</button>,
              <PanelActivos activos={resumen.activos} elegidos={f.activos} onCambiar={(activos) => cambiarFiltros({ activos })} />)}
          </div>
        </div>
        {panel("estilo", T.filtros.estilo, <Fila titulo={T.filtros.estilo} resumen={resumirValores(f.estilos, T.filtros.estilos, T.filtros.todos)} />,
          <Grupo valores={ESTILOS} elegidos={f.estilos} etiquetas={T.filtros.estilos} onCambiar={(estilos) => cambiarFiltros({ estilos })} />)}
        {panel("indicadores", T.filtros.indicadores, <Fila titulo={T.filtros.indicadores} resumen={resumirValores(f.indicadores, T.filtros.opcionesIndicador, T.filtros.todos)} />,
          <Grupo valores={OPCIONES_INDICADOR} elegidos={f.indicadores} etiquetas={T.filtros.opcionesIndicador} onCambiar={(indicadores) => cambiarFiltros({ indicadores })} />)}
        {panel("mas", T.filtros.mas, <Fila titulo={T.filtros.mas} resumen={masElegidos ? T.filtros.elegidos(masElegidos) : T.filtros.ninguno} />,
          <div className="flex flex-col gap-4">
            <Grupo titulo={T.filtros.dificultad} valores={DIFICULTADES} elegidos={f.dificultades} etiquetas={T.filtros.dificultades} onCambiar={(dificultades) => cambiarFiltros({ dificultades })} />
            <Grupo titulo={T.filtros.tendencia} valores={TENDENCIAS} elegidos={f.tendencias} etiquetas={T.filtros.tendencias} onCambiar={(tendencias) => cambiarFiltros({ tendencias })} />
            <Grupo titulo={T.filtros.volatilidad} valores={VOLATILIDADES} elegidos={f.volatilidades} etiquetas={T.filtros.volatilidades} onCambiar={(volatilidades) => cambiarFiltros({ volatilidades })} />
            <Grupo titulo={T.filtros.sesion} valores={SESIONES} elegidos={f.sesiones} etiquetas={T.filtros.sesiones} onCambiar={(sesiones) => cambiarFiltros({ sesiones })} />
          </div>)}
      </div>

      <p aria-live="polite" className="text-center text-sm text-gris">
        {n > 0 ? T.entrenar.contador(n) : T.entrenar.ninguno}
        {sesionPuedeSalirCorta(n, resumen.total, preferencias.tamano) && <span className="block">{T.entrenar.corta}</span>}
      </p>

      {error?.codigo === "sin_setups" && <Vacio icono={FilterX} titulo={T.entrenar.sinSetupsTitulo} texto={T.entrenar.sinSetupsTexto} />}
      {error?.codigo === "limite_sesiones" && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.entrenar.limiteSesiones(Math.max(1, Math.ceil((error.reintentarEn ?? 60) / 60)))}</p>}
      {error && error.codigo !== "sin_setups" && error.codigo !== "limite_sesiones" && <p role="alert" className="rounded-lg bg-baja-suave p-3 text-sm text-baja">{T.entrenar.errorCrear}</p>}
      {estado.fase === "en_curso" && <p className="text-xs text-gris">{T.entrenar.aMedias}</p>}

      {n > 0 && (
        <Boton variante="principal" onClick={empezar} aria-busy={estado.fase === "creando"} disabled={estado.fase === "creando"}>
          {estado.fase === "creando" ? T.entrenar.creando : T.entrenar.empezar(preferencias.tamano)}
        </Boton>
      )}
      <Descargo />
    </section>
  );
}
