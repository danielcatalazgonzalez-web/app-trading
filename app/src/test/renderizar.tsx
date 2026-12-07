import { render, screen, waitFor } from "@testing-library/react";
import { type InitialEntry, type RouteObject, createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import type { Acceso } from "../acceso/acceso";
import type { Cliente } from "../api/cliente";
import { RUTAS } from "../App";
import { ProveedorAvisos } from "../componentes/Avisos";
import { ProveedorPreferencias } from "../contexto/Preferencias";
import { ProveedorCuenta } from "../cuenta/Cuenta";
import { crearAlmacenDispositivo } from "../sesion/almacen";
import { MotorSesion } from "../sesion/motor";
import { ProveedorMotor } from "../sesion/ProveedorMotor";

export const accesoPrueba: Acceso = {
  iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local",
  datos: () => ({ anonimo: false, email: "yo@prueba.local", nombre: null, proveedor: "google" }),
  registrarConGoogle: async () => ({ tipo: "vinculada" }), enviarEnlaceEmail: async () => ({ tipo: "vinculada" }),
  completarEnlaceEmail: async () => ({ tipo: "vinculada" }), cerrarSesion: async () => {}, borrarAcceso: async () => {},
  reidentificar: async () => "listo", completarReidentificacion: async () => {}, identificacionReciente: async () => true,
};
const nunca = () => new Promise<never>(() => {});

/**
 * Las rutas con sus pantallas ya cargadas: en la app se descargan al entrar en ellas (auditoría del 2026-11-04, §3.3.5),
 * pero aquí cada prueba ve la misma pantalla al momento, como antes. La carga aparte se prueba de extremo a extremo.
 */
async function cargarRutas(rutas: RouteObject[]): Promise<RouteObject[]> {
  return Promise.all(rutas.map(async ({ lazy, ...ruta }) => {
    const cargada = typeof lazy === "function" ? await lazy() : {};
    return { ...ruta, ...cargada, ...(ruta.children ? { children: await cargarRutas(ruta.children) } : {}) } as RouteObject;
  }));
}
const RUTAS_CARGADAS = await cargarRutas(RUTAS);

/**
 * Cliente que da la cuenta por buena (un registrado: sin los límites del invitado) y no responde a nada más: cada
 * prueba sustituye lo que necesita.
 */
export const clienteQuieto: Cliente = {
  yo: async () => ({ id: "u", anonimo: false, respondidos: 0, mayorEdad: true }), alta: async () => {},
  crearSesion: nunca, antes: nunca, responder: nunca,
  confirmarEdad: async () => {}, terminarExamen: nunca, revision: nunca, resultado: nunca, examenActual: async () => null,
  examenes: async () => [], decisiones: async () => ({ decisiones: [], siguiente: null, version: 0 }),
  preferencias: async () => null, guardarPreferencias: async () => {}, fusionar: async () => ({ movidas: 0 }), borrarCuenta: async () => {},
  crearReto: nunca, retoActual: async () => null, decidirReto: nunca, abandonarReto: nunca, finalReto: nunca, retos: async () => [],
  resultadoReto: nunca, diario: nunca, empezarDiario: nunca, responderDiario: nunca, resultadoDiario: nunca, diarios: async () => [],
  claveAvisos: nunca, guardarSuscripcion: async () => {}, borrarSuscripcion: async () => {},
  rango: nunca, ranking: nunca, miFila: nunca, apodoLibre: nunca, cambiarApodo: nunca, privacidad: nunca, cambiarPrivacidad: nunca, perfil: nunca,
  semanal: nunca, empezarSemanal: nunca, clasificacionSemanal: nunca,
  crearDuelo: nunca, duelo: nunca, aceptarDuelo: nunca, misDuelos: nunca, revancha: nunca,
};

/**
 * Pinta la app en una ruta, con un router en memoria y una cuenta de prueba (la cuenta se prepara al momento). Para
 * llegar con estado de ruta, como desde otra pantalla: `{ pathname, state }`.
 */
/**
 * `bienvenida: true` deja ver la bienvenida como la primera vez, en un dispositivo nuevo (la app se pinta al momento como
 * invitado nuevo). Si no, es un dispositivo que ya usa la app: la bienvenida vista y la cuenta preparada, sin «yo»
 * guardado, así que la app espera al de la API antes de pintar y cada prueba ve su pantalla con la cuenta de verdad.
 */
export function renderizar(ruta: InitialEntry, { cliente = {}, acceso = {}, bienvenida = false }:
  { cliente?: Partial<Cliente>; acceso?: Partial<Acceso>; bienvenida?: boolean } = {}) {
  if (!bienvenida) {
    localStorage.setItem("bienvenida-vista", "1");
    localStorage.setItem("cuenta-preparada", "1");
  }
  const router = createMemoryRouter(RUTAS_CARGADAS, { initialEntries: [ruta] });
  const completo: Cliente = { ...clienteQuieto, ...cliente };
  return {
    ...render(
      <ProveedorPreferencias>
        <ProveedorAvisos>
          <ProveedorCuenta obtenerAcceso={async () => ({ ...accesoPrueba, ...acceso })} crearClienteCon={() => completo}>
            <ProveedorMotor crear={(c) => new MotorSesion({ cliente: c, almacen: crearAlmacenDispositivo(`prueba-${crypto.randomUUID()}`) })}>
              <RouterProvider router={router} />
            </ProveedorMotor>
          </ProveedorCuenta>
        </ProveedorAvisos>
      </ProveedorPreferencias>,
    ),
    router,
  };
}

/** «Empezar» en Entrenar, ya pulsable: se ve enseguida, pero espera al catálogo para poder contar los setups. */
export async function botonEmpezar(): Promise<HTMLElement> {
  const boton = await screen.findByRole("button", { name: /Empezar/ });
  await waitFor(() => { if ((boton as HTMLButtonElement).disabled) throw new Error("«Empezar» aún espera al catálogo"); });
  return boton;
}
