import { Descargo } from "../componentes/Descargo";
import { T } from "../textos";

export function Legal() {
  return (
    <article className="flex max-w-2xl flex-col gap-5 py-8">
      <h1 className="font-titular text-2xl font-bold">{T.legal.titulo}</h1>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gris">{T.legal.descargo}</h2>
        <Descargo />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gris">{T.legal.graficos}</h2>
        <p>{T.legal.atribucion} <a className="text-oro-texto underline" href="https://www.tradingview.com/" rel="noopener noreferrer" target="_blank">{T.legal.enlaceTradingView}</a></p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gris">{T.legal.fuentes}</h2>
        <p className="text-tinta-2">{T.legal.detalleFuentes}</p>
      </section>
      <p className="text-sm text-gris">{T.legal.completo}</p>
    </article>
  );
}
