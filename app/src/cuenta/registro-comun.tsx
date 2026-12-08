import { useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAvisar } from "../componentes/Avisos";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { marcarBienvenidaVista } from "./bienvenida";
import { type FinRegistro, esSinConexion } from "./Cuenta";

/*
 * Lo que comparten la bienvenida y el panel de registro. Desde la prueba en el navegador del 2026-12-07 (punto 10), la
 * bienvenida registra con Google ella misma, sin abrir el panel: los dos acaban igual y enseñan las mismas condiciones.
 */

/** La pantalla a la que volver desde la bienvenida: la que guardó la barrera del Marco (`state.desde`), si es de esta app. */
export function vueltaDe(estado: unknown): string | null {
  const desde = (estado as { desde?: unknown } | null)?.desde;
  return typeof desde === "string" && desde.startsWith("/") && !desde.startsWith("//") ? desde : null;
}

/** Lo que dice un registro que falló: sin conexión o el mensaje general, sin detalles técnicos. */
export function errorAlRegistrarse(error: unknown): string {
  return esSinConexion(error) ? T.cuenta.sinConexion : T.registro.error;
}

/**
 * El final de un registro con cuenta: el aviso («Cuenta creada» o «Has entrado en tu cuenta»), la bienvenida vista y, si
 * se está en ella, fuera: a la pantalla de la que llegó por la barrera del Marco o, si no, a Inicio. En las demás pantallas
 * no se mueve nada (el panel solo se cierra).
 */
export function useAlRegistrarse(): (fin: Extract<FinRegistro, "creada" | "entrada">) => void {
  const avisar = useAvisar();
  const navegar = useNavigate();
  const { pathname, state } = useLocation();
  return useCallback((fin) => {
    marcarBienvenidaVista();
    avisar(fin === "entrada" ? T.registro.entrada : T.registro.creada, "exito");
    if (pathname.replace(/\/+$/, "") === "/bienvenida") navegar(vueltaDe(state) ?? "/", { replace: true });
  }, [avisar, navegar, pathname, state]);
}

const ENLACE = "underline underline-offset-2 hover:text-tinta";

/**
 * «Al crear la cuenta aceptas las condiciones de uso y has leído la privacidad.», con sus dos enlaces: un texto, no otra
 * casilla (spec del hito 11, §8.4). En el panel, pulsar un enlace lo cierra (`alPulsarEnlace`).
 */
export function CondicionesRegistro({ alPulsarEnlace, className }: { alPulsarEnlace?: () => void; className?: string }) {
  return (
    <p className={cn("text-xs text-gris", className)}>
      {T.legal.registro.antes}
      <Link to="/legal/condiciones" onClick={alPulsarEnlace} className={ENLACE}>{T.legal.registro.condiciones}</Link>
      {T.legal.registro.medio}
      <Link to="/legal/privacidad" onClick={alPulsarEnlace} className={ENLACE}>{T.legal.registro.privacidad}</Link>
      {T.legal.registro.despues}
    </p>
  );
}
