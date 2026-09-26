/// <reference lib="webworker" />
import { mapaDelOjo } from "@app/nucleo";
import type { PeticionMapa } from "./mapa";

/** Calcula el mapa de tu ojo fuera del hilo principal (ver calcularMapa). */
self.onmessage = (e: MessageEvent<PeticionMapa>) => {
  self.postMessage(mapaDelOjo(e.data.ds, e.data.nivel));
};
