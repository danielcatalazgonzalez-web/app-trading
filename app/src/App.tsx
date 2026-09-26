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
import { AccesoEmail } from "./pantallas/AccesoEmail";
import { Bienvenida } from "./pantallas/Bienvenida";
import { Marcador } from "./pantallas/Marcador";
import { NoEncontrado } from "./pantallas/NoEncontrado";
import { Perfil } from "./pantallas/Perfil";
import { Repaso } from "./pantallas/Repaso";
import { Revision } from "./pantallas/Revision";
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
      { path: "perfil", element: <Perfil /> },
      { path: "bienvenida", element: <Bienvenida /> },
      { path: "acceso/email", element: <AccesoEmail /> },
      { path: "progreso", element: <Marcador titulo="Progreso" /> },
      { path: "examenes", element: <Marcador titulo="Historial de exámenes" /> },
      { path: "examenes/:id", element: <Revision /> },
      { path: "examenes/:id/:setup", element: <Repaso /> },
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
