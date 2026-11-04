import { type ReactNode, useEffect } from "react";
import { useLocation, useParams } from "react-router";
import { Boton } from "../componentes/Boton";
import { useCookies } from "../cookies/ProveedorCookies";
import { NoEncontrado } from "../pantallas/NoEncontrado";
import { T } from "../textos";
import { PAGINAS_LEGALES, type SeccionLegal } from "./contenido";
import { type ClaveHueco, HUECOS, pendiente } from "./huecos";

/** Sustituye cada `{clave}` por su hueco; si sigue sin rellenar, lo resalta para que nadie lo pase por alto. */
export function conHuecos(texto: string): ReactNode[] {
  return texto.split(/(\{\w+\})/).map((trozo, i) => {
    const clave = /^\{(\w+)\}$/.exec(trozo)?.[1] as ClaveHueco | undefined;
    if (!clave || !(clave in HUECOS)) return trozo;
    const valor = HUECOS[clave];
    return pendiente(valor) ? <mark key={i} className="rounded bg-tinta px-1 text-suelo">{valor}</mark> : valor;
  });
}

/** Una página legal (`/legal/:pagina`, spec del hito 11, §8.1), con la fecha arriba y cada sección enlazable por su id. */
export function PaginaLegal() {
  const { pagina: id } = useParams();
  const { hash } = useLocation();
  const { hayPixeles, abrirAviso } = useCookies();
  const pagina = PAGINAS_LEGALES.find((p) => p.id === id);

  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.();
  }, [hash, id]);

  if (!pagina) return <NoEncontrado />;
  const visible = (s: SeccionLegal) => !s.cuando || (s.cuando === "conPixeles") === hayPixeles;
  return (
    <article className="pagina flex flex-col gap-6 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-titular text-4xl">{pagina.titulo}</h1>
        <p className="text-sm text-gris">{T.legal.actualizada}{conHuecos("{actualizada}")}</p>
        <p className="text-tinta-2">{pagina.resumen}</p>
      </header>
      {pagina.secciones.filter(visible).map((s) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-titulo`} className="flex scroll-mt-4 flex-col gap-2">
          <h2 id={`${s.id}-titulo`} className="etiqueta">{s.titulo}</h2>
          {s.parrafos.map((p, i) => <p key={i} className="text-sm leading-relaxed">{conHuecos(p)}</p>)}
          {s.lista && (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
              {s.lista.map((l, i) => <li key={i}>{conHuecos(l)}</li>)}
            </ul>
          )}
          {pagina.id === "cookies" && s.id === "cambiar" && (
            <Boton variante="secundario" className="self-start" onClick={abrirAviso}>{T.cookies.cambiar}</Boton>
          )}
        </section>
      ))}
    </article>
  );
}
