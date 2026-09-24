import type { ResumenCatalogo } from "@app/nucleo";
import { useEffect, useState } from "react";

type Estado = { estado: "cargando" } | { estado: "error" } | { estado: "listo"; resumen: ResumenCatalogo };

/** El resumen público del catálogo (lo guarda el service worker: abre al instante y sin conexión). */
export function useResumenCatalogo(): Estado & { reintentar: () => void } {
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState<Estado>({ estado: "cargando" });
  useEffect(() => {
    let vivo = true;
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), 10_000);
    setEstado({ estado: "cargando" });
    fetch("/catalogo-resumen.json", { signal: control.signal })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<ResumenCatalogo>;
      })
      .then((resumen) => vivo && setEstado({ estado: "listo", resumen }))
      .catch(() => vivo && setEstado({ estado: "error" }))
      .finally(() => clearTimeout(reloj));
    return () => {
      vivo = false;
      control.abort();
    };
  }, [intento]);
  return { ...estado, reintentar: () => setIntento((i) => i + 1) };
}
