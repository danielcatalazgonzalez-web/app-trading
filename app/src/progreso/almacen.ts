import type { DecisionRevelada } from "@app/nucleo";
import { createStore, del, get, set } from "idb-keyval";
import type { Cliente } from "../api/cliente";

/** Copia en el dispositivo de las decisiones reveladas de cada usuario, para no descargarlas cada vez. */
const tienda = createStore("le-ganas-al-azar-progreso", "datos");

interface Copia {
  version: number;           // progreso_version del servidor: si cambia (examen cerrado, fusión), se empieza de 0
  hasta: number;             // id de la última decisión guardada
  decisiones: DecisionRevelada[];
}

const clave = (usuarioId: string) => `progreso:${usuarioId}`;

/** Trae solo las decisiones nuevas (por páginas) y devuelve todas; si cambió la versión, lo vuelve a traer todo. */
export async function cargarDecisiones(cliente: Pick<Cliente, "decisiones">, usuarioId: string): Promise<DecisionRevelada[]> {
  const guardada = await get<Copia>(clave(usuarioId), tienda).catch(() => undefined);
  let copia: Copia | null = guardada ?? null;
  let desde = copia?.hasta ?? 0;
  for (;;) {
    const pagina = await cliente.decisiones(desde);
    if (copia && pagina.version !== copia.version) {   // lo guardado ya no vale: de 0 con la versión nueva
      copia = null;
      if (desde !== 0) {
        desde = 0;
        continue;
      }
    }
    copia ??= { version: pagina.version, hasta: 0, decisiones: [] };
    copia.decisiones.push(...pagina.decisiones);
    const ultima = pagina.decisiones[pagina.decisiones.length - 1];
    if (ultima?.id !== undefined) copia.hasta = ultima.id;
    if (pagina.siguiente === null) break;
    desde = pagina.siguiente;
  }
  await set(clave(usuarioId), copia, tienda).catch(() => {});
  return copia.decisiones;
}

export async function borrarProgresoLocal(usuarioId: string): Promise<void> {
  await del(clave(usuarioId), tienda).catch(() => {});
}
