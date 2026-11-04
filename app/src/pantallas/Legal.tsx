import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Descargo } from "../componentes/Descargo";
import { PAGINAS_LEGALES } from "../legal/contenido";
import { T } from "../textos";

/** El índice de los textos legales (spec del hito 11, §8.1) y lo que ya estaba: el descargo, los gráficos y las licencias. */
export function Legal() {
  return (
    <article className="pagina flex flex-col gap-5 py-8">
      <h1 className="font-titular text-4xl">{T.legal.titulo}</h1>
      <nav aria-label={T.legal.indice}>
        <ul className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {PAGINAS_LEGALES.map((p) => (
            <li key={p.id}>
              <Link to={`/legal/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-hundido">
                <span className="flex flex-col gap-0.5">
                  <span className="font-bold">{p.titulo}</span>
                  <span className="text-sm text-gris">{p.resumen}</span>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-gris" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gris">{T.legal.descargo}</h2>
        <Descargo />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gris">{T.legal.graficos}</h2>
        <p>{T.legal.atribucion} <a className="text-acento-texto underline" href="https://www.tradingview.com/" rel="noopener noreferrer" target="_blank">{T.legal.enlaceTradingView}</a></p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gris">{T.legal.fuentes}</h2>
        <p className="text-tinta-2">{T.legal.detalleFuentes}</p>
      </section>
    </article>
  );
}
