import { Link } from "react-router";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import type { ConfigCookies } from "./configuracion";
import type { Decision } from "./consentimiento";

/** Al abrirlo desde Ajustes, la elección de antes se ve marcada (los dos botones llevan la misma clase). */
const ELEGIDO = "aria-pressed:border-tinta aria-pressed:bg-hundido";

/**
 * El aviso de cookies (spec del hito 11, §6.2): una tarjeta abajo, con «Aceptar» y «Rechazar» iguales y un enlace a la
 * página de cookies. No bloquea la app ni roba el foco: es una región con nombre. En el móvil va encima de la barra de
 * navegación, si la hay; en el ordenador, abajo a la derecha. `actual`: la elección de antes, al abrirlo desde Ajustes.
 */
export function AvisoCookies({ config, actual, conBarra, onElegir }:
  { config: ConfigCookies; actual: Decision | null; conBarra: boolean; onElegir: (d: Decision) => void }) {
  const quien = T.cookies.proveedores(!!config.meta, !!config.tiktok);
  const marcado = (d: Decision) => (actual === null ? undefined : actual === d);
  return (
    <section aria-label={T.cookies.region}
      className={cn("fixed inset-x-3 z-30 mx-auto max-w-md rounded-2xl border border-linea bg-papel p-4 text-tinta shadow-lg",
        "md:inset-x-auto md:right-6 md:bottom-[calc(1.5rem+var(--barra-propia,0px))] md:w-[24rem]",
        conBarra ? "bottom-[calc(4.25rem+var(--barra-propia,0px)+env(safe-area-inset-bottom))]"
          : "bottom-[calc(0.75rem+var(--barra-propia,0px)+env(safe-area-inset-bottom))]")}>
      <p className="text-sm">
        {T.cookies.texto(quien, !!config.meta && !!config.tiktok)}{" "}
        <Link to="/legal/cookies" className="font-bold underline underline-offset-2">{T.cookies.masInfo}</Link>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Boton variante="secundario" className={ELEGIDO} aria-pressed={marcado("rechazar")} onClick={() => onElegir("rechazar")}>{T.cookies.rechazar}</Boton>
        <Boton variante="secundario" className={ELEGIDO} aria-pressed={marcado("aceptar")} onClick={() => onElegir("aceptar")}>{T.cookies.aceptar}</Boton>
      </div>
    </section>
  );
}
