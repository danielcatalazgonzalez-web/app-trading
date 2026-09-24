import { useState } from "react";
import { type RouteObject, createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Inicio } from "./pantallas/Inicio";
import { Legal } from "./pantallas/Legal";
import { Marco } from "./pantallas/Marco";
import { NoEncontrado } from "./pantallas/NoEncontrado";

export const RUTAS: RouteObject[] = [
  {
    path: "/",
    element: <Marco />,
    children: [
      { index: true, element: <Inicio /> },
      { path: "legal", element: <Legal /> },
      { path: "*", element: <NoEncontrado /> },
    ],
  },
];

export function App() {
  const [router] = useState(() => createBrowserRouter(RUTAS));
  return <RouterProvider router={router} />;
}
