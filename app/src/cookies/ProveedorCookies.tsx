/**
 * Las cookies de la app (spec del hito 11, §6): lee la configuración al montarse, carga Web Analytics si hay token (no
 * usa cookies), carga los píxeles solo tras «Aceptar» y envía una visita de página en cada cambio de pantalla. Sin
 * píxeles configurados no hay aviso. El aviso sale hasta que se elige, en cualquier pantalla salvo las de juego, y se
 * vuelve a abrir desde Ajustes o la página de cookies. Va dentro del router (Marco).
 */
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { esPantallaDeJuego } from "../navegacion";
import { T } from "../textos";
import { AvisoCookies } from "./AvisoCookies";
import { hayPixeles as hayPixelesEn, leerConfiguracion, versionPixeles } from "./configuracion";
import { type Decision, guardarDecision, leerDecision } from "./consentimiento";
import { borrarCookiesPixeles, cargarAnalitica, cargarPixeles, paginaVista } from "./scripts";

export interface ValorCookies {
  hayPixeles: boolean;
  decision: Decision | null;
  /** Los píxeles configurados, para los textos: «Meta», «TikTok» o «Meta y TikTok». */
  quien: string;
  varios: boolean;
  abrirAviso(): void;
}

const ContextoCookies = createContext<ValorCookies>({ hayPixeles: false, decision: null, quien: "", varios: false, abrirAviso: () => {} });
export const useCookies = (): ValorCookies => useContext(ContextoCookies);

/** `conBarra`: la pantalla tiene la barra de navegación abajo (en el móvil el aviso va encima de ella). */
export function ProveedorCookies({ children, conBarra }: { children: ReactNode; conBarra: boolean }) {
  const { pathname } = useLocation();
  const config = useMemo(leerConfiguracion, []);
  const hay = hayPixelesEn(config);
  const version = versionPixeles(config);
  const [decision, setDecision] = useState<Decision | null>(() => (hay ? leerDecision(version, Date.now()) : null));
  const [abierto, setAbierto] = useState(false);
  const ultimaRuta = useRef<string | null>(null);

  useEffect(() => {
    if (config.analitica) cargarAnalitica(config.analitica);
  }, [config]);

  // Al aceptar (o al abrir con la elección ya aceptada): los píxeles, con la primera visita de página. Nunca en
  // /acceso/email: su URL lleva el código de acceso del enlace, y los píxeles mandan la URL completa (revisión final);
  // se cargan al salir de ahí, ya con la URL limpia.
  const aceptado = hay && decision === "aceptar" && pathname.replace(/\/+$/, "") !== "/acceso/email";
  useEffect(() => {
    if (!aceptado) return;
    cargarPixeles(config);
    ultimaRuta.current ??= pathname;
    // solo al aceptar (la ruta de ese momento es la de la primera visita); los cambios de pantalla, el efecto siguiente
  }, [aceptado, config]);

  useEffect(() => {
    if (!aceptado || ultimaRuta.current === null || ultimaRuta.current === pathname) return;
    ultimaRuta.current = pathname;
    paginaVista();
  }, [aceptado, pathname]);

  const elegir = useCallback((nueva: Decision) => {
    guardarDecision(nueva, version, Date.now());
    setAbierto(false);
    setDecision(nueva);
    // los scripts ya cargados no se pueden quitar: se borran sus cookies y se recarga la página
    if (decision === "aceptar" && nueva === "rechazar") {
      borrarCookiesPixeles();
      window.location.reload();
    }
  }, [version, decision]);

  const abrirAviso = useCallback(() => setAbierto(true), []);
  const valor = useMemo<ValorCookies>(() => ({
    hayPixeles: hay, decision, quien: T.cookies.proveedores(!!config.meta, !!config.tiktok), varios: !!config.meta && !!config.tiktok, abrirAviso,
  }), [hay, decision, config, abrirAviso]);
  const visible = hay && (decision === null || abierto) && !esPantallaDeJuego(pathname);

  return (
    <ContextoCookies.Provider value={valor}>
      {children}
      {/* en el móvil el aviso tapa el final de la página: mientras está abierto, la página se alarga lo mismo */}
      {visible && <div aria-hidden="true" className="h-28 bg-suelo md:hidden" />}
      {visible && <AvisoCookies config={config} actual={abierto ? decision : null} conBarra={conBarra} onElegir={elegir} />}
    </ContextoCookies.Provider>
  );
}
