import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { RangoYo } from "../api/tipos";
import { useAvisar } from "../componentes/Avisos";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { T } from "../textos";
import { avisarNuevaTemporada } from "./avisoTemporada";
import { formatearPuntuacion, nombreRango } from "./formato";

/**
 * La tarjeta de Inicio (spec del hito 8, §9): tu rango, división y puntuación, «Calibrando 7/20» o, sin ningún examen,
 * «Sin rango» y que hagas el primero; lleva a «Tu rango».
 */
export function TarjetaRango() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const avisar = useAvisar();
  const [rango, setRango] = useState<RangoYo | "fallo" | null>(null);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.rango().then((r) => {
      if (!vivo) return;
      setRango(r);
      avisarNuevaTemporada(r, avisar);   // la primera visita tras el reinicio (spec del hito 9, §5.6)
    }).catch(() => vivo && setRango("fallo"));   // sin red, Inicio sigue sin la tarjeta
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, avisar]);

  if (cuenta.anonimo || rango === "fallo") return null;
  // mientras carga, el mismo hueco: al llegar no empuja hacia abajo el resto de Inicio
  if (!rango) {
    return (
      <div aria-hidden="true" className="flex rounded-2xl border border-linea bg-papel p-5">
        <span className="flex flex-col gap-1">
          <span className="etiqueta">{T.rangos.tuRango}</span>
          <span className="font-titular text-2xl leading-none">{"\u00a0"}</span>
          <span className="text-sm">{"\u00a0"}</span>
        </span>
      </div>
    );
  }
  return (
    <Link to="/rango" className="flex items-center justify-between gap-3 rounded-2xl border border-linea bg-papel p-5 hover:bg-hundido">
      <span className="flex flex-col gap-1">
        <span className="etiqueta">{T.rangos.tuRango}</span>
        <span className="font-titular text-2xl leading-none">{nombreRango(rango)}</span>
        {rango.calibrando === null
          ? <span className="cifras text-sm text-tinta-2">{formatearPuntuacion(rango.puntuacion)}</span>
          : <span className="text-sm text-tinta-2">{rango.calibrando === 0 ? T.rangos.sinExamen : T.rangos.calibrandoNota}</span>}
      </span>
      <ChevronRight aria-hidden size={20} className="text-gris" />
    </Link>
  );
}
