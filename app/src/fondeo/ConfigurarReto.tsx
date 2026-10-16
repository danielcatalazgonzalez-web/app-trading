import { CAPITALES } from "@app/nucleo";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { EstadoReto } from "../api/tipos";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { Chip } from "../componentes/Chip";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { Descargo } from "../componentes/Descargo";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { PanelActivos } from "../pantallas/PanelActivos";
import { T } from "../textos";
import { BloqueoInvitado } from "./BloqueoInvitado";
import { formatearDolares } from "./formato";

const MAX_ACTIVOS = 3;
const titulo = <h1 className="font-titular text-4xl">{T.fondeo.titulo}</h1>;

/** Configurar el reto de fondeo (spec del hito 7, §9): capital, estilo, de 1 a 3 activos y las reglas. */
export function ConfigurarReto() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const navegar = useNavigate();
  const [abierto, setAbierto] = useState<EstadoReto | null | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const [capital, setCapital] = useState<number>(CAPITALES[0]);
  const [estilo, setEstilo] = useState<"intradia" | "swing">("intradia");
  const [activos, setActivos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [errorAbandonar, setErrorAbandonar] = useState(false);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    setAbierto("cargando");
    cliente.retoActual().then((r) => vivo && setAbierto(r)).catch(() => vivo && setAbierto("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo, intento]);

  if (cuenta.anonimo) return <section className="pagina flex flex-col gap-6 py-6">{titulo}<BloqueoInvitado /></section>;
  if (abierto === "cargando") return <Cargando etiqueta={T.fondeo.cargando} />;
  if (abierto === "error") return <ErrorVista mensaje={T.fondeo.errorCargar} onReintentar={() => setIntento((i) => i + 1)} />;

  async function empezar() {
    setError(null);
    setCreando(true);
    try {
      await cliente.crearReto({ capital, estilo, activos });
      navegar("/fondeo/jugar");
    } catch (e) {
      setCreando(false);
      if (e instanceof ErrorApi && e.codigo === "reto_abierto") setIntento((i) => i + 1);
      else if (e instanceof ErrorApi && (e.codigo === "sin_meses" || e.codigo === "limite_sesiones")) setError(e.message);
      else setError(T.fondeo.errorCrear);
    }
  }

  async function abandonar(reto: EstadoReto) {
    setConfirmar(false);
    setErrorAbandonar(false);
    try {
      await cliente.abandonarReto(reto.id);
    } catch {
      return setErrorAbandonar(true);
    }
    navegar(`/fondeo/${reto.id}`);
  }

  if (abierto) {
    return (
      <section className="pagina flex flex-col gap-6 py-6">
        {titulo}
        <div className="flex flex-col gap-3 rounded-2xl border border-tinta bg-papel p-5">
          <p className="font-bold">{T.fondeo.aMedias}</p>
          <p className="cifras text-tinta-2">{formatearDolares(abierto.saldo)} · {T.fondeo.diaDe(abierto.dia, abierto.dias)}</p>
          <div className="flex flex-wrap gap-2">
            <Boton variante="principal" onClick={() => navegar("/fondeo/jugar")}>{T.fondeo.continuarCorto}</Boton>
            <Dialog.Root open={confirmar} onOpenChange={setConfirmar}>
              <Dialog.Trigger asChild><Boton variante="secundario">{T.fondeo.abandonar}</Boton></Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
                <Dialog.Content className="fixed inset-x-4 top-1/3 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
                  <Dialog.Title className="font-titular text-2xl leading-none">{T.fondeo.abandonarTitulo}</Dialog.Title>
                  <Dialog.Description className="text-sm text-tinta-2">{T.fondeo.abandonarTexto}</Dialog.Description>
                  <div className="flex flex-wrap gap-2">
                    <Boton variante="principal" onClick={() => void abandonar(abierto)}>{T.fondeo.abandonarConfirmar}</Boton>
                    <Dialog.Close asChild><Boton variante="secundario">{T.fondeo.seguir}</Boton></Dialog.Close>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
          {errorAbandonar && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.fondeo.errorAbandonar}</p>}
        </div>
      </section>
    );
  }

  return (
    <section className="pagina flex flex-col gap-6 py-6">
      {titulo}
      <section aria-labelledby="capital" className="flex flex-col gap-2">
        <h2 id="capital" className="etiqueta">{T.fondeo.capital}</h2>
        <div className="flex flex-wrap gap-2">
          {CAPITALES.map((c) => <Chip key={c} activo={capital === c} onClick={() => setCapital(c)}>{formatearDolares(c * 100)}</Chip>)}
        </div>
      </section>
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
      <section aria-labelledby="reglas" className="flex flex-col gap-2 rounded-2xl bg-hundido p-5">
        <h2 id="reglas" className="etiqueta">{T.fondeo.reglasTitulo}</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-tinta-2">
          {T.fondeo.reglas.map((r) => <li key={r}>{r}</li>)}
        </ul>
      </section>
      {error && <p role="alert" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{error}</p>}
      <Boton variante="principal" className="self-start" disabled={activos.length === 0 || creando} onClick={() => void empezar()}>
        {T.fondeo.empezar}
      </Boton>
      <Descargo />
    </section>
  );
}
