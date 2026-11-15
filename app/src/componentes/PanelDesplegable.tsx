import { Dialog, Popover } from "radix-ui";
import type { ReactElement, ReactNode } from "react";
import { useEsMovil } from "../contexto/Preferencias";
import { T } from "../textos";

/** Panel de opciones: en el móvil sube desde abajo (hoja); en el ordenador cae bajo la fila que lo abre. */
export function PanelDesplegable({ titulo, abierto, onCambiar, disparador, children }: {
  titulo: string; abierto: boolean; onCambiar: (abierto: boolean) => void; disparador: ReactElement; children: ReactNode;
}) {
  const movil = useEsMovil();
  if (movil) {
    return (
      <Dialog.Root open={abierto} onOpenChange={onCambiar}>
        <Dialog.Trigger asChild>{disparador}</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
          <Dialog.Content aria-describedby={undefined}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-linea bg-papel p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-tinta">
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-linea" />
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="etiqueta">{titulo}</Dialog.Title>
              <Dialog.Close className="text-sm font-bold text-acento-texto">{T.comun.listo}</Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Popover.Root open={abierto} onOpenChange={onCambiar}>
      <Popover.Trigger asChild>{disparador}</Popover.Trigger>
      <Popover.Portal>
        {/* como mucho el alto que queda libre en la pantalla (con 22 activos el panel no cabe entero): lo demás se desplaza dentro */}
        <Popover.Content align="start" sideOffset={6} collisionPadding={8} aria-label={titulo}
          className="z-50 max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-linea bg-papel p-4 text-tinta shadow-flotante">
          <div className="mb-3 flex items-center justify-between">
            <p className="etiqueta">{titulo}</p>
            <Popover.Close className="text-sm font-bold text-acento-texto">{T.comun.listo}</Popover.Close>
          </div>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
