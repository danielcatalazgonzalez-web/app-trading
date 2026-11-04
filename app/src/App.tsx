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
import { PaginaLegal } from "./legal/PaginaLegal";
import { Marco } from "./pantallas/Marco";
import { AccesoEmail } from "./pantallas/AccesoEmail";
import { Bienvenida } from "./pantallas/Bienvenida";
import { NoEncontrado } from "./pantallas/NoEncontrado";
import { Historial } from "./pantallas/Historial";
import { Perfil } from "./pantallas/Perfil";
import { Progreso } from "./pantallas/Progreso";
import { Repaso } from "./pantallas/Repaso";
import { Revision } from "./pantallas/Revision";
import { Resumen } from "./pantallas/Resumen";
import { ProveedorMotor } from "./sesion/ProveedorMotor";
import { ConfigurarReto } from "./fondeo/ConfigurarReto";
import { JugarReto } from "./fondeo/JugarReto";
import { FinalReto } from "./fondeo/FinalReto";
import { HistorialRetos } from "./fondeo/HistorialRetos";
import { HistorialDiario } from "./diario/HistorialDiario";
import { JugarDiario } from "./diario/JugarDiario";
import { ResultadoDiario } from "./diario/ResultadoDiario";
import { Rankings } from "./rangos/Rankings";
import { TuRango } from "./rangos/TuRango";
import { PerfilPublico } from "./rangos/PerfilPublico";
import { Competir } from "./competir/Competir";
import { JugarSemanal } from "./competir/JugarSemanal";
import { ResultadoSemanal } from "./competir/ResultadoSemanal";
import { PaginaDuelo } from "./competir/PaginaDuelo";
import { JugarDuelo } from "./competir/JugarDuelo";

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
      { path: "legal/:pagina", element: <PaginaLegal /> },
      { path: "perfil", element: <Perfil /> },
      { path: "bienvenida", element: <Bienvenida /> },
      { path: "acceso/email", element: <AccesoEmail /> },
      { path: "progreso", element: <Progreso /> },
      { path: "examenes", element: <Historial /> },
      { path: "examenes/:id", element: <Revision /> },
      { path: "examenes/:id/:setup", element: <Repaso /> },
      { path: "fondeo", element: <ConfigurarReto /> },
      { path: "fondeo/jugar", element: <JugarReto /> },
      { path: "fondeo/competitivo", element: <JugarReto modo="torneo" /> },
      { path: "fondeo/:id", element: <FinalReto /> },
      { path: "fondeo/:id/:setup", element: <Repaso de="fondeo" /> },
      { path: "fondeos", element: <HistorialRetos /> },
      { path: "diario", element: <JugarDiario /> },
      { path: "diario/:fecha", element: <ResultadoDiario /> },
      { path: "diario/:id/:setup", element: <Repaso de="diario" /> },
      { path: "diarios", element: <HistorialDiario /> },
      { path: "competir", element: <Competir /> },
      { path: "competir/semanal", element: <JugarSemanal /> },
      { path: "competir/semanal/:semana", element: <ResultadoSemanal /> },
      { path: "competir/semanal/:id/:setup", element: <Repaso de="semanal" /> },
      { path: "duelo/:codigo", element: <PaginaDuelo /> },
      { path: "duelo/:codigo/jugar", element: <JugarDuelo /> },
      { path: "duelo/:id/:setup", element: <Repaso de="duelo" /> },
      { path: "rankings", element: <Rankings /> },
      { path: "rango", element: <TuRango /> },
      { path: "jugador/:apodo", element: <PerfilPublico /> },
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
