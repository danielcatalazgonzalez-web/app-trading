import { Dialog } from "radix-ui";
import { type ReactElement, useEffect, useState } from "react";
import { Link } from "react-router";
import type { Privacidad } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";
import { CampoApodo } from "./CampoApodo";

/**
 * La ventanita para elegir el apodo sin salir de la pantalla (arreglo 7): la oferta de Rankings y los avisos del torneo,
 * los duelos y Perfil, cada uno con su título. Con `disparador`, se abre con él y, al cerrarla, el foco vuelve a él; sin
 * él, la abre quien la usa (`abierto`). Sin la privacidad, la pide al abrirse y, si ya hay apodo, llama a `onGuardado`
 * con ella y se cierra.
 */
export function DialogoApodo({ titulo, disparador, privacidad, abierto, onCambiar, onGuardado }: {
  titulo: string; disparador?: ReactElement; privacidad?: Privacidad | null;
  abierto?: boolean; onCambiar?: (abierto: boolean) => void; onGuardado: (p: Privacidad) => void;
}) {
  const [propio, setPropio] = useState(false);
  const cambiar = (a: boolean) => {
    setPropio(a);
    onCambiar?.(a);
  };
  return (
    <Dialog.Root open={abierto ?? propio} onOpenChange={cambiar}>
      {disparador && <Dialog.Trigger asChild>{disparador}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
        <Dialog.Content className="fixed inset-x-4 top-1/4 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-linea bg-papel p-5 text-tinta">
          <Dialog.Title className="font-titular text-2xl leading-none">{titulo}</Dialog.Title>
          <Dialog.Description className="text-sm text-tinta-2">{T.apodo.dialogoTexto}</Dialog.Description>
          <Campo privacidad={privacidad} onGuardado={(p) => { cambiar(false); onGuardado(p); }} />
          <Link to="/legal/privacidad#apodos" onClick={() => cambiar(false)} className="self-start text-xs text-gris underline underline-offset-2 hover:text-tinta">{T.legal.apodos}</Link>
          <Dialog.Close asChild><Boton variante="fantasma" className="self-start">{T.apodo.ahoraNo}</Boton></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** El campo con la privacidad que llega o, si no, la que pide: se monta al abrirse la ventanita y la pide cada vez. */
function Campo({ privacidad, onGuardado }: { privacidad?: Privacidad | null; onGuardado: (p: Privacidad) => void }) {
  const cliente = useCliente();
  const [pedida, setPedida] = useState<Privacidad | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);

  // sin `onGuardado` en las dependencias, a propósito (solo llama a setters estables): con él, se pediría en cada render
  useEffect(() => {
    if (privacidad) return;
    let vivo = true;
    setPedida("cargando");
    cliente.privacidad().then((p) => {
      if (!vivo) return;
      // ya con apodo (elegido en otra pestaña u otro dispositivo, o no llegó lo de después de guardarlo), no hay nada que
      // elegir: la ventanita es para el primero. Quien la abrió se pone al día, como al guardar, y se cierra.
      if (p.apodo !== null) onGuardado(p);
      else setPedida(p);
    }).catch(() => vivo && setPedida("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, privacidad, intento]);

  const p = privacidad ?? pedida;
  if (p === "cargando") return <div role="status" aria-label={T.apodo.cargando} className="h-10 animate-pulse rounded-xl bg-hundido" />;
  if (p === "error") {
    return (
      <>
        <p role="alert" className="text-sm text-baja">{T.apodo.errorCargar}</p>
        <Boton variante="tinta" className="self-start" onClick={() => setIntento((i) => i + 1)}>{T.comun.reintentar}</Boton>
      </>
    );
  }
  return <CampoApodo privacidad={p} onGuardado={onGuardado} />;
}
