import { useState } from "react";
import { type RouteObject, createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { ProveedorAvisos } from "./componentes/Avisos";
import { Ajustes } from "./pantallas/Ajustes";
import { ProveedorPreferencias } from "./contexto/Preferencias";
import { ProveedorCuenta } from "./cuenta/Cuenta";
import { Ejercicio } from "./pantallas/Ejercicio";
import { Entrenar } from "./pantallas/Entrenar";
import { Inicio } from "./pantallas/Inicio";
import { Legal } from "./pantallas/Legal";
import { Marco } from "./pantallas/Marco";
import { NoEncontrado } from "./pantallas/NoEncontrado";
import { Resumen } from "./pantallas/Resumen";
import { ProveedorMotor } from "./sesion/ProveedorMotor";

export const RUTAS: RouteObject[] = [
  {
    path: "/",
    element: <Marco />,
    children: [
      { index: true, element: <Inicio /> },
      { path: "entrenar", element: <Entrenar /> },
      { path: "sesion", element: <Ejercicio /> },
      { path: "sesion/resumen", element: <Resumen /> },
      { path: "ajustes", element: <Ajustes /> },
      { path: "legal", element: <Legal /> },
      { path: "*", element: <NoEncontrado /> },
    ],
  },
];

export function App() {
  const [router] = useState(() => createBrowserRouter(RUTAS));
  return (
    <ProveedorPreferencias>
      <ProveedorAvisos>
        <ProveedorCuenta>
          <ProveedorMotor>
            <RouterProvider router={router} />
          </ProveedorMotor>
        </ProveedorCuenta>
      </ProveedorAvisos>
    </ProveedorPreferencias>
  );
}
