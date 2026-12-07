import { useEffect, useRef } from "react";
import { usePreferencias } from "../contexto/Preferencias";
import { leerPreferencias } from "../preferencias";
import { useCliente, useCuenta } from "./Cuenta";

export const ESPERA_GUARDAR = 2000;   // ms desde el último cambio
const CLAVE = "preferencias-sincronizadas";   // cuenta con la que este dispositivo ya se sincronizó
// lo último que se guardó en la cuenta (o que llegó de ella) desde este dispositivo, con su cuenta
const EN_LA_CUENTA = "preferencias-en-la-cuenta";

function sincronizadaCon(): string | null {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

function enLaCuenta(cuenta: string): string | null {
  try {
    const apunte = JSON.parse(localStorage.getItem(EN_LA_CUENTA) ?? "null") as { cuenta?: unknown; json?: unknown } | null;
    return apunte?.cuenta === cuenta && typeof apunte.json === "string" ? apunte.json : null;
  } catch {
    return null;
  }
}

function apuntarEnLaCuenta(cuenta: string, json: string): void {
  try {
    localStorage.setItem(EN_LA_CUENTA, JSON.stringify({ cuenta, json }));
  } catch {
    // sin almacenamiento: la próxima vez se vuelven a subir, como si nada
  }
}

/**
 * Preferencias en la cuenta (solo registrados).
 * - La primera vez en este dispositivo con esa cuenta (al entrar o al registrarse) mandan las de la cuenta; si no
 *   tiene, se suben las del dispositivo. Si el usuario cambia algo mientras llegan, gana su cambio.
 * - Después mandan las del dispositivo: cada cambio se guarda en la cuenta a los 2 s del último, y recargar nunca
 *   las pisa con una copia más vieja.
 * - Lo que la cuenta ya tiene no se vuelve a guardar: cada guardado es una escritura en la base de datos, y abrir la
 *   app sin cambiar nada no debe gastarlas (simulación de carga del 2026-12-07).
 * Si algo falla, se queda en el dispositivo: nunca molesta al usuario, y se reintenta la próxima vez que se abra.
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
        if (remotas && actuales.current === alEmpezar) {
          const nuevas = leerPreferencias({ getItem: () => remotas });
          apuntarEnLaCuenta(estado.id, JSON.stringify(nuevas));
          cambiar(nuevas);
        } else {
          const json = JSON.stringify(actuales.current);
          await cliente.guardarPreferencias(json);
          apuntarEnLaCuenta(estado.id, json);
        }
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
    if (!listo.current || estado.anonimo || !estado.id) return;
    const json = JSON.stringify(preferencias);
    if (json === enLaCuenta(estado.id)) return;
    const cuenta = estado.id;
    const reloj = setTimeout(() => {
      void cliente.guardarPreferencias(json).then(() => apuntarEnLaCuenta(cuenta, json), () => {});
    }, ESPERA_GUARDAR);
    return () => clearTimeout(reloj);
  }, [preferencias, estado.anonimo, estado.id, cliente]);

  return null;
}
