import { render } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { RUTAS } from "../App";
import { ProveedorAvisos } from "../componentes/Avisos";
import { ProveedorPreferencias } from "../contexto/Preferencias";

/** Pinta la app en una ruta, con un router en memoria. */
export function renderizar(ruta: string) {
  const router = createMemoryRouter(RUTAS, { initialEntries: [ruta] });
  return {
    ...render(
      <ProveedorPreferencias>
        <ProveedorAvisos>
          <RouterProvider router={router} />
        </ProveedorAvisos>
      </ProveedorPreferencias>,
    ),
    router,
  };
}
