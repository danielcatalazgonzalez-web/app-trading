import type { ResumenCatalogo } from "@app/nucleo";
import { useEffect, useState } from "react";
import { trasPintar } from "../utilidades/trasPintar";

type Estado = { estado: "cargando" } | { estado: "error" } | { estado: "listo"; resumen: ResumenCatalogo };

/** El resumen público del catálogo (lo guarda el service worker: abre al instante y sin conexión). */
export function useResumenCatalogo(): Estado & { reintentar: () => void } {
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState<Estado>({ estado: "cargando" });
  useEffect(() => {
    let vivo = true;
    const control = new AbortController();
    let reloj: ReturnType<typeof setTimeout> | undefined;
    setEstado({ estado: "cargando" });
    // tras el primer pintado: la pantalla se ve sin él (solo cuenta setups) y no le quita red mientras se pinta
    const cancelar = trasPintar(() => {
      reloj = setTimeout(() => control.abort(), 10_000);
      fetch("/catalogo-resumen.json", { signal: control.signal })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json() as Promise<ResumenCatalogo>;
        })
        .then((resumen) => vivo && setEstado({ estado: "listo", resumen }))
        .catch(() => vivo && setEstado({ estado: "error" }))
        .finally(() => clearTimeout(reloj));
    });
    return () => {
      vivo = false;
      cancelar();
      clearTimeout(reloj);
      control.abort();
    };
  }, [intento]);
  return { ...estado, reintentar: () => setIntento((i) => i + 1) };
}
