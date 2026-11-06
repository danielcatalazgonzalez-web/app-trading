import { useEffect, useMemo } from "react";
import { useLocation } from "react-router";
import { cargarAnalitica, tokenAnalitica } from "./analitica";

/**
 * Carga Web Analytics al abrir la app (si la build trae su token), salvo en /acceso/email: su dirección lleva el código
 * del enlace de acceso, y el beacon manda la URL completa (auditoría del 2026-11-04, §3.1.6). Allí espera a que se salga,
 * ya con la URL limpia. Va dentro del router (Marco).
 */
export function AnaliticaVisitas() {
  const { pathname } = useLocation();
  const token = useMemo(tokenAnalitica, []);
  const enElEnlace = pathname.replace(/\/+$/, "") === "/acceso/email";
  useEffect(() => {
    if (token && !enElEnlace) cargarAnalitica(token);
  }, [token, enElEnlace]);
  return null;
}
