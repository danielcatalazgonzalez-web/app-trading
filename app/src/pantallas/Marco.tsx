import { ArrowLeft, Settings } from "lucide-react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { AvisoConexion } from "../componentes/AvisoConexion";
import { AvisoVersion } from "../componentes/AvisoVersion";
import { destinoVolver } from "../navegacion";
import { T } from "../textos";

export function Marco() {
  const { pathname, key } = useLocation();
  const navegar = useNavigate();
  const destino = destinoVolver(pathname, key !== "default");   // «default»: la primera pantalla de la visita
  return (
    <div className="min-h-dvh bg-suelo text-tinta">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-1">
          {destino !== null && (
            <button type="button" aria-label={T.comun.volver} onClick={() => (destino === -1 ? navegar(-1) : navegar(destino))}
              className="-ml-2 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          )}
          <Link to="/" className="font-titular text-sm font-bold tracking-tight sm:text-base">
            {T.marca.antes}<span className="text-oro-texto">{T.marca.azar}</span>{T.marca.despues}
          </Link>
        </div>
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
