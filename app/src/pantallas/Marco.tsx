import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { AvisoConexion } from "../componentes/AvisoConexion";
import { AvisoVersion } from "../componentes/AvisoVersion";
import { BarraNavegacion } from "../componentes/BarraNavegacion";
import { ContadorInvitado } from "../cuenta/ContadorInvitado";
import { AnaliticaVisitas } from "../cookies/AnaliticaVisitas";
import { ProveedorRegistro } from "../cuenta/PanelRegistro";
import { SincronizarPreferencias } from "../cuenta/SincronizarPreferencias";
import { destinoVolver, esPantallaDeJuego } from "../navegacion";
import { T } from "../textos";
import type { ContextoMarco } from "./rutaAnterior";

export function Marco() {
  const { pathname, key } = useLocation();
  const navegar = useNavigate();
  // la ruta de antes, para las pantallas que la necesitan (el marco sigue montado al cambiar de pantalla)
  const [rutas, setRutas] = useState<{ actual: string; anterior: string | null }>({ actual: pathname, anterior: null });
  if (rutas.actual !== pathname) setRutas({ actual: pathname, anterior: rutas.actual });
  const destino = destinoVolver(pathname, key !== "default");   // «default»: la primera pantalla de la visita
  // Sin barra en la bienvenida, al completar el enlace por email y dentro de un ejercicio, del reto de fondeo o del
  // reto diario (tienen su propia barra abajo; en el móvil la de navegación la taparía).
  const limpia = pathname.replace(/\/+$/, "");
  const conBarra = !["/bienvenida", "/acceso/email"].includes(limpia) && !esPantallaDeJuego(limpia);
  return (
    <ProveedorRegistro>
    {/* cada pantalla nueva se abre arriba (y al volver atrás, donde estaba): en un móvil pequeño, Inicio se abría a media
        página tras «Entrar sin cuenta» (auditoría del 2026-11-04, §3.4.1) */}
    <ScrollRestoration />
    <AnaliticaVisitas />
    <SincronizarPreferencias />
    <div className="min-h-dvh bg-suelo text-tinta">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-1">
          {destino !== null && (
            <button type="button" aria-label={T.comun.volver} onClick={() => (destino === -1 ? navegar(-1) : navegar(destino))}
              className="-ml-2 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          )}
          <Link to="/" className="font-titular text-xl leading-none sm:text-2xl">
            {T.marca.antes}<span className="italic text-gris">{T.marca.azar}</span>{T.marca.despues}
          </Link>
        </div>
        <div className="flex items-center gap-2">
          {conBarra && <ContadorInvitado />}
          {conBarra && <BarraNavegacion />}
        </div>
      </header>
      <div className="px-4"><AvisoConexion /></div>
      <AvisoVersion />
      <main className="mx-auto max-w-6xl px-4 pb-36">
        <Outlet context={{ rutaAnterior: rutas.anterior } satisfies ContextoMarco} />
      </main>
    </div>
    </ProveedorRegistro>
  );
}
