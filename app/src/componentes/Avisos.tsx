import { type ReactNode, createContext, useCallback, useContext, useState } from "react";
import { cn } from "../utilidades/cn";

type Tono = "neutro" | "exito" | "aviso";
interface Aviso { id: number; texto: string; tono: Tono; saliendo?: boolean }
type Avisar = (texto: string, tono?: Tono) => void;

const Contexto = createContext<Avisar>(() => {});
let siguienteId = 0;
const SALIDA = 200;   // lo que dura .aviso-sale (estilos.css)

const TONOS: Record<Tono, string> = {
  neutro: "bg-tinta text-suelo",
  exito: "bg-sube text-sobre-color",
  aviso: "bg-aviso-suave text-aviso",
};

/**
 * Avisos breves abajo de la pantalla; se van solos. Uno a la vez: el nuevo sustituye al anterior (no se apilan encima del
 * gráfico). Entran y salen con CSS (estilos.css), no con motion: el proveedor envuelve toda la app y motion no debe ir en el
 * paquete inicial.
 */
export function ProveedorAvisos({ children, duracion = 4000 }: { children: ReactNode; duracion?: number }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const avisar = useCallback<Avisar>((texto, tono = "neutro") => {
    const id = ++siguienteId;
    // el que se va deja su sitio al momento: si llegan varios seguidos, no se apilan ni empujan al nuevo hacia arriba
    setAvisos([{ id, texto, tono }]);
    setTimeout(() => setAvisos((a) => a.map((x) => (x.id === id ? { ...x, saliendo: true } : x))), duracion);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), duracion + SALIDA);
  }, [duracion]);
  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-32 z-50 flex flex-col items-center gap-2 px-4">
        {avisos.map((a) => (
          <div key={a.id} role="status"
            className={cn("rounded-xl px-4 py-2 text-sm font-bold shadow-flotante", a.saliendo ? "aviso-sale" : "aviso-entra", TONOS[a.tono])}>
            {a.texto}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useAvisar = () => useContext(Contexto);
