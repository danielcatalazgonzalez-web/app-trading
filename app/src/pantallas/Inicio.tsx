import { CalendarCheck, ClipboardCheck, type LucideIcon, Swords, Trophy, Wallet } from "lucide-react";
import { Link } from "react-router";
import { BotonEnlace } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";

/** Lo que llega en los próximos hitos; cada tarjeta se convierte en un acceso de verdad cuando llega el suyo. */
const PROXIMAMENTE: { icono: LucideIcon; clave: keyof typeof T.inicio.novedades }[] = [
  { icono: CalendarCheck, clave: "reto" },
  { icono: Wallet, clave: "fondeo" },
  { icono: ClipboardCheck, clave: "examen" },
  { icono: Trophy, clave: "rankings" },
  { icono: Swords, clave: "competiciones" },
];

export function Inicio() {
  const { estado } = useMotor();
  return (
    <section className="flex flex-col gap-6 py-10 sm:py-16">
      <h1 className="font-titular text-5xl leading-[0.95] sm:text-7xl">
        {T.marca.antes}<span className="italic text-gris">{T.marca.azar}</span>{T.marca.despues}
      </h1>
      <p className="max-w-xl text-lg text-tinta-2">{T.inicio.subtitulo}</p>
      <div className="flex flex-wrap gap-3">
        <BotonEnlace to="/entrenar" variante="principal">{T.inicio.entrenar}</BotonEnlace>
        {estado.fase === "en_curso" && estado.sesion && (
          <BotonEnlace to="/sesion" variante="secundario">
            {T.inicio.continuar(estado.sesion.indice + 1, estado.sesion.ids.length)}
          </BotonEnlace>
        )}
      </div>
      <section aria-labelledby="proximamente" className="flex flex-col gap-3">
        <h2 id="proximamente" className="etiqueta">{T.inicio.proximamente}</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {PROXIMAMENTE.map(({ icono: Icono, clave }) => (
            <li key={clave} className="flex gap-4 rounded-2xl border border-linea bg-papel p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
                <Icono aria-hidden strokeWidth={1.5} className="size-5 text-tinta" />
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="font-titular text-2xl leading-none">{T.inicio.novedades[clave].titulo}</h3>
                <p className="text-sm text-tinta-2">{T.inicio.novedades[clave].texto}</p>
                <p className="etiqueta mt-1">{T.inicio.llegaPronto}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <nav className="flex gap-4 text-sm text-gris">
        <Link to="/ajustes" className="hover:text-tinta">{T.comun.ajustes}</Link>
        <Link to="/legal" className="hover:text-tinta">{T.comun.legal}</Link>
      </nav>
      <Descargo />
    </section>
  );
}
