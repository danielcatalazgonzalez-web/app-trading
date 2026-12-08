import { useRef, useState } from "react";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { puedeCompartirConElSistema } from "./compartirEnlace";

/**
 * El enlace del duelo, siempre a la vista en su página y con «Copiar» (prueba en el navegador del 2026-12-07, punto 13):
 * antes, si el navegador no dejaba compartir ni copiar, el enlace salía en un aviso que se iba a los 4 s. El resultado
 * de copiar se queda hasta el siguiente toque; si falla, el texto queda seleccionado para copiarlo a mano.
 */
export function EnlaceDuelo({ url }: { url: string }) {
  const campo = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<"copiado" | "a-mano" | null>(null);

  async function copiar() {
    setEstado(null);
    try {
      await navigator.clipboard.writeText(url);
      setEstado("copiado");
    } catch {
      campo.current?.focus();
      campo.current?.select();
      setEstado("a-mano");
    }
  }
  async function compartir() {
    try {
      await navigator.share({ title: T.marca.nombre, text: T.duelo.textoCompartir, url });
    } catch {
      // cerrar el diálogo (AbortError) no es un error, y el enlace sigue a la vista
    }
  }

  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl border border-linea bg-papel p-5">
      <label className="flex flex-col gap-1 text-sm">
        {T.duelo.enlace}
        <input ref={campo} readOnly value={url} onFocus={(e) => e.currentTarget.select()}
          className="rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-tinta" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Boton variante="secundario" onClick={() => void copiar()}>{T.duelo.copiar}</Boton>
        {puedeCompartirConElSistema() && <Boton variante="secundario" onClick={() => void compartir()}>{T.duelo.compartirBoton}</Boton>}
      </div>
      <p role="status" className="text-sm text-tinta-2">
        {estado === "copiado" ? T.duelo.copiado : estado === "a-mano" ? T.duelo.copiarAMano : null}
      </p>
    </div>
  );
}
