import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { type Acceso, obtenerAccesoCompartido } from "../acceso/acceso";
import { type Cliente, ErrorApi, type OpcionesCliente, crearCliente } from "../api/cliente";
import { PreparandoCuenta } from "../pantallas/PreparandoCuenta";
import { T } from "../textos";

const ContextoCliente = createContext<Cliente | null>(null);

export function useCliente(): Cliente {
  const cliente = useContext(ContextoCliente);
  if (!cliente) throw new Error("Falta ProveedorCuenta");
  return cliente;
}

export function mensajeDeError(error: unknown): string {
  if (error instanceof ErrorApi) {
    if (error.codigo === "red" || error.codigo === "tiempo") return T.cuenta.sinConexion;
    if (error.codigo === "acceso_caido") return T.cuenta.accesoCaido;
    if (error.codigo === "turnstile") return T.cuenta.turnstile;
  }
  return T.cuenta.error;
}

type Estado = { fase: "preparando" } | { fase: "lista"; cliente: Cliente } | { fase: "error"; mensaje: string };

const CLAVE_PREPARADA = "cuenta-preparada";
function cuentaYaPreparada(): boolean {
  try {
    return localStorage.getItem(CLAVE_PREPARADA) === "1";
  } catch {
    return false;
  }
}
function guardarCuentaPreparada(): void {
  try {
    localStorage.setItem(CLAVE_PREPARADA, "1");
  } catch {
    // sin almacenamiento: la próxima vez hará falta conexión para abrir
  }
}
const esPasajero = (error: unknown) => !(error instanceof ErrorApi) || error.pasajero;

export function ProveedorCuenta({ children, obtenerAcceso = obtenerAccesoCompartido, crearClienteCon = crearCliente }: {
  children: ReactNode;
  obtenerAcceso?: () => Promise<Acceso>;
  crearClienteCon?: (opciones: OpcionesCliente) => Cliente;
}) {
  const [estado, setEstado] = useState<Estado>({ fase: "preparando" });
  const [intento, setIntento] = useState(0);
  const turnstile = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    setEstado({ fase: "preparando" });
    (async () => {
      try {
        const acceso = await obtenerAcceso();
        const cliente: Cliente = crearClienteCon({
          pase: (forzar) => acceso.pase(forzar),
          darDeAlta: async () => cliente.alta(await acceso.tokenTurnstile(turnstile.current!)),
        });
        try {
          await cliente.yo();   // la primera vez provoca el alta (con Turnstile)
          guardarCuentaPreparada();
        } catch (error) {
          // Sin conexión, una cuenta ya preparada otras veces abre igual: se sigue con lo descargado.
          if (!(cuentaYaPreparada() && esPasajero(error))) throw error;
        }
        if (vivo) setEstado({ fase: "lista", cliente });
      } catch (error) {
        if (vivo) setEstado({ fase: "error", mensaje: mensajeDeError(error) });
      }
    })();
    return () => {
      vivo = false;
    };
  }, [obtenerAcceso, crearClienteCon, intento]);

  if (estado.fase !== "lista") {
    return <PreparandoCuenta error={estado.fase === "error" ? estado.mensaje : null}
      onReintentar={() => setIntento((i) => i + 1)} refTurnstile={turnstile} />;
  }
  return <ContextoCliente.Provider value={estado.cliente}>{children}</ContextoCliente.Provider>;
}
