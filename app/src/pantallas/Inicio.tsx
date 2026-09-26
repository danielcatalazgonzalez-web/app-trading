import { CalendarCheck, ClipboardCheck, type LucideIcon, Swords, Trophy, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import type { ExamenActual } from "../api/tipos";
import { Boton, BotonEnlace } from "../componentes/Boton";
import { Candado, IconoCandado } from "../componentes/Candado";
import { Descargo } from "../componentes/Descargo";
import { usePreferencias } from "../contexto/Preferencias";
import { bienvenidaVista } from "../cuenta/bienvenida";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";

/** Lo que llega en los próximos hitos; cada tarjeta se convierte en un acceso de verdad cuando llega el suyo. */
const PROXIMAMENTE: { icono: LucideIcon; clave: keyof typeof T.inicio.novedades }[] = [
  { icono: CalendarCheck, clave: "reto" },
  { icono: Wallet, clave: "fondeo" },
  { icono: Trophy, clave: "rankings" },
  { icono: Swords, clave: "competiciones" },
];

export function Inicio() {
  const { motor, estado } = useMotor();
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const { cambiar } = usePreferencias();
  const navegar = useNavigate();
  const [examenServidor, setExamenServidor] = useState<ExamenActual | null>(null);
  const hayLocal = estado.fase === "en_curso" && !!estado.sesion;

  // Sin nada a medias en este dispositivo: ¿hay un examen abierto en el servidor (quizá empezado en otro)?
  useEffect(() => {
    if (cuenta.anonimo || hayLocal) return;
    let vivo = true;
    cliente.examenActual().then((e) => vivo && setExamenServidor(e)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cuenta.anonimo, hayLocal, cliente]);

  if (!bienvenidaVista()) return <Navigate to="/bienvenida" replace />;

  async function seguirExamen(e: ExamenActual) {
    await motor.continuarExamen(e);
    navegar("/sesion");
  }

  const tarjetaExamen = (
    <button type="button" onClick={() => { cambiar({ modoSesion: "examen" }); navegar("/entrenar"); }}
      className="flex w-full gap-4 rounded-2xl border border-tinta bg-papel p-5 text-left hover:bg-hundido">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <ClipboardCheck aria-hidden strokeWidth={1.5} className="size-5 text-tinta" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="flex items-center gap-2 font-titular text-2xl leading-none">{T.inicio.examenTitulo}{cuenta.anonimo && <IconoCandado />}</span>
        <span className="text-sm text-tinta-2">{T.inicio.examenTexto}</span>
      </span>
    </button>
  );

  return (
    <section className="flex flex-col gap-6 py-10 sm:py-16">
      <h1 className="font-titular text-5xl leading-[0.95] sm:text-7xl">
        {T.marca.antes}<span className="italic text-gris">{T.marca.azar}</span>{T.marca.despues}
      </h1>
      <p className="max-w-xl text-lg text-tinta-2">{T.inicio.subtitulo}</p>
      <div className="flex flex-wrap gap-3">
        <BotonEnlace to="/entrenar" variante="principal">{T.inicio.entrenar}</BotonEnlace>
        {hayLocal && estado.sesion && (
          <BotonEnlace to="/sesion" variante="secundario">
            {estado.sesion.tipo === "examen"
              ? T.inicio.continuarExamen(estado.sesion.indice + 1, estado.sesion.ids.length)
              : T.inicio.continuar(estado.sesion.indice + 1, estado.sesion.ids.length)}
          </BotonEnlace>
        )}
        {!hayLocal && examenServidor && (
          <Boton variante="secundario" onClick={() => void seguirExamen(examenServidor)}>
            {T.inicio.continuarExamen(examenServidor.respondidos.length + 1, examenServidor.tamano)}
          </Boton>
        )}
      </div>
      {cuenta.anonimo ? <Candado motivo={T.candados.examen}>{tarjetaExamen}</Candado> : tarjetaExamen}
      <section aria-labelledby="proximamente" className="flex flex-col gap-3">
        <h2 id="proximamente" className="etiqueta">{T.inicio.proximamente}</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {PROXIMAMENTE.map(({ icono: Icono, clave }) => (
            <li key={clave} className="flex gap-4 rounded-2xl border border-linea bg-papel p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
                <Icono aria-hidden strokeWidth={1.5} className="size-5 text-tinta" />
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="font-titular text-2xl leading-none">{T.inicio.novedades[clave].titulo}</h3>
                <p className="text-sm text-tinta-2">{T.inicio.novedades[clave].texto}</p>
                <p className="etiqueta mt-1">{T.inicio.llegaPronto}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <Descargo />
    </section>
  );
}
