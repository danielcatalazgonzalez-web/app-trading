/** Escribe app/public/catalogo-resumen.json: activos, estrategias y recuentos del catálogo, sin ids ni resultados. */
import { DESTINO_RESUMEN, escribirResumen } from "./salida.ts";

const resumen = await escribirResumen();
console.log(`Resumen: ${resumen.total} setups en ${resumen.combinaciones.length} combinaciones → ${DESTINO_RESUMEN}`);
