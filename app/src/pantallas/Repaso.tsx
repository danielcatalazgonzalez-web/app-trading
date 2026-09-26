import { ESTRATEGIAS, type IdEstrategia, type SetupAntes } from "@app/nucleo";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import type { Decision, ResultadoSetup, RevisionConPosicion } from "../api/tipos";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { useSinAnimarResultado } from "../contexto/Preferencias";
import { useCliente } from "../cuenta/Cuenta";
import { explicar } from "../explicacion";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { ladoDelResultado, vistaResultado } from "../resultado";
import { T } from "../textos";

interface Datos { rev: RevisionConPosicion; antes: SetupAntes; resultado: ResultadoSetup }

/** Un setup del examen, en modo lectura: sus gráficos con el «después» animado, el resultado y la explicación. */
export function Repaso() {
  const { id = "", setup = "" } = useParams();
  const cliente = useCliente();
  const sinAnimar = useSinAnimarResultado();
  const [datos, setDatos] = useState<Datos | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setDatos("cargando");
    Promise.all([cliente.revision(id), cliente.antes(id, setup), cliente.resultado(id, setup)])
      .then(([rev, antes, resultado]) => vivo && setDatos({ rev, antes, resultado }))
      .catch(() => vivo && setDatos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, id, setup, intento]);

  if (datos === "cargando") return <Cargando forma="ejercicio" etiqueta={T.repaso.cargando} />;
  if (datos === "error") return <ErrorVista mensaje={T.repaso.error} onReintentar={() => setIntento((i) => i + 1)} />;
  const { rev, antes, resultado } = datos;
  const decision = (rev.setups.find((s) => s.setup === setup)?.decision ?? "dudo") as Decision;
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia];
  return (
    <section className="flex flex-col gap-4 py-4">
      <p className="text-sm text-gris">
        {antes.nombre} · {estrategia?.nombre ?? antes.estrategia} · {T.decisiones[decision] ?? decision}
      </p>
      <PanelGraficos antes={antes} nivel={rev.nivel} resultado={resultado} lado={ladoDelResultado(rev.nivel, decision, resultado)}
        animar={!sinAnimar} saltar={0} indicadores={estrategia?.grafico ?? []} />
      <TarjetaResultado vista={vistaResultado(rev.nivel, decision, resultado)} explicacion={explicar(antes, resultado.direccion)} />
    </section>
  );
}
