import { fechaUtc } from "@app/nucleo";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type Acceso, ErrorCancelado, ErrorIdentificacionCaducada, type ResultadoRegistro, obtenerAccesoCompartido } from "../acceso/acceso";
import { type Cliente, ErrorApi, type OpcionesCliente, crearCliente } from "../api/cliente";
import type { Yo } from "../api/tipos";
import { bienvenidaVista } from "./bienvenida";
import { limpiarDispositivo } from "./limpieza";
import { PreparandoCuenta } from "../pantallas/PreparandoCuenta";
import { T } from "../textos";
import { trasPintar } from "../utilidades/trasPintar";

const ContextoCliente = createContext<Cliente | null>(null);

export interface EstadoCuenta {
  id: string;
  anonimo: boolean;
  email: string | null;
  nombre: string | null;
  /** Con qué se registró (para volver a identificarse antes de borrar). */
  proveedor: "google" | "email" | null;
  respondidos: number;
  mayorEdad: boolean;
  /** Invitado que aún no ha confirmado «Tengo 18 años o más»: no juega hasta hacerlo (en la bienvenida). */
  faltaEdad: boolean;
}
/** Cómo acabó un registro: cuenta nueva, entrada en una que ya existía (con fusión), correo enviado o cancelado. */
export type FinRegistro = "creada" | "entrada" | "enlace_enviado" | "cancelado";
export interface ValorCuenta {
  estado: EstadoCuenta;
  /**
   * El acceso ha llegado y la cuenta está dada de alta. Antes, la app ya se ve (con el «yo» provisional), pero registrarse
   * o entrar espera: la ventana de Google tiene que abrirse en el mismo toque (en la bienvenida y en PanelRegistro, su
   * botón espera y dice «Preparando…»; el email espera dentro de `registrar`).
   */
  preparada: boolean;
  /**
   * Que la cuenta se prepare ya si aún no se ha pedido. En un dispositivo nuevo no se prepara al abrir, sino cuando algo
   * la necesita: una petición a la API, el acceso o esto (la casilla de edad de la bienvenida, al marcarla, y el panel de
   * registro, al abrirse).
   */
  prepararCuenta(): void;
  refrescar(): Promise<void>;
  /** El invitado confirma la edad. Sin conexión queda pendiente y se reintenta; nunca falla. */
  confirmarEdad(): Promise<void>;
  registrar(modo: "google" | { email: string }): Promise<FinRegistro>;
  completarEnlace(url: string, email?: string | null): Promise<FinRegistro>;
  cerrarSesion(): Promise<void>;
  /** Volver a identificarse antes de borrar: Google al momento, email con un enlace; «cancelado» si se cierra Google. */
  reidentificar(): Promise<"listo" | "enlace_enviado" | "cancelado">;
  completarReidentificacion(url: string, email?: string | null): Promise<void>;
  /** Con la identificación de hace menos de 5 minutos (si no, ErrorIdentificacionCaducada y no se borra nada). */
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

type Estado = { fase: "preparando" } | { fase: "lista"; yo: Yo | null } | { fase: "error"; mensaje: string };

/** Una promesa que se cumple desde fuera (el acceso, el alta). */
function diferida<T>() {
  let cumplir!: (valor: T) => void;
  const promesa = new Promise<T>((r) => { cumplir = r; });
  return { promesa, cumplir };
}

/**
 * Lo que espera el arranque antes de entrar en el acceso y dar de alta la cuenta: en un dispositivo nuevo, a que algo la
 * necesite (prueba en el navegador del 2026-12-07, punto 8: cada visita que solo miraba la bienvenida creaba un invitado
 * y escribía 11 filas). `alAbrirse` se cumple al abrirla, y abrirla otra vez no hace nada; `estaAbierta()` dice cómo está
 * al llamarla, no al pintar.
 */
function crearPuerta(abiertaYa: boolean) {
  const { promesa, cumplir } = diferida<void>();
  let abierta = false;
  const abrir = () => {
    if (abierta) return;
    abierta = true;
    cumplir();
  };
  if (abiertaYa) abrir();
  return { alAbrirse: promesa, estaAbierta: () => abierta, abrir };
}

/**
 * El último «yo» de este dispositivo, para pintar la app al abrirla sin esperar al acceso ni a la API (brief de calidad:
 * el LCP en el móvil). No es nada que no sepa ya quien tiene el móvil, y se borra con el resto al cerrar sesión.
 */
const CLAVE_YO = "cuenta-yo";
function yoGuardado(): Yo | null {
  // se borra junto con «cuenta-preparada» al cerrar sesión; sin ella, este «yo» lo volvió a escribir otra pestaña que
  // seguía abierta con la cuenta de antes, y no vale (revisión final)
  if (!cuentaYaPreparada()) return null;
  try {
    const yo = JSON.parse(localStorage.getItem(CLAVE_YO) ?? "null") as Partial<Yo> | null;
    if (yo && typeof yo.id === "string" && yo.id && typeof yo.anonimo === "boolean" && typeof yo.respondidos === "number"
      && typeof yo.mayorEdad === "boolean") return { id: yo.id, anonimo: yo.anonimo, respondidos: yo.respondidos, mayorEdad: yo.mayorEdad };
  } catch {
    // guardado roto o almacenamiento bloqueado: como si no hubiera
  }
  return null;
}
function guardarYo(yo: Yo): void {
  try {
    localStorage.setItem(CLAVE_YO, JSON.stringify({ id: yo.id, anonimo: yo.anonimo, respondidos: yo.respondidos, mayorEdad: yo.mayorEdad }));
  } catch {
    // sin almacenamiento: la próxima vez se espera al acceso, como antes
  }
}
/** Quien llega por primera vez a este dispositivo: un invitado que aún no ha confirmado la edad (va a la bienvenida). */
const YO_NUEVO: Yo = { id: "", anonimo: true, respondidos: 0, mayorEdad: false };
/** Con qué «yo» se pinta la app mientras llegan el acceso y la API; una cuenta preparada sin «yo» guardado espera (null). */
function yoProvisional(): Yo | null {
  return yoGuardado() ?? (cuentaYaPreparada() ? null : YO_NUEVO);
}

/**
 * El acceso que aún no ha llegado (Firebase tarda: su código, la cuenta anónima, Turnstile): lo que se le pide espera a
 * que llegue y, si ya llegó, va directo (abrir la ventana de Google tiene que salir del mismo toque). Registrarse o entrar
 * espera además al alta del invitado: si cambiara de cuenta antes, el alta saldría con el pase de la otra (revisión final).
 * Lo que se le pide necesita la cuenta: en un dispositivo nuevo, la pide (`pedir`, que no espera a nada).
 */
function accesoDiferido(promesa: Promise<Acceso>, alta: Promise<void>, provisional: Yo | null, pedir: () => void): Acceso {
  let real: Acceso | null = null;
  let dadaDeAlta = false;
  void promesa.then((a) => { real = a; });
  void alta.then(() => { dadaDeAlta = true; });
  const con = <R,>(hacer: (a: Acceso) => Promise<R>): Promise<R> => {
    pedir();
    return real ? hacer(real) : promesa.then(hacer);
  };
  const conAlta = <R,>(hacer: (a: Acceso) => Promise<R>): Promise<R> => {
    pedir();
    return real && dadaDeAlta ? hacer(real) : Promise.all([promesa, alta]).then(([a]) => hacer(a));
  };
  return {
    iniciar: () => con((a) => a.iniciar()),
    pase: (forzar) => con((a) => a.pase(forzar)),
    tokenTurnstile: (contenedor) => con((a) => a.tokenTurnstile(contenedor)),
    datos: () => real?.datos() ?? { anonimo: provisional?.anonimo ?? true, email: null, nombre: null, proveedor: null },
    registrarConGoogle: () => conAlta((a) => a.registrarConGoogle()),
    enviarEnlaceEmail: (email) => conAlta((a) => a.enviarEnlaceEmail(email)),
    completarEnlaceEmail: (url, email) => conAlta((a) => a.completarEnlaceEmail(url, email)),
    cerrarSesion: () => con((a) => a.cerrarSesion()),
    // la ventana de Google tiene que abrirse en el mismo toque: el botón espera a `preparada`, como el registro
    reidentificar: () => con((a) => a.reidentificar()),
    completarReidentificacion: (url, email) => con((a) => a.completarReidentificacion(url, email)),
    identificacionReciente: () => con((a) => a.identificacionReciente()),
    borrarAcceso: () => con((a) => a.borrarAcceso()),
  };
}

/**
 * El cliente que usa la app: cada petición espera a que el arranque haya pedido el primer «yo», que es el que da de alta
 * la cuenta nueva (con Turnstile). Así hay una sola alta, aunque las pantallas pidan cosas desde el primer momento. En un
 * dispositivo nuevo, la primera petición es la que pide la cuenta (`pedir`): al empezar a jugar o al confirmar la edad.
 */
function esperandoAlAlta(alta: Promise<void>, cliente: Cliente, pedir: () => void): Cliente {
  const envueltos = new Map<PropertyKey, unknown>();
  return new Proxy(cliente, {
    get(objetivo, clave, receptor) {
      const valor: unknown = Reflect.get(objetivo, clave, receptor);
      if (typeof valor !== "function") return valor;
      if (!envueltos.has(clave)) {
        envueltos.set(clave, async (...args: unknown[]) => {
          pedir();
          await alta;
          return (valor as (...a: unknown[]) => unknown).apply(objetivo, args);
        });
      }
      return envueltos.get(clave);
    },
  });
}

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

  /*
   * Cada intento: el acceso y el alta que llegarán, el cliente de la app (espera al alta) y el «yo» con el que pintar
   * mientras tanto. La app se pinta al momento con ese «yo» (el último guardado o, en un dispositivo nuevo, el de un
   * invitado nuevo) en lugar de «Preparando tu cuenta…» hasta tener acceso y API (brief de calidad: el LCP en el móvil).
   * Y la puerta: un dispositivo que ya tiene cuenta, o que ya eligió en la bienvenida, la prepara al abrir, como siempre;
   * uno nuevo, cuando algo la necesita (punto 8 de la prueba en el navegador). Un reintento ya la había pedido.
   */
  const arranque = useMemo(() => {
    const puerta = crearPuerta(intento > 0 || cuentaYaPreparada() || bienvenidaVista());
    const acceso = diferida<Acceso>();
    const yo = diferida<Yo | null>();
    const alta = diferida<void>();
    const provisional = yoProvisional();
    const directo: Cliente = crearClienteCon({
      pase: async (forzar) => (await acceso.promesa).pase(forzar),
      darDeAlta: async () => directo.alta(await (await acceso.promesa).tokenTurnstile(turnstile.current!)),
    });
    return {
      puerta, acceso, yo, alta, provisional, directo,
      cliente: esperandoAlAlta(alta.promesa, directo, puerta.abrir),
      accesoApp: accesoDiferido(acceso.promesa, alta.promesa, provisional, puerta.abrir),
    };
    // un arranque por intento: si quien lo monta vuelve a pintarse con otras funciones, no se rehace (sería otra alta)
  }, [intento]);

  useEffect(() => {
    let vivo = true;
    setEstado({ fase: "preparando" });
    const arrancar = async () => {
      try {
        await arranque.puerta.alAbrirse;
        arranque.acceso.cumplir(await obtenerAcceso());
        let yo: Yo | null = null;
        try {
          yo = await arranque.directo.yo();   // la primera vez provoca el alta (con Turnstile)
          guardarCuentaPreparada();
        } catch (error) {
          // Sin conexión, una cuenta ya preparada otras veces abre igual: se sigue con lo descargado.
          if (!(cuentaYaPreparada() && esPasajero(error))) throw error;
        }
        arranque.yo.cumplir(yo);   // primero el «yo» y después el alta (CuentaLista)
        arranque.alta.cumplir();
        if (vivo) setEstado({ fase: "lista", yo });
      } catch (error) {
        if (vivo) setEstado({ fase: "error", mensaje: mensajeDeError(error) });
      }
    };
    // con la app ya pintada (el «yo» provisional), el acceso y la API empiezan tras el primer pintado: no le quitan red
    // ni hilo a la primera pantalla. Con «Preparando tu cuenta…» no hay nada que esperar.
    const cancelar = arranque.provisional ? trasPintar(() => void arrancar()) : (void arrancar(), () => {});
    return () => {
      vivo = false;
      cancelar();
    };
  }, [arranque]);

  const reintentar = () => setIntento((i) => i + 1);
  if (estado.fase === "error") return <PreparandoCuenta error={estado.mensaje} onReintentar={reintentar} refTurnstile={turnstile} />;
  // una cuenta preparada en una versión anterior (sin «yo» guardado) no se adivina: espera, como siempre
  if (estado.fase === "preparando" && arranque.provisional === null) return <PreparandoCuenta error={null} onReintentar={reintentar} refTurnstile={turnstile} />;
  // si se esperó (la cuenta preparada sin «yo» guardado), ya con el de la API
  const yoInicial = (estado.fase === "lista" ? estado.yo : null) ?? arranque.provisional;
  return (
    <>
      <ContextoCliente.Provider value={arranque.cliente}>
        <CuentaLista cliente={arranque.cliente} acceso={arranque.accesoApp} yoInicial={yoInicial} yoDelArranque={arranque.yo.promesa}
          listo={estado.fase === "lista"} pedida={arranque.puerta.estaAbierta} pedir={arranque.puerta.abrir}>{children}</CuentaLista>
      </ContextoCliente.Provider>
      {/* donde Turnstile dibuja su casilla si Cloudflare la pide (casi nunca: es invisible); la franja deja pasar los toques
          a lo de debajo (la barra de abajo), solo la casilla los recoge. Por encima de los diálogos (z-50): desde el punto 8
          la cuenta se prepara al abrir el panel de registro, y en el móvil su hoja la taparía (revisión final) */}
      <div ref={turnstile} className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center empty:hidden [&>*]:pointer-events-auto" />
    </>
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
function CuentaLista({ cliente, acceso, yoInicial, yoDelArranque, listo, pedida, pedir, children }: {
  cliente: Cliente; acceso: Acceso; yoInicial: Yo | null; yoDelArranque: Promise<Yo | null>; listo: boolean;
  /** Si ya se pidió la cuenta (al llamarla) y pedirla: en un dispositivo nuevo, hasta entonces no existe. */
  pedida: () => boolean; pedir: () => void; children: ReactNode;
}) {
  const [yo, setYo] = useState(yoInicial);
  // El «yo» de la API llega después del provisional. Se cumple antes de soltar el alta, así que se aplica antes que
  // cualquier refresco o confirmación de la edad (que esperan al alta) y nunca pisa uno más nuevo.
  useEffect(() => {
    let vivo = true;
    void yoDelArranque.then((y) => {
      if (vivo && y) setYo(y);
    });
    return () => {
      vivo = false;
    };
  }, [yoDelArranque]);
  useEffect(() => {
    if (yo?.id) guardarYo(yo);   // el provisional de un dispositivo nuevo no tiene id: no se guarda
  }, [yo]);
  // el día (UTC) del último «yo»: cada GET /api/yo apunta la visita del día (medición del hito 11)
  const diaYo = useRef(fechaUtc(Date.now()));
  // Cada refresco lleva su número, y uno que contesta tarde no pisa el «yo» de otro pedido después: el contador del
  // invitado lo pide con el pase de invitado y, si llegaba tras el de la cuenta recién creada, la volvía a invitado un
  // momento y las preferencias volvían a sincronizarse, hasta subirse dos veces. Hallado al investigar el punto 15 de
  // la prueba en el navegador del 2026-12-07, donde no llegó a pasar (su segundo guardado era de un cambio de verdad).
  const pedidos = useRef(0);
  const aplicado = useRef(0);
  const refrescar = useCallback(async () => {
    // sin cuenta no hay «yo» que traer, y pedirlo la crearía: ni el contador del invitado de las páginas legales ni la
    // vuelta otro día la crean. Se mira al llamar: completarEnlace la pide y acaba con el refrescar de un pintado anterior.
    if (!pedida()) return;
    diaYo.current = fechaUtc(Date.now());
    const numero = ++pedidos.current;
    const nuevo = await cliente.yo();
    if (numero < aplicado.current) return;
    aplicado.current = numero;
    setYo(nuevo);
  }, [cliente, pedida]);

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
        anonimo: yo?.anonimo ?? datos.anonimo, email: datos.email, nombre: datos.nombre, proveedor: datos.proveedor,
        respondidos: yo?.respondidos ?? 0, mayorEdad: yo?.mayorEdad ?? false,
        // sin «yo» (abierta sin conexión) no se sabe: no se bloquea a nadie; pendiente de enviar ya cuenta como hecha
        faltaEdad: yo !== null && yo.anonimo && !yo.mayorEdad && !edadPendiente,
      },
      preparada: listo,
      prepararCuenta: pedir,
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
      async reidentificar() {
        try {
          return await acceso.reidentificar();
        } catch (e) {
          if (e instanceof ErrorCancelado) return "cancelado";
          throw e;
        }
      },
      async completarReidentificacion(url, email = null) {
        await acceso.completarReidentificacion(url, email);
        await refrescar().catch(() => {});   // en otro navegador acaba de entrar en la cuenta: Perfil tiene que saberlo
      },
      // Primero los datos del servidor (lo importante); después la cuenta de acceso y el dispositivo. El dispositivo se
      // limpia aunque falle el acceso (con email, Firebase puede pedir volver a entrar): los datos ya no están, y la copia
      // local tampoco debe quedarse (auditoría del 2026-11-04, §3.1.4).
      async borrar() {
        // antes de borrar nada: pasados los 5 minutos, Firebase no dejaría quitar el acceso y los datos ya no estarían;
        // el servidor lo comprueba otra vez con su reloj (403 identificacion_caducada)
        if (!(await acceso.identificacionReciente())) throw new ErrorIdentificacionCaducada();
        try {
          await cliente.borrarCuenta();
        } catch (e) {
          if (e instanceof ErrorApi && e.codigo === "identificacion_caducada") throw new ErrorIdentificacionCaducada();
          throw e;
        }
        try {
          await acceso.borrarAcceso();
        } finally {
          await limpiarDispositivo();
        }
        window.location.assign("/bienvenida");
      },
    };
    // `listo`: al llegar el acceso, sus datos (email y nombre) ya no son los provisionales
  }, [yo, edadPendiente, acceso, cliente, refrescar, listo, pedir]);

  return <ContextoCuenta.Provider value={valor}>{children}</ContextoCuenta.Provider>;
}
