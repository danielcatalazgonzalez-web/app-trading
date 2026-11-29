import { fechaUtc } from "@app/nucleo";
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
  /** Invitado que aún no ha confirmado «Tengo 18 años o más»: no juega hasta hacerlo (en la bienvenida). */
  faltaEdad: boolean;
}
/** Cómo acabó un registro: cuenta nueva, entrada en una que ya existía (con fusión), correo enviado o cancelado. */
export type FinRegistro = "creada" | "entrada" | "enlace_enviado" | "cancelado";
export interface ValorCuenta {
  estado: EstadoCuenta;
  refrescar(): Promise<void>;
  /** El invitado confirma la edad. Sin conexión queda pendiente y se reintenta; nunca falla. */
  confirmarEdad(): Promise<void>;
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

/** Sin red: del cliente de la API o del acceso (Firebase o el de mentira en local), que no pasa por él. */
export function esSinConexion(error: unknown): boolean {
  if (error instanceof ErrorApi) return error.codigo === "red" || error.codigo === "tiempo";
  return error instanceof TypeError || (error as { code?: unknown } | null)?.code === "auth/network-request-failed";
}

export function mensajeDeError(error: unknown): string {
  if (esSinConexion(error)) return T.cuenta.sinConexion;
  if (error instanceof ErrorApi) {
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

const PENDIENTE_FUSION = "fusion-pendiente";
const PENDIENTE_EDAD = "edad-pendiente";
const VIDA_PASE = 55 * 60 * 1000;   // el pase del invitado vale 1 hora

function guardar(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // sin almacenamiento: no se podrá reintentar, pero el intento de ahora sigue
  }
}
function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function quitar(clave: string) {
  try {
    localStorage.removeItem(clave);
  } catch {
    // nada que quitar
  }
}

/** Fusiona y borra la pendiente; si el servidor rechaza el pase (400), la pendiente ya no sirve y también se borra. */
async function fusionarPendiente(cliente: Cliente, pase: string): Promise<void> {
  try {
    await cliente.fusionar(pase);
    quitar(PENDIENTE_FUSION);
  } catch (e) {
    if (e instanceof ErrorApi && e.estado === 400) quitar(PENDIENTE_FUSION);
    throw e;
  }
}

/** Reintenta la fusión (solo con cuenta) y la edad que quedaron pendientes; devuelve si se completó algo. */
async function reintentarPendientes(cliente: Cliente, anonimo: boolean): Promise<boolean> {
  let hubo = false;
  const fusion = anonimo ? null : leer(PENDIENTE_FUSION);
  if (fusion) {
    try {
      const { pase, caduca } = JSON.parse(fusion) as { pase: string; caduca: number };
      if (caduca < Date.now()) quitar(PENDIENTE_FUSION);
      else {
        await fusionarPendiente(cliente, pase);
        hubo = true;
      }
    } catch {
      // sin conexión: se reintentará la próxima vez
    }
  }
  if (leer(PENDIENTE_EDAD)) {
    await cliente.confirmarEdad().then(() => {
      quitar(PENDIENTE_EDAD);
      hubo = true;
    }, () => {});
  }
  return hubo;
}

/** Estado de la cuenta ya preparada: invitado o registrado, contador y acciones de registro, salida y borrado. */
function CuentaLista({ cliente, acceso, yoInicial, children }: { cliente: Cliente; acceso: Acceso; yoInicial: Yo | null; children: ReactNode }) {
  const [yo, setYo] = useState(yoInicial);
  // el día (UTC) del último «yo»: cada GET /api/yo apunta la visita del día (medición del hito 11)
  const diaYo = useRef(fechaUtc(Date.now()));
  const refrescar = useCallback(async () => {
    diaYo.current = fechaUtc(Date.now());
    setYo(await cliente.yo());
  }, [cliente]);

  // Quien deja la app abierta y vuelve otro día sin recargar también cuenta como visita (revisión final del hito 11).
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible" && fechaUtc(Date.now()) !== diaYo.current) void refrescar().catch(() => {});
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [refrescar]);

  // Lo que quedó a medias de un registro o de la edad del invitado (sin conexión, por ejemplo) se reintenta al volver.
  const [edadPendiente, setEdadPendiente] = useState(() => leer(PENDIENTE_EDAD) !== null);
  useEffect(() => {
    if (!yo) return;
    let vivo = true;
    void reintentarPendientes(cliente, yo.anonimo).then(async (hubo) => {
      // la edad deja de estar pendiente cuando ya se tiene el «yo» que la trae, no antes (no salta la barrera del Marco)
      if (vivo && hubo) await refrescar().catch(() => {});
      if (vivo) setEdadPendiente(leer(PENDIENTE_EDAD) !== null);
    });
    return () => {
      vivo = false;
    };
  }, [yo?.anonimo, cliente, refrescar]);

  const valor = useMemo<ValorCuenta>(() => {
    /**
     * Tras vincular o entrar: el pase nuevo, la fusión (si la cuenta ya existía) y la edad. La fusión y la edad
     * se guardan como pendientes antes de intentarlo, para que un fallo de red no pierda lo jugado como invitado.
     */
    async function tras(r: ResultadoRegistro): Promise<FinRegistro> {
      guardar(PENDIENTE_EDAD, "1");
      if (r.tipo === "existente") guardar(PENDIENTE_FUSION, JSON.stringify({ pase: r.paseInvitado, caduca: Date.now() + VIDA_PASE }));
      try {
        await acceso.pase(true);   // el servidor tiene que ver el pase nuevo, ya con Google o email
        if (r.tipo === "existente") await fusionarPendiente(cliente, r.paseInvitado);
        await cliente.confirmarEdad().then(() => quitar(PENDIENTE_EDAD), () => {});   // si falla, se reintenta después
      } finally {
        await refrescar().catch(() => {});
      }
      return r.tipo === "existente" ? "entrada" : "creada";
    }
    const datos = acceso.datos();
    return {
      estado: {
        id: yo?.id ?? "",
        anonimo: yo?.anonimo ?? datos.anonimo, email: datos.email, nombre: datos.nombre,
        respondidos: yo?.respondidos ?? 0, mayorEdad: yo?.mayorEdad ?? false,
        // sin «yo» (abierta sin conexión) no se sabe: no se bloquea a nadie; pendiente de enviar ya cuenta como hecha
        faltaEdad: yo !== null && yo.anonimo && !yo.mayorEdad && !edadPendiente,
      },
      refrescar,
      async confirmarEdad() {
        guardar(PENDIENTE_EDAD, "1");
        setEdadPendiente(true);
        try {
          await cliente.confirmarEdad();
          quitar(PENDIENTE_EDAD);
          setYo((y) => (y ? { ...y, mayorEdad: true } : y));
          setEdadPendiente(false);
        } catch {
          // sin conexión: queda pendiente y se reintenta al volver a abrir
        }
      },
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
      // Primero los datos del servidor (lo importante); después la cuenta de acceso y el dispositivo. El dispositivo se
      // limpia aunque falle el acceso (con email, Firebase puede pedir volver a entrar): los datos ya no están, y la copia
      // local tampoco debe quedarse (auditoría del 2026-11-04, §3.1.4).
      async borrar() {
        await cliente.borrarCuenta();
        try {
          await acceso.borrarAcceso();
        } finally {
          await limpiarDispositivo();
        }
        window.location.assign("/bienvenida");
      },
    };
  }, [yo, edadPendiente, acceso, cliente, refrescar]);

  return <ContextoCuenta.Provider value={valor}>{children}</ContextoCuenta.Provider>;
}
