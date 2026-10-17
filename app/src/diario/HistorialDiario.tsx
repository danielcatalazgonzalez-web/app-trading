import { Flame } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Casilla, FilaHistorialDiario } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { useCliente } from "../cuenta/Cuenta";
import { formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { hoyLocal } from "./fecha";

const PAGINA = 20;
const COLOR: Record<Casilla, string> = { acierto: "bg-sube", fallo: "bg-baja", duda: "border border-linea bg-hundido" };
const formato = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fechaCorta = (fecha: string) => formato.format(new Date(`${fecha}T00:00:00Z`));

/**
 * Los retos diarios completados (spec del hito 6, §9): arriba la racha y la máxima; cada reto con su número, su fecha,
 * sus casillas y su R, que lleva a su resultado; de 20 en 20 con «Ver más». También para invitados.
 */
export function HistorialDiario() {
  const cliente = useCliente();
  const [filas, setFilas] = useState<FilaHistorialDiario[] | "cargando" | "error">("cargando");
  const [hayMas, setHayMas] = useState(false);
  const [falloMas, setFalloMas] = useState(false);
  const [racha, setRacha] = useState<{ actual: number; maxima: number } | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setFilas("cargando");
    cliente.diarios().then((f) => {
      if (!vivo) return;
      setFilas(f);
      setHayMas(f.length === PAGINA);
    }).catch(() => vivo && setFilas("error"));
    cliente.diario(hoyLocal()).then((e) => vivo && setRacha({ actual: e.racha, maxima: e.rachaMaxima })).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, intento]);

  async function verMas(actuales: FilaHistorialDiario[]) {
    setFalloMas(false);
    try {
      const mas = await cliente.diarios(actuales.at(-1)!.fecha);
      setFilas([...actuales, ...mas]);
      setHayMas(mas.length === PAGINA);
    } catch {
      setFalloMas(true);
    }
  }

  if (filas === "cargando") return <Cargando etiqueta={T.diario.cargando} />;
  if (filas === "error") return <ErrorVista mensaje={T.diario.errorCargar} onReintentar={() => setIntento((i) => i + 1)} />;
  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <h1 className="font-titular text-4xl">{T.diario.historialTitulo}</h1>
      {racha && (
        <p className="flex items-center gap-2 text-sm font-bold">
          <Flame aria-hidden size={18} strokeWidth={1.75} className="text-aviso" />
          <span className="cifras">{T.diario.rachaLinea(T.diario.racha(racha.actual), racha.maxima)}</span>
        </p>
      )}
      {filas.length === 0 ? <p className="text-tinta-2">{T.diario.vacio}</p> : (
        <ul aria-label={T.diario.historialTitulo} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {filas.map((f) => (
            <li key={f.fecha}>
              <Link to={`/diario/${f.fecha}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-hundido">
                <span className="flex flex-col gap-2">
                  <span className="font-bold">{T.diario.filaHistorial(f.numero, fechaCorta(f.fecha))}</span>
                  <span role="img" aria-label={T.diario.casillas(f.casillas.map((c) => T.diario.nombreCasilla[c]))} className="flex gap-1">
                    {f.casillas.map((c, i) => <span key={i} className={cn("size-4 rounded", COLOR[c])} />)}
                  </span>
                </span>
                <span className={cn("cifras text-sm font-bold", f.rTotal > 0 ? "text-sube" : f.rTotal < 0 ? "text-baja" : "text-tinta")}>{formatearR(f.rTotal)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {falloMas && <p role="alert" className="text-sm text-baja">{T.diario.errorMas}</p>}
      {hayMas && <Boton variante="secundario" className="self-start" onClick={() => void verMas(filas)}>{T.diario.verMas}</Boton>}
    </section>
  );
}
