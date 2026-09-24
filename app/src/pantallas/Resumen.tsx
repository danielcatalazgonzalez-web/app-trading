import { Navigate, useNavigate } from "react-router";
import { Boton } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { Cargando } from "../componentes/Estados";
import { estadisticas } from "../estadisticas";
import { formatearR } from "../graficos/formato";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";

function Cifra({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-xl bg-hundido p-4">
      <p className="text-xs text-gris">{titulo}</p>
      <p className="font-titular text-2xl font-bold">{valor}</p>
    </div>
  );
}

export function Resumen() {
  const { motor, estado } = useMotor();
  const navegar = useNavigate();
  if (!estado.cargado) return <Cargando etiqueta={T.resumen.cargando} />;
  const s = estado.sesion;
  if (!s) return <Navigate to="/entrenar" replace />;
  const e = estadisticas(s);

  async function otra() {
    const ok = await motor.empezar({ nivel: s!.nivel, tamano: s!.tamano, filtros: s!.filtros });
    navegar(ok ? "/sesion" : "/entrenar");
  }
  async function salir(destino: string) {
    await motor.terminar();   // borra la sesión del dispositivo; las respuestas en cola se siguen enviando
    navegar(destino);
  }

  return (
    <section className="flex max-w-xl flex-col gap-5 py-6">
      <h1 className="font-titular text-2xl font-bold">{T.resumen.titulo}</h1>
      <div className="grid grid-cols-2 gap-3">
        <Cifra titulo={T.resumen.decisiones} valor={String(e.decisiones)} />
        <Cifra titulo={s.nivel === 1 ? T.resumen.entraste : T.resumen.operaste} valor={String(e.operaciones)} />
        <Cifra titulo={T.resumen.rTotal} valor={formatearR(e.rTotal)} />
        <Cifra titulo={T.resumen.rMedia} valor={e.rMedia === null ? "—" : formatearR(e.rMedia)} />
      </div>
      {s.nivel === 1 && <p className="text-sm text-tinta-2">{T.resumen.descartadas(e.descartadasGanadoras, e.descartadasPerdedoras)}</p>}
      {e.pendientes > 0 && <p className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.resumen.pendientes(e.pendientes)}</p>}
      <p className="border-l-2 border-oro pl-3 text-sm text-tinta-2">{T.resumen.veredicto}</p>
      <div className="flex flex-wrap gap-2">
        <Boton variante="principal" onClick={otra} disabled={estado.fase === "creando"}>{T.resumen.otra}</Boton>
        <Boton onClick={() => salir("/entrenar")}>{T.resumen.cambiarFiltros}</Boton>
        <Boton variante="fantasma" onClick={() => salir("/")}>{T.resumen.inicio}</Boton>
      </div>
      <Descargo />
    </section>
  );
}
