import { useId, useRef, useState } from "react";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { puedeCompartirConElSistema } from "./compartirEnlace";

/**
 * Todo el enlace, seleccionado. También con el rango: en iOS, `select()` en un campo de solo lectura a veces no selecciona
 * nada (revisión final de los arreglos 9 a 15).
 */
function seleccionarTodo(campo: HTMLInputElement) {
  campo.select();
  campo.setSelectionRange(0, campo.value.length);
}

/**
 * El método antiguo de copiar (lo seleccionado), para los navegadores sin el portapapeles moderno, como los de dentro de
 * otras apps (punto 13). `true` si copió; si el navegador ya no lo trae, lo rechaza o falla, `false`.
 */
function copiarLoSeleccionado(): boolean {
  try {
    return typeof document.execCommand === "function" && document.execCommand("copy");
  } catch {
    return false;
  }
}

/**
 * El enlace del duelo, siempre a la vista en su página y con «Copiar» (prueba en el navegador del 2026-12-07, punto 13):
 * antes, si el navegador no dejaba compartir ni copiar, el enlace salía en un aviso que se iba a los 4 s. El resultado
 * de copiar se queda hasta el siguiente toque; si no se puede copiar de ninguna manera, el texto queda seleccionado para
 * copiarlo a mano.
 *
 * `enTarjeta`: va dentro de otra tarjeta (la espera del invitado), así que sin borde, fondo ni relleno propios; si no, con
 * los dos bordes y los dos rellenos, el campo se quedaba en unos 280 px en el móvil.
 */
export function EnlaceDuelo({ url, enTarjeta = false }: { url: string; enTarjeta?: boolean }) {
  const campo = useRef<HTMLInputElement>(null);
  const id = useId();
  const [estado, setEstado] = useState<"copiado" | "a-mano" | null>(null);

  async function copiar() {
    setEstado(null);
    try {
      await navigator.clipboard.writeText(url);
      setEstado("copiado");
      return;
    } catch {
      // sin portapapeles moderno, o lo rechaza: se selecciona el enlace y se prueba el método antiguo
    }
    if (campo.current) {
      campo.current.focus();
      seleccionarTodo(campo.current);
    }
    // si tampoco copia, el enlace se queda seleccionado para copiarlo a mano
    setEstado(copiarLoSeleccionado() ? "copiado" : "a-mano");
  }
  async function compartir() {
    try {
      await navigator.share({ title: T.marca.nombre, text: T.duelo.textoCompartir, url });
    } catch {
      // cerrar el diálogo (AbortError) no es un error, y el enlace sigue a la vista
    }
  }

  // un grupo con el nombre de su etiqueta: el lector de pantalla presenta el recuadro entero (campo, botones y resultado)
  return (
    <div role="group" aria-labelledby={`${id}-etiqueta`}
      className={cn("flex w-full flex-col gap-3", !enTarjeta && "rounded-2xl border border-linea bg-papel p-5")}>
      <div className="flex flex-col gap-1 text-sm">
        <label id={`${id}-etiqueta`} htmlFor={`${id}-campo`}>{T.duelo.enlace}</label>
        {/* en el móvil, el campo encima de los botones; en pantallas anchas, en una fila y a la altura de los botones */}
        <div className="flex flex-col gap-3 sm:flex-row sm:gap-2">
          <input id={`${id}-campo`} ref={campo} readOnly value={url} onFocus={(e) => seleccionarTodo(e.currentTarget)}
            className="min-w-0 rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-tinta sm:flex-1" />
          <div className="flex flex-wrap gap-2 sm:shrink-0">
            <Boton variante="secundario" onClick={() => void copiar()}>{T.duelo.copiar}</Boton>
            {puedeCompartirConElSistema() && <Boton variante="secundario" onClick={() => void compartir()}>{T.duelo.compartirBoton}</Boton>}
          </div>
        </div>
      </div>
      {/* siempre en el árbol (oculto, se perdería el primer anuncio), pero vacío no suma el hueco de la columna */}
      <p role="status" className="text-sm text-tinta-2 empty:-mt-3">
        {estado === "copiado" ? T.duelo.copiado : estado === "a-mano" ? T.duelo.copiarAMano : null}
      </p>
    </div>
  );
}
