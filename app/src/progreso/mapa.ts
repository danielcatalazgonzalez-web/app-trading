import { type DecisionRevelada, mapaDelOjo } from "@app/nucleo";

export type Mapa = ReturnType<typeof mapaDelOjo>;
export interface PeticionMapa {
  ds: DecisionRevelada[];
  nivel: 1 | 2;
}

const abortado = () => new DOMException("Cancelado", "AbortError");

/**
 * El mapa de tu ojo en un worker: con miles de decisiones son decenas de veredictos de 10.000 repeticiones, y en el
 * hilo principal congelarían la pantalla. Sin Worker (o si falla) se calcula aquí mismo, con el mismo resultado.
 */
export function calcularMapa(ds: DecisionRevelada[], nivel: 1 | 2, { signal }: { signal?: AbortSignal } = {}): Promise<Mapa> {
  if (signal?.aborted) return Promise.reject(abortado());
  if (typeof Worker === "undefined") return Promise.resolve(mapaDelOjo(ds, nivel));
  return new Promise((resolver, rechazar) => {
    const worker = new Worker(new URL("./mapa.worker.ts", import.meta.url), { type: "module" });
    const acabar = () => {
      worker.terminate();
      signal?.removeEventListener("abort", cancelar);
    };
    const cancelar = () => {
      acabar();
      rechazar(abortado());
    };
    worker.onmessage = (e: MessageEvent<Mapa>) => {
      acabar();
      resolver(e.data);
    };
    worker.onerror = () => {
      acabar();
      resolver(mapaDelOjo(ds, nivel));
    };
    signal?.addEventListener("abort", cancelar);
    worker.postMessage({ ds, nivel } satisfies PeticionMapa);
  });
}
