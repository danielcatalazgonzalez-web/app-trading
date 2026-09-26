import { DIMENSIONES, type DecisionRevelada } from "@app/nucleo";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { Veredicto } from "../componentes/Veredicto";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { useRegistro } from "../cuenta/registro-contexto";
import { etiquetaValor } from "../examen/practicar";
import { cargarDecisiones } from "../progreso/almacen";
import { type Mapa, calcularMapa } from "../progreso/mapa";
import { T } from "../textos";

/** Progreso (spec del hito 5, §7): el veredicto con todo lo jugado y el mapa de tu ojo, calculados en la app. */
export function Progreso() {
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  if (cuenta.anonimo) {
    return (
      <section className="flex max-w-2xl flex-col gap-4 py-6">
        <h1 className="font-titular text-4xl">{T.progreso.titulo}</h1>
        <Vacio icono={Lock} titulo={T.invitado.crearCuenta} texto={T.progreso.invitado}
          accion={<Boton variante="principal" onClick={() => abrir("crear")}>{T.invitado.crearCuenta}</Boton>} />
      </section>
    );
  }
  return <ProgresoRegistrado usuarioId={cuenta.id} />;
}

function ProgresoRegistrado({ usuarioId }: { usuarioId: string }) {
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const [nivel, setNivel] = useState<1 | 2>(1);
  const [datos, setDatos] = useState<DecisionRevelada[] | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setDatos("cargando");
    cargarDecisiones(cliente, usuarioId).then((d) => vivo && setDatos(d)).catch(() => vivo && setDatos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, usuarioId, intento]);

  // El mapa se calcula en un worker (calcularMapa); solo vale el de estos datos y este nivel.
  const [calculado, setCalculado] = useState<{ datos: DecisionRevelada[]; nivel: 1 | 2; mapa: Mapa } | null>(null);
  useEffect(() => {
    if (!Array.isArray(datos)) return;
    const control = new AbortController();
    calcularMapa(datos, nivel, { signal: control.signal }).then((mapa) => setCalculado({ datos, nivel, mapa }), () => {});
    return () => control.abort();
  }, [datos, nivel]);

  if (datos === "cargando") return <Cargando etiqueta={T.progreso.cargando} />;
  if (datos === "error") return <ErrorVista mensaje={T.progreso.error} onReintentar={() => setIntento((i) => i + 1)} />;
  const mapa = calculado?.datos === datos && calculado.nivel === nivel ? calculado.mapa : null;
  const nombres = catalogo.estado === "listo" ? Object.fromEntries(catalogo.resumen.activos.map((a) => [a.id, a.nombre])) : {};

  return (
    <section className="flex max-w-2xl flex-col gap-6 py-6">
      <h1 className="font-titular text-4xl">{T.progreso.titulo}</h1>
      <ControlSegmentado etiqueta={T.entrenar.nivel} id="nivel-progreso" valor={String(nivel) as "1" | "2"} onCambiar={(v) => setNivel(v === "2" ? 2 : 1)}
        opciones={[{ valor: "1", etiqueta: "Nivel 1", detalle: T.entrenar.nivel1 }, { valor: "2", etiqueta: "Nivel 2", detalle: T.entrenar.nivel2 }]} />
      {mapa ? <MapaDelOjo mapa={mapa} nombres={nombres} /> : <Cargando etiqueta={T.progreso.calculando} />}
    </section>
  );
}

function MapaDelOjo({ mapa, nombres }: { mapa: Mapa; nombres: Record<string, string> }) {
  return (
    <>
      <section aria-labelledby="global" className="flex flex-col gap-2 rounded-2xl border border-linea bg-papel p-5">
        <h2 id="global" className="etiqueta">{T.progreso.global}</h2>
        <p className="cifras text-sm text-gris">{T.progreso.decisiones(mapa.global.n)}</p>
        <Veredicto veredicto={mapa.global} />
      </section>
      <div className="flex flex-col gap-2">
        <h2 className="etiqueta">{T.progreso.mapa}</h2>
        <p className="text-xs text-gris">{T.progreso.explicacion}</p>
      </div>
      {DIMENSIONES.map((dimension) => {
        const celdas = mapa.celdas.filter((c) => c.dimension === dimension);
        if (celdas.length === 0) return null;
        return (
          <section key={dimension} aria-labelledby={`dim-${dimension}`} className="flex flex-col gap-2">
            <h3 id={`dim-${dimension}`} className="font-titular text-2xl leading-none">{T.dimensiones[dimension]}</h3>
            <ul className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
              {celdas.map((c) => (
                <li key={c.valor} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <span className="flex flex-col">
                    <span className="font-bold">{etiquetaValor(dimension, c.valor, nombres)}</span>
                    <span className="cifras text-xs text-gris">{T.progreso.decisiones(c.decisiones)}</span>
                  </span>
                  {c.veredicto ? <Veredicto veredicto={c.veredicto} tamano="pequeno" /> : <span className="text-sm text-gris">{T.progreso.faltan(c.faltan)}</span>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
