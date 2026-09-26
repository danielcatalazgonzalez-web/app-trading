import { Dialog } from "radix-ui";
import { useState } from "react";
import { ErrorAccesoReciente } from "../acceso/acceso";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { useCuenta } from "./Cuenta";

const PALABRA = "BORRAR";

/** «Borrar mi cuenta» (o «Borrar mis datos» para el invitado), con confirmación escribiendo BORRAR. */
export function BorrarCuenta({ invitado }: { invitado: boolean }) {
  const { borrar } = useCuenta();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmar() {
    setOcupado(true);
    setError(null);
    try {
      await borrar();   // al terminar, la app vuelve a la bienvenida
    } catch (e) {
      setError(e instanceof ErrorAccesoReciente ? T.borrar.accesoReciente : T.borrar.error);
      setOcupado(false);
    }
  }

  return (
    <Dialog.Root open={abierto} onOpenChange={(a) => { setAbierto(a); setTexto(""); setError(null); }}>
      <Dialog.Trigger asChild>
        <Boton variante="fantasma" className="text-baja">{invitado ? T.borrar.datos : T.borrar.cuenta}</Boton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-tinta/50" />
        <Dialog.Content className="fixed inset-x-4 top-1/4 z-50 mx-auto flex max-w-sm flex-col gap-4 rounded-2xl bg-papel p-5 text-tinta">
          <Dialog.Title className="font-titular text-2xl leading-none">{invitado ? T.borrar.tituloDatos : T.borrar.titulo}</Dialog.Title>
          <Dialog.Description className="text-sm text-tinta-2">{T.borrar.texto}</Dialog.Description>
          <label className="flex flex-col gap-1 text-sm">
            {T.borrar.confirmar}
            <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" spellCheck={false}
              className="rounded-xl border border-linea bg-papel px-3 py-2 font-bold tracking-widest" />
          </label>
          {error && <p role="alert" className="rounded-xl bg-baja-suave p-3 text-sm text-baja">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Boton variante="principal" className="bg-baja" disabled={texto !== PALABRA || ocupado} onClick={() => void confirmar()}>{T.borrar.boton}</Boton>
            <Dialog.Close asChild><Boton variante="secundario">{T.borrar.cancelar}</Boton></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
