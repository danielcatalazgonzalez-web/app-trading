/**
 * El aviso de «apodo guardado», para las tarjetas que lo piden en la misma pantalla (revisión final del arreglo 7): en
 * Competir, el torneo y los duelos lo piden a la vez y, guardado en una, la otra seguía pidiéndolo. Lo da `CampoApodo`
 * al guardar, en cualquier sitio de la app; cada tarjeta lo oye mientras está montada.
 */
const oyentes = new Set<() => void>();

export function avisarApodoGuardado() {
  for (const oyente of oyentes) oyente();
}

/** Llama a `oyente` cada vez que se guarda un apodo; devuelve con qué dejar de oírlo (para el `return` de un efecto). */
export function alGuardarApodo(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}
