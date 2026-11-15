import { useRegisterSW } from "virtual:pwa-register/react";
import { T } from "../textos";
import { Boton } from "./Boton";

/** Registra el service worker (sin script en línea) y avisa cuando hay una versión nueva publicada. */
export function AvisoVersion() {
  const { needRefresh: [hayNueva], updateServiceWorker } = useRegisterSW();
  if (!hayNueva) return null;
  return (
    <div role="status" className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-tinta p-3 text-sm text-suelo shadow-flotante">
      {T.conexion.nuevaVersion}
      <Boton variante="principal" onClick={() => updateServiceWorker(true)}>{T.conexion.actualizar}</Boton>
    </div>
  );
}
