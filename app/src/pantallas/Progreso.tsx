import { DIMENSIONES, type DecisionRevelada, UMBRALES_MAPA } from "@app/nucleo";
import { useEffect, useState } from "react";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { Veredicto } from "../componentes/Veredicto";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { etiquetaValor } from "../examen/practicar";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { cargarDecisiones } from "../progreso/almacen";
import { type Mapa, calcularMapa } from "../progreso/mapa";
import { T } from "../textos";

/** Progreso (spec del hito 5, §7): el veredicto con todo lo jugado y el mapa de tu ojo, calculados en la app. */
export function Progreso() {
  const { estado: cuenta } = useCuenta();
  if (cuenta.anonimo) {
    return (
      <section className="pagina flex flex-col gap-4 py-6">
        <h1 className="font-titular text-4xl">{T.progreso.titulo}</h1>
        <BloqueoInvitado texto={T.progreso.invitado} motivo={T.perfil.motivoProgreso} />
      </section>
    );
  }
  return <ProgresoRegistrado usuarioId={cuenta.id} />;
}

function ProgresoRegistrado({ usuarioId }: { usuarioId: string }) {
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const [elegido, setElegido] = useState<1 | 2 | null>(null);
  const [datos, setDatos] = useState<DecisionRevelada[] | "cargando" | "error">("cargando");
  // Prueba en el navegador del 2026-12-07, punto 12: abre en el nivel más jugado (empate: el 1) hasta que el usuario elige.
  const nivel: 1 | 2 = elegido ?? (Array.isArray(datos) && datos.filter((d) => d.nivel === 2).length > datos.filter((d) => d.nivel === 1).length ? 2 : 1);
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
    <section className="pagina flex flex-col gap-6 py-6">
      <h1 className="font-titular text-4xl">{T.progreso.titulo}</h1>
      <ControlSegmentado etiqueta={T.entrenar.nivel} id="nivel-progreso" valor={String(nivel) as "1" | "2"} onCambiar={(v) => setElegido(v === "2" ? 2 : 1)}
        opciones={[{ valor: "1", etiqueta: "Nivel 1", detalle: T.entrenar.nivel1 }, { valor: "2", etiqueta: "Nivel 2", detalle: T.entrenar.nivel2 }]} />
      {mapa ? <MapaDelOjo mapa={mapa} nombres={nombres} /> : <Cargando etiqueta={T.progreso.calculando} />}
    </section>
  );
}

function MapaDelOjo({ mapa, nombres }: { mapa: Mapa; nombres: Record<string, string> }) {
  // Sin ningún veredicto, 25 filas de «Faltan N» no dicen nada: una línea y las categorías plegadas.
  const sinVeredictos = !mapa.celdas.some((c) => c.veredicto);
  const masTiene = Math.max(0, ...mapa.celdas.map((c) => c.decisiones));
  const listas = DIMENSIONES.map((dimension) => {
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
                <span className="text-xs text-gris">{T.progreso.decisiones(c.decisiones)}</span>
              </span>
              {c.veredicto ? <Veredicto veredicto={c.veredicto} tamano="pequeno" /> : <span className="text-sm text-gris">{T.progreso.faltan(c.faltan)}</span>}
            </li>
          ))}
        </ul>
      </section>
    );
  });
  return (
    <>
      <section aria-labelledby="global" className="flex flex-col gap-2 rounded-2xl border border-linea bg-papel p-5">
        <h2 id="global" className="etiqueta">{T.progreso.global}</h2>
        <p className="text-sm text-gris">{T.progreso.decisiones(mapa.global.n)}</p>
        <Veredicto veredicto={mapa.global} />
      </section>
      <div className="flex flex-col gap-2">
        <h2 className="etiqueta">{T.progreso.mapa}</h2>
        {sinVeredictos
          ? <p className="text-sm text-gris">{T.progreso.sinVeredictos(UMBRALES_MAPA.minDecisiones, masTiene)}</p>
          : <p className="text-xs text-gris">{T.progreso.explicacion}</p>}
      </div>
      {sinVeredictos
        ? mapa.celdas.length > 0 && (
          <details className="text-sm text-tinta-2">
            <summary className="cursor-pointer font-bold text-tinta">{T.progreso.verCategorias}</summary>
            <div className="mt-4 flex flex-col gap-6">{listas}</div>
          </details>
        )
        : listas}
    </>
  );
}
