import { House, Swords, Target, Trophy, UserRound } from "lucide-react";
import { NavLink } from "react-router";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

const ENLACES = [
  { a: "/", texto: T.nav.inicio, Icono: House },
  { a: "/entrenar", texto: T.nav.entrenar, Icono: Target },
  { a: "/competir", texto: T.nav.competir, Icono: Swords },
  { a: "/rankings", texto: T.nav.rankings, Icono: Trophy },
  { a: "/perfil", texto: T.nav.perfil, Icono: UserRound },
];

/** Inicio · Entrenar · Competir · Rankings · Perfil. Fija abajo en el móvil (con la zona segura del iPhone) y en la cabecera en el ordenador. */
export function BarraNavegacion() {
  return (
    <nav aria-label={T.nav.principal}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-linea bg-papel pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:bg-transparent md:pb-0">
      <ul className="mx-auto flex max-w-md justify-around md:max-w-none md:justify-end md:gap-1">
        {ENLACES.map(({ a, texto, Icono }) => (
          <li key={a}>
            <NavLink to={a} end={a === "/"}
              className={({ isActive }) => cn("flex flex-col items-center gap-0.5 px-2 py-2 text-xs md:flex-row md:gap-2 md:rounded-full md:px-4 md:text-sm",
                isActive ? "font-bold text-tinta md:bg-hundido" : "text-gris hover:text-tinta")}>
              <Icono size={20} strokeWidth={1.5} aria-hidden="true" className="md:size-4" />
              {texto}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
