import { useEffect, useRef } from "react";
import { usePreferencias } from "../contexto/Preferencias";
import { leerPreferencias } from "../preferencias";
import { useCliente, useCuenta } from "./Cuenta";

export const ESPERA_GUARDAR = 2000;   // ms desde el último cambio
const CLAVE = "preferencias-sincronizadas";   // cuenta con la que este dispositivo ya se sincronizó

function sincronizadaCon(): string | null {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

/**
 * Preferencias en la cuenta (solo registrados).
 * - La primera vez en este dispositivo con esa cuenta (al entrar o al registrarse) mandan las de la cuenta; si no
 *   tiene, se suben las del dispositivo. Si el usuario cambia algo mientras llegan, gana su cambio.
 * - Después mandan las del dispositivo: cada cambio se guarda en la cuenta a los 2 s del último, y recargar nunca
 *   las pisa con una copia más vieja.
 * Si algo falla, se queda en el dispositivo: nunca molesta al usuario.
 */
export function SincronizarPreferencias() {
  const { estado } = useCuenta();
  const cliente = useCliente();
  const { preferencias, cambiar } = usePreferencias();
  const listo = useRef(false);
  const actuales = useRef(preferencias);
  actuales.current = preferencias;

  useEffect(() => {
    listo.current = false;
    if (estado.anonimo || !estado.id) return;
    if (sincronizadaCon() === estado.id) {
      listo.current = true;
      return;
    }
    let vivo = true;
    const alEmpezar = actuales.current;
    (async () => {
      try {
        const remotas = await cliente.preferencias();
        if (!vivo) return;
        if (remotas && actuales.current === alEmpezar) cambiar(leerPreferencias({ getItem: () => remotas }));
        else await cliente.guardarPreferencias(JSON.stringify(actuales.current));
        localStorage.setItem(CLAVE, estado.id);
      } catch {
        // sin conexión o sin cuenta: se sigue con las del dispositivo y se reintenta la próxima vez
      }
      if (vivo) listo.current = true;
    })();
    return () => {
      vivo = false;
    };
  }, [estado.anonimo, estado.id, cliente, cambiar]);

  useEffect(() => {
    if (!listo.current || estado.anonimo) return;
    const reloj = setTimeout(() => void cliente.guardarPreferencias(JSON.stringify(preferencias)).catch(() => {}), ESPERA_GUARDAR);
    return () => clearTimeout(reloj);
  }, [preferencias, estado.anonimo, cliente]);

  return null;
}
