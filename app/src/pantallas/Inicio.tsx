import { ClipboardCheck, type LucideIcon, Swords, Trash2, Wallet } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import type { EstadoReto, ExamenActual } from "../api/tipos";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton, BotonEnlace } from "../componentes/Boton";
import { Candado, IconoCandado } from "../componentes/Candado";
import { Descargo } from "../componentes/Descargo";
import { usePreferencias } from "../contexto/Preferencias";
import { bienvenidaVista } from "../cuenta/bienvenida";
import { TarjetaDiario } from "../diario/TarjetaDiario";
import { TarjetaRango } from "../rangos/TarjetaRango";
import { TarjetaCompetitivo } from "../fondeo/TarjetaCompetitivo";
import { formatearDolares } from "../fondeo/formato";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { detalleSesion, sesionesAMedias } from "../sesion/nombre";
import { useMotor } from "../sesion/ProveedorMotor";
import type { SesionGuardada } from "../sesion/tipos";
import { T } from "../textos";

/** Lo que llega en los próximos hitos; cada tarjeta se convierte en un acceso de verdad cuando llega el suyo. */
const PROXIMAMENTE: { icono: LucideIcon; clave: keyof typeof T.inicio.novedades }[] = [
  { icono: Swords, clave: "competiciones" },   // los rankings ya llegaron (hito 8)
];

export function Inicio() {
  const { motor, estado } = useMotor();
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const { cambiar } = usePreferencias();
  const navegar = useNavigate();
  const catalogo = useResumenCatalogo();
  const [examenServidor, setExamenServidor] = useState<ExamenActual | null>(null);
  const [reto, setReto] = useState<EstadoReto | null>(null);
  const [borrando, setBorrando] = useState<SesionGuardada | null>(null);   // la que pide confirmación para borrarse
  const examenLocal = estado.fase === "en_curso" && estado.sesion?.tipo === "examen" ? estado.sesion : null;
  const abiertas = sesionesAMedias(estado.sesion, estado.aparcadas);
  const nombres = catalogo.estado === "listo" ? Object.fromEntries(catalogo.resumen.activos.map((a) => [a.id, a.nombre])) : {};

  // Sin examen a medias en este dispositivo: ¿hay uno abierto en el servidor (quizá empezado en otro)?
  useEffect(() => {
    if (cuenta.anonimo || examenLocal) return;
    let vivo = true;
    cliente.examenActual().then((e) => vivo && setExamenServidor(e)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cuenta.anonimo, examenLocal, cliente]);

  // El reto de fondeo abierto (se juega siempre contra el servidor): la tarjeta lleva a seguirlo.
  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.retoActual().then((r) => vivo && setReto(r)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cuenta.anonimo, cliente]);

  if (!bienvenidaVista()) return <Navigate to="/bienvenida" replace />;

  async function seguirExamen(e: ExamenActual) {
    await motor.continuarExamen(e);
    navegar("/sesion");
  }
  async function seguirSesion(id: string) {
    if (estado.sesion?.id !== id) await motor.cambiarA(id);
    navegar("/sesion");
  }
  async function borrarSesion() {
    if (borrando) await motor.borrar(borrando.id);
    setBorrando(null);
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

  const tarjetaReto = (
    <button type="button" onClick={() => navegar(reto ? "/fondeo/jugar" : "/fondeo")}
      className="flex w-full gap-4 rounded-2xl border border-tinta bg-papel p-5 text-left hover:bg-hundido">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <Wallet aria-hidden strokeWidth={1.5} className="size-5 text-tinta" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="flex items-center gap-2 font-titular text-2xl leading-none">{T.fondeo.titulo}{cuenta.anonimo && <IconoCandado />}</span>
        <span className={reto ? "cifras text-sm text-tinta-2" : "text-sm text-tinta-2"}>
          {reto ? T.fondeo.continuar(formatearDolares(reto.saldo), reto.dia, reto.dias) : T.fondeo.tarjetaTexto}
        </span>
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
        {examenLocal && (
          <BotonEnlace to="/sesion" variante="secundario">{T.inicio.continuarExamen(examenLocal.indice + 1, examenLocal.ids.length)}</BotonEnlace>
        )}
        {!examenLocal && examenServidor && (
          <Boton variante="secundario" onClick={() => void seguirExamen(examenServidor)}>
            {T.inicio.continuarExamen(examenServidor.respondidos.length + 1, examenServidor.tamano)}
          </Boton>
        )}
      </div>
      <TarjetaRango />
      <TarjetaDiario />
      {abiertas.length > 0 && (
        <section aria-labelledby="a-medias" className="flex flex-col gap-3">
          <h2 id="a-medias" className="etiqueta">{T.inicio.sesionesAMedias}</h2>
          <ul aria-labelledby="a-medias" className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
            {abiertas.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex flex-col">
                  <span className="font-bold">{T.inicio.sesion(s.numero ?? 1)}</span>
                  <span className="cifras text-sm text-gris">{detalleSesion(s, nombres)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Boton variante="secundario" aria-label={T.inicio.seguirSesion(s.numero ?? 1)} onClick={() => void seguirSesion(s.id)}>
                    {T.inicio.seguir}
                  </Boton>
                  <button type="button" aria-label={T.inicio.borrarSesion(s.numero ?? 1)} title={T.inicio.borrarSesion(s.numero ?? 1)}
                    onClick={() => setBorrando(s)} className="-mr-2 rounded-lg p-2 text-gris hover:bg-hundido hover:text-tinta">
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialog.Root open={!!borrando} onOpenChange={(abierto) => !abierto && setBorrando(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
          <Dialog.Content className="fixed inset-x-4 top-1/3 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
            <Dialog.Title className="font-titular text-2xl leading-none">{T.inicio.borrarTitulo(borrando?.numero ?? 1)}</Dialog.Title>
            <Dialog.Description className="text-sm text-tinta-2">{T.inicio.borrarTexto}</Dialog.Description>
            <div className="flex flex-wrap gap-2">
              <Boton variante="principal" onClick={() => void borrarSesion()}>
                {T.inicio.borrar}
              </Boton>
              <Dialog.Close asChild><Boton variante="secundario">{T.inicio.cancelar}</Boton></Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {cuenta.anonimo ? <Candado motivo={T.candados.examen}>{tarjetaExamen}</Candado> : tarjetaExamen}
      {cuenta.anonimo ? <Candado motivo={T.candados.fondeo}>{tarjetaReto}</Candado> : tarjetaReto}
      <TarjetaCompetitivo />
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
