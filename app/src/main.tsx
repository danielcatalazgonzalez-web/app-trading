import { LucideProvider } from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { recargarSiFaltaPieza } from "./piezas";
import "./estilos.css";

recargarSiFaltaPieza();

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    {/* un solo trazo para todos los iconos (DESIGN.md, Iconos) */}
    <LucideProvider strokeWidth={1.75}>
      <App />
    </LucideProvider>
  </StrictMode>,
);
