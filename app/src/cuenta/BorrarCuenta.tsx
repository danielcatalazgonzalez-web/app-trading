import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { ErrorAccesoReciente, ErrorIdentificacionCaducada } from "../acceso/acceso";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { useCuenta } from "./Cuenta";

const PALABRA = "BORRAR";

/** «identificar»: volver a entrar (Google) o pedir el enlace (email); «enviado»: esperando a que se abra; «confirmar»: BORRAR. */
type Fase = "identificar" | "enviado" | "confirmar";

/**
 * «Borrar mi cuenta» (solo con cuenta registrada; decisión del 2026-10-12, diseño del 3b): primero se vuelve a
 * identificar, con Google o con un enlace nuevo a su email, y después confirma escribiendo BORRAR. Al abrir ese enlace,
 * /acceso/email vuelve aquí con `state.borrar = "confirmar"` y el diálogo se abre en BORRAR.
 */
export function BorrarCuenta() {
  const { borrar, reidentificar, estado, preparada } = useCuenta();
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const desdeEnlace = (ubicacion.state as { borrar?: string } | null)?.borrar === "confirmar";
  // con el estado inicial: al limpiar el historial (abajo) `desdeEnlace` pasa a false y el diálogo sigue abierto
  const [abierto, setAbierto] = useState(desdeEnlace);
  const [fase, setFase] = useState<Fase>(desdeEnlace ? "confirmar" : "identificar");
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conEmail = estado.proveedor === "email";

  // el aviso del enlace se usa una vez: si se quedara en el historial, recargar volvería a abrir BORRAR (revisión final)
  useEffect(() => {
    if (desdeEnlace) navegar(ubicacion.pathname, { replace: true, state: null });
  }, [desdeEnlace, navegar, ubicacion.pathname]);

  function cambiarAbierto(a: boolean) {
    setAbierto(a);
    setTexto("");
    setError(null);
    setFase("identificar");
  }

  async function identificar() {
    setOcupado(true);
    setError(null);
    try {
      const r = await reidentificar();
      if (r === "listo") setFase("confirmar");
      if (r === "enlace_enviado") setFase("enviado");
    } catch {
      setError(T.borrar.errorIdentificar);   // aún no se ha intentado borrar nada
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    setOcupado(true);
    setError(null);
    try {
      await borrar();   // al terminar, la app vuelve a la bienvenida
    } catch (e) {
      if (e instanceof ErrorIdentificacionCaducada) {
        setFase("identificar");
        setTexto("");
        setError(T.borrar.caducada);
      } else {
        setError(e instanceof ErrorAccesoReciente ? T.borrar.accesoReciente : T.borrar.error);
      }
      setOcupado(false);
    }
  }

  return (
    <Dialog.Root open={abierto} onOpenChange={cambiarAbierto}>
      <Dialog.Trigger asChild>
        <Boton variante="fantasma" className="text-baja">{T.borrar.cuenta}</Boton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
        <Dialog.Content className="fixed inset-x-4 top-1/4 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
          <Dialog.Title className="font-titular text-2xl leading-none">{T.borrar.titulo}</Dialog.Title>
          <Dialog.Description className="text-sm text-tinta-2">{T.borrar.texto}</Dialog.Description>
          {fase === "identificar" && <p className="text-sm">{T.borrar.antes}</p>}
          {fase === "enviado" && <p role="status" className="text-sm">{T.borrar.enviado(estado.email)}</p>}
          {fase === "confirmar" && (
            <label className="flex flex-col gap-1 text-sm">
              {T.borrar.confirmar}
              <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" spellCheck={false} autoFocus
                className="rounded-xl border border-linea-fuerte bg-papel px-3 py-2 font-bold tracking-widest" />
            </label>
          )}
          {error && <p role="alert" className="rounded-xl bg-baja-suave p-3 text-sm text-baja">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {fase === "identificar" && (
              // la ventana de Google tiene que abrirse en el mismo toque: espera a que el acceso haya llegado
              <Boton variante="principal" disabled={ocupado || !preparada} onClick={() => void identificar()}>
                {conEmail ? T.borrar.conEmail : T.borrar.conGoogle}
              </Boton>
            )}
            {fase === "confirmar" && (
              <Boton variante="principal" className="bg-baja" disabled={texto !== PALABRA || ocupado} onClick={() => void confirmar()}>
                {T.borrar.boton}
              </Boton>
            )}
            <Dialog.Close asChild>
              <Boton variante="secundario">{fase === "enviado" ? T.borrar.cerrar : T.borrar.cancelar}</Boton>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
