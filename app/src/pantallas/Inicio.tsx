import { Link } from "react-router";
import { BotonEnlace } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";

export function Inicio() {
  const { estado } = useMotor();
  return (
    <section className="flex flex-col gap-6 py-10 sm:py-16">
      <h1 className="font-titular text-4xl font-bold leading-none tracking-tight sm:text-6xl">
        {T.marca.antes}<span className="text-oro">{T.marca.azar}</span>{T.marca.despues}
      </h1>
      <p className="max-w-xl text-lg text-tinta-2">{T.inicio.subtitulo}</p>
      <div className="flex flex-wrap gap-3">
        <BotonEnlace to="/entrenar" variante="principal">{T.inicio.entrenar}</BotonEnlace>
        {estado.fase === "en_curso" && estado.sesion && (
          <BotonEnlace to="/sesion" variante="secundario">
            {T.inicio.continuar(estado.sesion.indice + 1, estado.sesion.ids.length)}
          </BotonEnlace>
        )}
      </div>
      <nav className="flex gap-4 text-sm text-gris">
        <Link to="/ajustes" className="hover:text-tinta">{T.comun.ajustes}</Link>
        <Link to="/legal" className="hover:text-tinta">{T.comun.legal}</Link>
      </nav>
      <Descargo />
    </section>
  );
}
