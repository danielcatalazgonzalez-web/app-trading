import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type Acceso, ErrorCancelado, type ResultadoRegistro, obtenerAccesoCompartido } from "../acceso/acceso";
import { type Cliente, ErrorApi, type OpcionesCliente, crearCliente } from "../api/cliente";
import type { Yo } from "../api/tipos";
import { limpiarDispositivo } from "./limpieza";
import { PreparandoCuenta } from "../pantallas/PreparandoCuenta";
import { T } from "../textos";

const ContextoCliente = createContext<Cliente | null>(null);

export interface EstadoCuenta {
  id: string;
  anonimo: boolean;
  email: string | null;
  nombre: string | null;
  respondidos: number;
  mayorEdad: boolean;
}
/** Cómo acabó un registro: cuenta nueva, entrada en una que ya existía (con fusión), correo enviado o cancelado. */
export type FinRegistro = "creada" | "entrada" | "enlace_enviado" | "cancelado";
export interface ValorCuenta {
  estado: EstadoCuenta;
  refrescar(): Promise<void>;
  registrar(modo: "google" | { email: string }): Promise<FinRegistro>;
  completarEnlace(url: string, email?: string | null): Promise<FinRegistro>;
  cerrarSesion(): Promise<void>;
  borrar(): Promise<void>;
}
const ContextoCuenta = createContext<ValorCuenta | null>(null);

export function useCuenta(): ValorCuenta {
  const valor = useContext(ContextoCuenta);
  if (!valor) throw new Error("Falta ProveedorCuenta");
  return valor;
}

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

type Estado = { fase: "preparando" } | { fase: "lista"; cliente: Cliente; acceso: Acceso; yo: Yo | null } | { fase: "error"; mensaje: string };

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
        let yo: Yo | null = null;
        try {
          yo = await cliente.yo();   // la primera vez provoca el alta (con Turnstile)
          guardarCuentaPreparada();
        } catch (error) {
          // Sin conexión, una cuenta ya preparada otras veces abre igual: se sigue con lo descargado.
          if (!(cuentaYaPreparada() && esPasajero(error))) throw error;
        }
        if (vivo) setEstado({ fase: "lista", cliente, acceso, yo });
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
  return (
    <ContextoCliente.Provider value={estado.cliente}>
      <CuentaLista cliente={estado.cliente} acceso={estado.acceso} yoInicial={estado.yo}>{children}</CuentaLista>
    </ContextoCliente.Provider>
  );
}

/** Estado de la cuenta ya preparada: invitado o registrado, contador y acciones de registro, salida y borrado. */
function CuentaLista({ cliente, acceso, yoInicial, children }: { cliente: Cliente; acceso: Acceso; yoInicial: Yo | null; children: ReactNode }) {
  const [yo, setYo] = useState(yoInicial);
  const refrescar = useCallback(async () => setYo(await cliente.yo()), [cliente]);

  const valor = useMemo<ValorCuenta>(() => {
    async function tras(r: ResultadoRegistro): Promise<FinRegistro> {
      await acceso.pase(true);   // el servidor tiene que ver el pase nuevo, ya con Google o email
      if (r.tipo === "existente") await cliente.fusionar(r.paseInvitado);
      await cliente.confirmarEdad();
      await refrescar();
      return r.tipo === "existente" ? "entrada" : "creada";
    }
    const datos = acceso.datos();
    return {
      estado: {
        id: yo?.id ?? "",
        anonimo: yo?.anonimo ?? datos.anonimo, email: datos.email, nombre: datos.nombre,
        respondidos: yo?.respondidos ?? 0, mayorEdad: yo?.mayorEdad ?? false,
      },
      refrescar,
      async registrar(modo) {
        let r: ResultadoRegistro | null;
        try {
          r = modo === "google" ? await acceso.registrarConGoogle() : await acceso.enviarEnlaceEmail(modo.email);
        } catch (e) {
          if (e instanceof ErrorCancelado) return "cancelado";
          throw e;
        }
        return r === null ? "enlace_enviado" : tras(r);
      },
      completarEnlace: async (url, email = null) => tras(await acceso.completarEnlaceEmail(url, email)),
      async cerrarSesion() {
        await acceso.cerrarSesion();
        await limpiarDispositivo();
        window.location.assign("/bienvenida");
      },
      // Primero los datos del servidor (lo importante); después la cuenta de acceso y el dispositivo.
      async borrar() {
        await cliente.borrarCuenta();
        await acceso.borrarAcceso();
        await limpiarDispositivo();
        window.location.assign("/bienvenida");
      },
    };
  }, [yo, acceso, cliente, refrescar]);

  return <ContextoCuenta.Provider value={valor}>{children}</ContextoCuenta.Provider>;
}
