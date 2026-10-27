import { CAPITALES, periodoDe } from "@app/nucleo";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { EstadoReto, ModoReto } from "../api/tipos";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { Chip } from "../componentes/Chip";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Descargo } from "../componentes/Descargo";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { zonaDispositivo } from "../diario/fecha";
import { PanelActivos } from "../pantallas/PanelActivos";
import { fechaCierre } from "../rangos/formato";
import { T } from "../textos";
import { BloqueoInvitado } from "./BloqueoInvitado";
import { formatearPuntosCompetitivo, progresoCompetitivo } from "./competitivo";
import { formatearDolares } from "./formato";

const MAX_ACTIVOS = 3;
const titulo = <h1 className="font-titular text-4xl">{T.fondeo.titulo}</h1>;
const dialogo = "fixed inset-x-4 top-1/3 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta";
const RUTA: Record<ModoReto, string> = { libre: "/fondeo/jugar", torneo: "/fondeo/competitivo" };

type Abiertos = { libre: EstadoReto | null; torneo: EstadoReto | null };

/**
 * Configurar el reto de fondeo (spec del hito 7, §9, y del hito 8, §8 y §17): el modo (libre o competitivo); en el libre,
 * el capital, el estilo y de 1 a 3 activos; en el competitivo no se elige nada. Y las reglas. Los retos abiertos (uno
 * por modo) salen arriba para seguirlos. Con «?modo=competitivo» (la invitación de Inicio) viene elegido el competitivo.
 */
export function ConfigurarReto() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const navegar = useNavigate();
  const [parametros] = useSearchParams();
  const [abiertos, setAbiertos] = useState<Abiertos | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const [modo, setModo] = useState<ModoReto>(parametros.get("modo") === "competitivo" ? "torneo" : "libre");
  const [capital, setCapital] = useState<number>(CAPITALES[0]);
  const [estilo, setEstilo] = useState<"intradia" | "swing">("intradia");
  const [activos, setActivos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [inscribir, setInscribir] = useState(false);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setAbiertos("cargando");
    Promise.all([cliente.retoActual(), cliente.retoActual("torneo")])
      .then(([libre, torneo]) => vivo && setAbiertos({ libre, torneo })).catch(() => vivo && setAbiertos("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado /></section>;
  if (abiertos === "cargando") return <Cargando etiqueta={T.fondeo.cargando} />;
  if (abiertos === "error") return <ErrorVista mensaje={T.fondeo.errorCargar} onReintentar={() => setIntento((i) => i + 1)} />;

  // el modo que se configura: si uno ya está abierto, el otro
  const elegido: ModoReto = abiertos[modo] ? (modo === "libre" ? "torneo" : "libre") : modo;
  const cierraTemporada = fechaCierre(new Date(periodoDe("temporada", Date.now()).fin).toISOString());

  async function empezar() {
    setInscribir(false);
    setError(null);
    setCreando(true);
    try {
      await cliente.crearReto(elegido === "torneo" ? { modo: "torneo", zona: zonaDispositivo() } : { capital, estilo, activos });
      navegar(RUTA[elegido]);
    } catch (e) {
      setCreando(false);
      if (e instanceof ErrorApi && e.codigo === "reto_abierto") setIntento((i) => i + 1);
      else if (e instanceof ErrorApi && e.codigo === "ya_inscrito") setError(T.torneo.yaInscrito);
      else if (e instanceof ErrorApi && (e.codigo === "sin_meses" || e.codigo === "sin_setups" || e.codigo === "limite_sesiones")) setError(e.message);
      else setError(T.fondeo.errorCrear);
    }
  }

  const tarjetas = (["libre", "torneo"] as const).filter((m) => abiertos[m]);
  return (
    <section className="pagina flex flex-col gap-6 py-6">
      {titulo}
      {tarjetas.map((m) => <TarjetaAbierto key={m} modo={m} reto={abiertos[m]!} varios={tarjetas.length > 1} />)}
      {tarjetas.length < 2 && (
        <>
          {tarjetas.length > 0 && (
            <div className="flex flex-col gap-1">
              <h2 className="etiqueta">{T.torneo.nuevo}: {elegido === "torneo" ? T.torneo.torneo : T.torneo.libre}</h2>
              <p className="text-sm text-tinta-2">{elegido === "torneo" ? T.torneo.torneoNota : T.torneo.libreNota}</p>
            </div>
          )}
          {tarjetas.length === 0 && (
            <section aria-labelledby="modo" className="flex flex-col gap-2">
              <h2 id="modo" className="etiqueta">{T.torneo.modo}</h2>
              <ControlSegmentado etiqueta={T.torneo.modo} id="modo-reto" valor={modo} onCambiar={setModo}
                opciones={[{ valor: "libre", etiqueta: T.torneo.libre }, { valor: "torneo", etiqueta: T.torneo.torneo }]} />
              <p className="text-sm text-tinta-2">{modo === "torneo" ? T.torneo.torneoNota : T.torneo.libreNota}</p>
            </section>
          )}
          <section aria-labelledby="capital" className="flex flex-col gap-2">
            <h2 id="capital" className="etiqueta">{T.fondeo.capital}</h2>
            {elegido === "torneo" ? <p className="text-sm">{T.torneo.capital}</p> : (
              <div className="flex flex-wrap gap-2">
                {CAPITALES.map((c) => <Chip key={c} activo={capital === c} onClick={() => setCapital(c)}>{formatearDolares(c * 100)}</Chip>)}
              </div>
            )}
          </section>
          {elegido === "torneo" ? (
            <section aria-labelledby="setups" className="flex flex-col gap-2">
              <h2 id="setups" className="etiqueta">{T.torneo.setupsTitulo}</h2>
              <p className="text-sm">{T.torneo.setupsTexto}</p>
            </section>
          ) : (
            <>
              <section aria-labelledby="estilo" className="flex flex-col gap-2">
                <h2 id="estilo" className="etiqueta">{T.fondeo.estilo}</h2>
                <ControlSegmentado etiqueta={T.fondeo.estilo} id="estilo-reto" valor={estilo} onCambiar={setEstilo}
                  opciones={[{ valor: "intradia", etiqueta: T.fondeo.intradia }, { valor: "swing", etiqueta: T.fondeo.swing }]} />
              </section>
              <section aria-labelledby="activos" className="flex flex-col gap-2">
                <h2 id="activos" className="etiqueta">{T.fondeo.activos}</h2>
                {catalogo.estado === "listo" && (
                  <PanelActivos activos={catalogo.resumen.activos} elegidos={activos} onCambiar={setActivos} maximo={MAX_ACTIVOS} />
                )}
                {catalogo.estado === "cargando" && <p role="status" className="text-sm text-gris">{T.fondeo.cargandoActivos}</p>}
                {catalogo.estado === "error" && (
                  <div role="alert" className="flex flex-col items-start gap-2 rounded-xl bg-hundido p-4 text-sm">
                    {T.fondeo.errorActivos}
                    <Boton variante="secundario" onClick={catalogo.reintentar}>{T.comun.reintentar}</Boton>
                  </div>
                )}
                {activos.length >= MAX_ACTIVOS && <p className="text-xs text-gris">{T.fondeo.maximoActivos}</p>}
              </section>
            </>
          )}
          <section aria-labelledby="reglas" className="flex flex-col gap-2 rounded-2xl bg-hundido p-5">
            <h2 id="reglas" className="etiqueta">{T.fondeo.reglasTitulo}</h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-tinta-2">
              {(elegido === "torneo" ? T.torneo.reglas : T.fondeo.reglas).map((r) => <li key={r}>{r}</li>)}
            </ul>
          </section>
          {error && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{error}</p>}
          <Boton variante="principal" className="self-start" disabled={(elegido === "libre" && activos.length === 0) || creando}
            onClick={() => (elegido === "torneo" ? setInscribir(true) : void empezar())}>
            {elegido === "torneo" ? T.torneo.inscribirme : T.fondeo.empezar}
          </Boton>
          <Dialog.Root open={inscribir} onOpenChange={setInscribir}>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
              <Dialog.Content className={dialogo}>
                <Dialog.Title className="font-titular text-2xl leading-none">{T.torneo.avisoTitulo}</Dialog.Title>
                <Dialog.Description className="text-sm text-tinta-2">{T.torneo.aviso(cierraTemporada)}</Dialog.Description>
                <div className="flex flex-wrap gap-2">
                  <Boton variante="principal" onClick={() => void empezar()}>{T.torneo.inscribirme}</Boton>
                  <Dialog.Close asChild><Boton variante="secundario">{T.torneo.cancelar}</Boton></Dialog.Close>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </>
      )}
      <Descargo />
    </section>
  );
}

/** Un reto abierto: seguirlo o dejarlo (en el torneo, salirse pierde la cuenta). */
function TarjetaAbierto({ modo, reto, varios }: { modo: ModoReto; reto: EstadoReto; varios: boolean }) {
  const cliente = useCliente();
  const navegar = useNavigate();
  const [confirmar, setConfirmar] = useState(false);
  const [errorAbandonar, setErrorAbandonar] = useState(false);
  const torneo = modo === "torneo";

  async function abandonar() {
    setConfirmar(false);
    setErrorAbandonar(false);
    try {
      await cliente.abandonarReto(reto.id);
    } catch {
      return setErrorAbandonar(true);
    }
    navegar(`/fondeo/${reto.id}`);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-tinta bg-papel p-5">
      <p className="font-bold">{torneo ? T.torneo.tuCuenta : varios ? T.torneo.tuLibre : T.fondeo.aMedias}</p>
      <p className="cifras text-tinta-2">
        {formatearDolares(reto.saldo)} · {reto.torneo
          ? `${T.torneo.puntos(formatearPuntosCompetitivo(reto.torneo.puntos))} · ${progresoCompetitivo(reto.torneo.dias, reto.torneo.setups)}`
          : T.fondeo.diaDe(reto.dia, reto.dias)}
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton variante="principal" onClick={() => navegar(RUTA[modo])}>{T.fondeo.continuarCorto}</Boton>
        <Dialog.Root open={confirmar} onOpenChange={setConfirmar}>
          <Dialog.Trigger asChild><Boton variante="secundario">{torneo ? T.torneo.salirConfirmar : T.fondeo.abandonar}</Boton></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
            <Dialog.Content className={dialogo}>
              <Dialog.Title className="font-titular text-2xl leading-none">{torneo ? T.torneo.salirTitulo : T.fondeo.abandonarTitulo}</Dialog.Title>
              <Dialog.Description className="text-sm text-tinta-2">{torneo ? T.torneo.salirTexto : T.fondeo.abandonarTexto}</Dialog.Description>
              <div className="flex flex-wrap gap-2">
                <Boton variante="principal" onClick={() => void abandonar()}>{torneo ? T.torneo.salirConfirmar : T.fondeo.abandonarConfirmar}</Boton>
                <Dialog.Close asChild><Boton variante="secundario">{T.fondeo.seguir}</Boton></Dialog.Close>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
      {errorAbandonar && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.fondeo.errorAbandonar}</p>}
    </div>
  );
}
