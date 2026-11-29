import { CalendarCheck, Flame } from "lucide-react";
import { useEffect, useState } from "react";
import type { EstadoDiario } from "../api/tipos";
import { BotonEnlace, HuecoBoton } from "../componentes/Boton";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { hoyLocal } from "./fecha";

/**
 * La tarjeta del reto diario, arriba en Inicio (spec del hito 6, §9): «Reto #123 · 5 setups», la racha y la acción
 * («Jugar», «Seguir · 4 de 5» o «Hecho · ver resultados»). También para invitados. Si no se puede cargar (sin red, sin
 * reto), no sale: Inicio sigue igual.
 */
export function TarjetaDiario() {
  const cliente = useCliente();
  const [estado, setEstado] = useState<EstadoDiario | "fallo" | null>(null);
  useEffect(() => {
    let vivo = true;
    cliente.diario(hoyLocal()).then((e) => vivo && setEstado(e)).catch(() => vivo && setEstado("fallo"));
    return () => {
      vivo = false;
    };
  }, [cliente]);
  if (estado === "fallo") return null;
  // mientras carga, la misma tarjeta sin datos: al llegar no empuja hacia abajo lo que hay debajo (era el salto de Inicio)
  if (!estado) {
    return (
      <section aria-labelledby="reto-diario" aria-busy="true" className="flex flex-wrap items-center gap-4 rounded-2xl border border-linea bg-papel p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
          <CalendarCheck aria-hidden className="size-5 text-tinta" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="reto-diario" className="font-titular text-2xl leading-none">{T.diario.titulo}</h2>
          <p aria-hidden="true" className="text-sm">{"\u00a0"}</p>
        </div>
        <HuecoBoton>{T.diario.jugar}</HuecoBoton>
      </section>
    );
  }
  const accion = estado.completado ? { texto: T.diario.hecho, a: `/diario/${estado.fecha}` }
    : estado.respondidos > 0 ? { texto: T.diario.seguir(estado.respondidos + 1), a: "/diario" }
    : { texto: T.diario.jugar, a: "/diario" };
  return (
    // la única tarjeta destacada de Inicio (DESIGN.md), y solo mientras el reto de hoy está por hacer
    <section aria-labelledby="reto-diario"
      className={cn("flex flex-wrap items-center gap-4 rounded-2xl border bg-papel p-5", estado.completado ? "border-linea" : "border-tinta")}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <CalendarCheck aria-hidden className="size-5 text-tinta" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="reto-diario" className="font-titular text-2xl leading-none">{T.diario.titulo}</h2>
        <p className="text-sm text-tinta-2">{T.diario.tarjeta(estado.numero)}</p>
      </div>
      {estado.racha > 0 && (
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <Flame aria-hidden size={18} className="text-aviso" />
          <span>{T.diario.racha(estado.racha)}</span>
        </p>
      )}
      <BotonEnlace to={accion.a} variante={estado.completado ? "secundario" : "principal"}>{accion.texto}</BotonEnlace>
    </section>
  );
}
