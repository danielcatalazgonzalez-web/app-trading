import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";

function suscribir(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}

/** Aviso fijo cuando no hay conexión (el navegador lo dice o fallan las peticiones), con las respuestas por enviar. */
export function AvisoConexion() {
  const { estado } = useMotor();
  const enLinea = useSyncExternalStore(suscribir, () => navigator.onLine);
  if (enLinea && !estado.sinConexion) return null;
  return (
    <div role="status" className="mx-auto mb-3 flex max-w-6xl items-center gap-2 rounded-lg bg-aviso-suave px-3 py-2 text-sm text-aviso">
      <WifiOff size={16} aria-hidden="true" />
      <span>{T.conexion.sinConexion}{estado.pendientes > 0 && ` · ${T.conexion.porEnviar(estado.pendientes)}`}</span>
    </div>
  );
}
