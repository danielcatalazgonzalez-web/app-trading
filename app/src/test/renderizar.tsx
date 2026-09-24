import { render } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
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

const accesoPrueba: Acceso = { iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local" };
const nunca = () => new Promise<never>(() => {});

/** Cliente que da la cuenta por buena y no responde a nada más: cada prueba sustituye lo que necesita. */
export const clienteQuieto: Cliente = {
  yo: async () => ({ id: "u", anonimo: true }), alta: async () => {}, crearSesion: nunca, antes: nunca, responder: nunca,
};

/** Pinta la app en una ruta, con un router en memoria y una cuenta de prueba (la cuenta se prepara al momento). */
export function renderizar(ruta: string, { cliente = {} }: { cliente?: Partial<Cliente> } = {}) {
  const router = createMemoryRouter(RUTAS, { initialEntries: [ruta] });
  const completo: Cliente = { ...clienteQuieto, ...cliente };
  return {
    ...render(
      <ProveedorPreferencias>
        <ProveedorAvisos>
          <ProveedorCuenta obtenerAcceso={async () => accesoPrueba} crearClienteCon={() => completo}>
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
