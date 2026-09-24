import { Settings } from "lucide-react";
import { Link, Outlet } from "react-router";
import { AvisoConexion } from "../componentes/AvisoConexion";
import { AvisoVersion } from "../componentes/AvisoVersion";
import { T } from "../textos";

export function Marco() {
  return (
    <div className="min-h-dvh bg-suelo text-tinta">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link to="/" className="font-titular text-sm font-bold tracking-tight sm:text-base">
          {T.marca.antes}<span className="text-oro-texto">{T.marca.azar}</span>{T.marca.despues}
        </Link>
        <Link to="/ajustes" aria-label={T.comun.ajustes} className="rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
          <Settings size={20} aria-hidden="true" />
        </Link>
      </header>
      <div className="px-4"><AvisoConexion /></div>
      <AvisoVersion />
      <main className="mx-auto max-w-6xl px-4 pb-36">
        <Outlet />
      </main>
    </div>
  );
}
