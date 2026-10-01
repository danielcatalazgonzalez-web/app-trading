import { ESTRATEGIAS, type IdEstrategia, type RevisionExamen, type SetupAntes } from "@app/nucleo";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import type { Decision, Nivel, ResultadoSetup } from "../api/tipos";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { TarjetaResultado } from "../componentes/TarjetaResultado";
import { useSinAnimarResultado } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { explicar } from "../explicacion";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { aResultadoSetup } from "../fondeo/resultado";
import { PanelGraficos } from "../graficos/PanelGraficos";
import { ladoDelResultado, vistaResultado } from "../resultado";
import { T } from "../textos";

interface Datos { nivel: Nivel; setups: RevisionExamen["setups"]; antes: SetupAntes; resultado: ResultadoSetup }

/**
 * Un setup del examen o del reto de fondeo, en modo lectura: sus gráficos con el «después» animado, el resultado y la
 * explicación. En el reto, el «después» llega recortado y solo con el lado de la estrategia (nivel 1).
 */
export function Repaso({ de = "examen" }: { de?: "examen" | "fondeo" }) {
  const { id = "", setup = "" } = useParams();
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const bloqueado = de === "fondeo" && cuenta.anonimo;   // el reto es solo para registrados
  const sinAnimar = useSinAnimarResultado();
  const [datos, setDatos] = useState<Datos | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (bloqueado) return;
    let vivo = true;
    setDatos("cargando");
    const cargar: Promise<Datos> = de === "fondeo"
      ? Promise.all([cliente.finalReto(id), cliente.antes(id, setup), cliente.resultadoReto(id, setup)])
        .then(([final, antes, resultado]) => ({ nivel: 1, setups: final.revision.setups, antes, resultado: aResultadoSetup(resultado) }))
      : Promise.all([cliente.revision(id), cliente.antes(id, setup), cliente.resultado(id, setup)])
        .then(([rev, antes, resultado]) => ({ nivel: rev.nivel, setups: rev.setups, antes, resultado }));
    cargar.then((d) => vivo && setDatos(d)).catch(() => vivo && setDatos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, bloqueado, de, id, setup, intento]);

  if (bloqueado) return <section className="flex max-w-2xl flex-col gap-6 py-6"><BloqueoInvitado /></section>;

  if (datos === "cargando") return <Cargando forma="ejercicio" etiqueta={T.repaso.cargando} />;
  if (datos === "error") return <ErrorVista mensaje={T.repaso.error} onReintentar={() => setIntento((i) => i + 1)} />;
  const { nivel, setups, antes, resultado } = datos;
  const decision = (setups.find((s) => s.setup === setup)?.decision ?? "dudo") as Decision;
  const estrategia = ESTRATEGIAS[antes.estrategia as IdEstrategia];
  return (
    <section className="flex flex-col gap-4 py-4">
      <p className="text-sm text-gris">
        {antes.nombre} · {estrategia?.nombre ?? antes.estrategia} · {T.decisiones[decision] ?? decision}
      </p>
      <PanelGraficos antes={antes} nivel={nivel} resultado={resultado} lado={ladoDelResultado(nivel, decision, resultado)}
        animar={!sinAnimar} saltar={0} indicadores={estrategia?.grafico ?? []} />
      <TarjetaResultado vista={vistaResultado(nivel, decision, resultado)} explicacion={explicar(antes, resultado.direccion)} />
    </section>
  );
}
