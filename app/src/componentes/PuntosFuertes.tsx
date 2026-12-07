import type { CategoriaVentaja } from "@app/nucleo";
import { useNavigate } from "react-router";
import { usePreferencias } from "../contexto/Preferencias";
import { etiquetaCategoria, filtrosParaPracticar } from "../examen/practicar";
import { formatearR } from "../graficos/formato";
import { PREFERENCIAS_INICIALES } from "../preferencias";
import { T } from "../textos";
import { Boton } from "./Boton";

/** Puntos fuertes y débiles de una revisión (examen o reto), cada uno con «Practicar» en Entrenar. */
export function PuntosFuertes({ fuerte, debil, nombres }: { fuerte: CategoriaVentaja | null; debil: CategoriaVentaja | null; nombres: Record<string, string> }) {
  const { cambiar } = usePreferencias();
  const navegar = useNavigate();

  function practicar(c: CategoriaVentaja) {
    // solo los filtros: sin estado de ruta, Entrenar abre en Entrenamiento (el modo no se guarda, arreglo 6)
    cambiar({ filtros: { ...PREFERENCIAS_INICIALES.filtros, ...filtrosParaPracticar(c) } });
    navegar("/entrenar");
  }

  const categoria = (c: CategoriaVentaja | null, nombre: string) => c && (
    <div className="flex flex-col gap-2 rounded-xl bg-hundido p-4">
      <p className="text-xs text-gris">{nombre}</p>
      <p className="font-bold">{etiquetaCategoria(c.dimension, c.valor, nombres)}</p>
      <p className="text-sm text-tinta-2">{formatearR(c.ventaja)} · {T.revision.decisiones(c.decisiones)}</p>
      <Boton variante="secundario" className="self-start" onClick={() => practicar(c)}>{T.revision.practicar}</Boton>
    </div>
  );

  return (
    <section aria-labelledby="fuertes" className="flex flex-col gap-3">
      <h2 id="fuertes" className="etiqueta">{T.revision.fuertesTitulo}</h2>
      {fuerte || debil ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {categoria(fuerte, T.revision.fuerte)}
            {categoria(debil, T.revision.debil)}
          </div>
          <p className="text-xs text-gris">{T.revision.indicios}</p>
        </>
      ) : <p className="text-sm text-gris">{T.revision.sinFuertes}</p>}
    </section>
  );
}
