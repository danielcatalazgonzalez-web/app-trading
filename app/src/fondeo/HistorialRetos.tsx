import { Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { FilaHistorialReto } from "../api/tipos";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { nombreTemporada } from "../rangos/formato";
import { T } from "../textos";
import { fechaHistorial } from "../utilidades/fecha";
import { BloqueoInvitado } from "./BloqueoInvitado";
import { textoMotivo } from "./competitivo";
import { formatearDolares, formatearPct } from "./formato";

const PAGINA = 20;

/** Historial de retos de fondeo (spec del hito 7, §9), de 20 en 20; cada fila abre su final, o el reto si está abierto. */
export function HistorialRetos() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const navegar = useNavigate();
  const [filas, setFilas] = useState<FilaHistorialReto[] | "cargando" | "error">("cargando");
  const [hayMas, setHayMas] = useState(false);
  const [errorMas, setErrorMas] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setFilas("cargando");
    cliente.retos().then((f) => {
      if (!vivo) return;
      setFilas(f);
      setHayMas(f.length === PAGINA);
    }).catch(() => vivo && setFilas("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  const titulo = <h1 className="font-titular text-4xl">{T.fondeo.historialTitulo}</h1>;
  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-4 py-6">{titulo}<BloqueoInvitado /></section>;
  if (filas === "cargando") return <Cargando etiqueta={T.fondeo.cargando} />;
  if (filas === "error") return <ErrorVista mensaje={T.fondeo.errorHistorial} onReintentar={() => setIntento((i) => i + 1)} />;
  if (filas.length === 0) {
    return (
      <section className="pagina flex flex-col gap-4 py-6">
        {titulo}
        <Vacio icono={Wallet} titulo={T.fondeo.vacioTitulo} texto={T.fondeo.vacioTexto}
          accion={<Boton variante="principal" onClick={() => navegar("/fondeo")}>{T.fondeo.hacer}</Boton>} />
      </section>
    );
  }
  const nombres: Record<string, string> = catalogo.estado === "listo" ? Object.fromEntries(catalogo.resumen.activos.map((a) => [a.id, a.nombre])) : {};

  async function verMas(actuales: FilaHistorialReto[]) {
    setErrorMas(false);
    try {
      const mas = await cliente.retos(actuales[actuales.length - 1].creada);
      setFilas([...actuales, ...mas]);
      setHayMas(mas.length === PAGINA);
    } catch {
      setErrorMas(true);
    }
  }

  return (
    <section className="pagina flex flex-col gap-4 py-6">
      {titulo}
      <ul className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
        {filas.map((f) => (
          <li key={f.id}>
            <Link to={f.estado === "en_curso" ? (f.modo === "torneo" ? "/fondeo/competitivo" : "/fondeo/jugar") : `/fondeo/${f.id}`}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-hundido">
              <span className="flex flex-col">
                <span className="font-bold">
                  {f.modo === "torneo" ? `${T.torneo.distintivo} · ${formatearDolares(f.capital)}`
                    : `${formatearDolares(f.capital)} · ${f.activos.map((a) => nombres[a] ?? a).join(", ")} · ${f.estilo === "intradia" ? T.fondeo.intradia : T.fondeo.swing}`}
                </span>
                <span className="cifras text-xs text-gris">
                  {f.modo === "torneo" && f.temporada && <>{T.torneo.temporada(nombreTemporada(f.temporada))} · </>}
                  {fechaHistorial(f.creada)}
                </span>
              </span>
              <span className="cifras text-sm text-tinta-2">
                {f.estado === "en_curso" ? T.fondeo.enCurso : f.estadoTorneo === "perdida" ? T.torneo.perdida
                  : f.modo === "torneo" ? textoMotivo(f.modo, f.motivo ?? "fin_temporada") : f.motivo === "superado" ? T.fondeo.superado : T.fondeo.noSuperado}
                {f.pct !== null && f.estadoTorneo !== "perdida" && ` · ${formatearPct(f.pct)}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {errorMas && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.fondeo.errorVerMas}</p>}
      {hayMas && <Boton variante="secundario" className="self-center" onClick={() => void verMas(filas)}>{T.fondeo.verMas}</Boton>}
    </section>
  );
}
