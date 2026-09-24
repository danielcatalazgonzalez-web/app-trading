import { BotonEnlace } from "../componentes/Boton";
import { T } from "../textos";

export function NoEncontrado() {
  return (
    <section className="flex flex-col items-start gap-4 py-16">
      <h1 className="font-titular text-2xl font-bold">{T.noEncontrado.titulo}</h1>
      <p className="text-tinta-2">{T.noEncontrado.texto}</p>
      <BotonEnlace to="/" variante="tinta">{T.comun.volverInicio}</BotonEnlace>
    </section>
  );
}
