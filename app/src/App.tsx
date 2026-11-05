import { useState } from "react";
import { type RouteObject, createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { ProveedorAvisos } from "./componentes/Avisos";
import { ProveedorPreferencias } from "./contexto/Preferencias";
import { ProveedorCuenta } from "./cuenta/Cuenta";
import { Entrenar } from "./pantallas/Entrenar";
import { Inicio } from "./pantallas/Inicio";
import { Marco } from "./pantallas/Marco";
import { AccesoEmail } from "./pantallas/AccesoEmail";
import { Bienvenida } from "./pantallas/Bienvenida";
import { NoEncontrado } from "./pantallas/NoEncontrado";
import { ProveedorMotor } from "./sesion/ProveedorMotor";

/*
 * Las primeras pantallas (bienvenida, Inicio, Entrenar y el enlace por email) van en el paquete inicial; las demás se
 * descargan al entrar en ellas, con las gráficas dentro (auditoría del 2026-11-04, §3.3.5: un solo JS de 1 MB y la primera
 * pantalla pintada a los 3,6-4,3 s en un móvil).
 */
export const RUTAS: RouteObject[] = [
  {
    path: "/",
    element: <Marco />,
    children: [
      { index: true, element: <Inicio /> },
      { path: "entrenar", element: <Entrenar /> },
      { path: "sesion", lazy: () => import("./pantallas/Ejercicio").then((m) => ({ Component: m.Ejercicio })) },
      { path: "sesion/resumen", lazy: () => import("./pantallas/Resumen").then((m) => ({ Component: m.Resumen })) },
      { path: "ajustes", lazy: () => import("./pantallas/Ajustes").then((m) => ({ Component: m.Ajustes })) },
      { path: "legal", lazy: () => import("./pantallas/Legal").then((m) => ({ Component: m.Legal })) },
      { path: "legal/:pagina", lazy: () => import("./legal/PaginaLegal").then((m) => ({ Component: m.PaginaLegal })) },
      { path: "perfil", lazy: () => import("./pantallas/Perfil").then((m) => ({ Component: m.Perfil })) },
      { path: "bienvenida", element: <Bienvenida /> },
      { path: "acceso/email", element: <AccesoEmail /> },
      { path: "progreso", lazy: () => import("./pantallas/Progreso").then((m) => ({ Component: m.Progreso })) },
      { path: "examenes", lazy: () => import("./pantallas/Historial").then((m) => ({ Component: m.Historial })) },
      { path: "examenes/:id", lazy: () => import("./pantallas/Revision").then((m) => ({ Component: m.Revision })) },
      { path: "examenes/:id/:setup", lazy: () => import("./pantallas/Repaso").then((m) => ({ Component: m.Repaso })) },
      { path: "fondeo", lazy: () => import("./fondeo/ConfigurarReto").then((m) => ({ Component: m.ConfigurarReto })) },
      { path: "fondeo/jugar", lazy: () => import("./fondeo/JugarReto").then((m) => ({ Component: m.JugarReto })) },
      { path: "fondeo/competitivo", lazy: () => import("./fondeo/JugarReto").then((m) => ({ element: <m.JugarReto modo="torneo" /> })) },
      { path: "fondeo/:id", lazy: () => import("./fondeo/FinalReto").then((m) => ({ Component: m.FinalReto })) },
      { path: "fondeo/:id/:setup", lazy: () => import("./pantallas/Repaso").then((m) => ({ element: <m.Repaso de="fondeo" /> })) },
      { path: "fondeos", lazy: () => import("./fondeo/HistorialRetos").then((m) => ({ Component: m.HistorialRetos })) },
      { path: "diario", lazy: () => import("./diario/JugarDiario").then((m) => ({ Component: m.JugarDiario })) },
      { path: "diario/:fecha", lazy: () => import("./diario/ResultadoDiario").then((m) => ({ Component: m.ResultadoDiario })) },
      { path: "diario/:id/:setup", lazy: () => import("./pantallas/Repaso").then((m) => ({ element: <m.Repaso de="diario" /> })) },
      { path: "diarios", lazy: () => import("./diario/HistorialDiario").then((m) => ({ Component: m.HistorialDiario })) },
      { path: "competir", lazy: () => import("./competir/Competir").then((m) => ({ Component: m.Competir })) },
      { path: "competir/semanal", lazy: () => import("./competir/JugarSemanal").then((m) => ({ Component: m.JugarSemanal })) },
      { path: "competir/semanal/:semana", lazy: () => import("./competir/ResultadoSemanal").then((m) => ({ Component: m.ResultadoSemanal })) },
      { path: "competir/semanal/:id/:setup", lazy: () => import("./pantallas/Repaso").then((m) => ({ element: <m.Repaso de="semanal" /> })) },
      { path: "duelo/:codigo", lazy: () => import("./competir/PaginaDuelo").then((m) => ({ Component: m.PaginaDuelo })) },
      { path: "duelo/:codigo/jugar", lazy: () => import("./competir/JugarDuelo").then((m) => ({ Component: m.JugarDuelo })) },
      { path: "duelo/:id/:setup", lazy: () => import("./pantallas/Repaso").then((m) => ({ element: <m.Repaso de="duelo" /> })) },
      { path: "rankings", lazy: () => import("./rangos/Rankings").then((m) => ({ Component: m.Rankings })) },
      { path: "rango", lazy: () => import("./rangos/TuRango").then((m) => ({ Component: m.TuRango })) },
      { path: "jugador/:apodo", lazy: () => import("./rangos/PerfilPublico").then((m) => ({ Component: m.PerfilPublico })) },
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
