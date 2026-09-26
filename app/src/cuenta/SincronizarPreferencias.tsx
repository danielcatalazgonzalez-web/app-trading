import { useEffect, useRef } from "react";
import { usePreferencias } from "../contexto/Preferencias";
import { leerPreferencias } from "../preferencias";
import { useCliente, useCuenta } from "./Cuenta";

export const ESPERA_GUARDAR = 2000;   // ms desde el último cambio

/**
 * Preferencias en la cuenta (solo registrados): al entrar mandan las de la cuenta (o se suben las del dispositivo
 * si la cuenta no tiene); después, cada cambio se guarda en la cuenta a los 2 s del último. Si falla, se queda en el
 * dispositivo: nunca molesta al usuario.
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
    if (estado.anonimo) return;
    let vivo = true;
    (async () => {
      try {
        const remotas = await cliente.preferencias();
        if (!vivo) return;
        if (remotas) cambiar(leerPreferencias({ getItem: () => remotas }));
        else await cliente.guardarPreferencias(JSON.stringify(actuales.current));
      } catch {
        // sin conexión o sin cuenta: se sigue con las del dispositivo
      }
      if (vivo) listo.current = true;
    })();
    return () => {
      vivo = false;
    };
  }, [estado.anonimo, cliente, cambiar]);

  useEffect(() => {
    if (!listo.current || estado.anonimo) return;
    const reloj = setTimeout(() => void cliente.guardarPreferencias(JSON.stringify(preferencias)).catch(() => {}), ESPERA_GUARDAR);
    return () => clearTimeout(reloj);
  }, [preferencias, estado.anonimo, cliente]);

  return null;
}
