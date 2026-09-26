import type { DecisionRevelada } from "@app/nucleo";
import { describe, expect, it } from "vitest";
import type { PaginaDecisiones } from "../api/tipos";
import { borrarProgresoLocal, cargarDecisiones } from "./almacen";

const dec = (id: number): DecisionRevelada => ({
  id, setup: `s${id}`, nivel: 1, decision: "entraria", direccion: "compra", rCompra: 1, rVenta: -1,
  categorias: { activo: "xauusd", estrategia: "rebote_rsi", tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil" },
});

function servidor(paginas: Record<number, PaginaDecisiones>) {
  const pedidas: number[] = [];
  return { pedidas, cliente: { decisiones: async (desde: number) => { pedidas.push(desde); return paginas[desde]; } } };
}

describe("copia local de las decisiones reveladas", () => {
  it("pide solo las nuevas; si cambia la versión, tira la copia y empieza de 0", async () => {
    const usuario = `u-${crypto.randomUUID()}`;
    const a = servidor({ 0: { decisiones: [dec(1), dec(2)], siguiente: null, version: 0 } });
    expect(await cargarDecisiones(a.cliente, usuario)).toHaveLength(2);
    const b = servidor({ 2: { decisiones: [dec(3)], siguiente: null, version: 0 } });
    expect((await cargarDecisiones(b.cliente, usuario)).map((d) => d.id)).toEqual([1, 2, 3]);
    expect(b.pedidas).toEqual([2]);
    const c = servidor({ 3: { decisiones: [], siguiente: null, version: 1 }, 0: { decisiones: [dec(1), dec(5)], siguiente: null, version: 1 } });
    expect((await cargarDecisiones(c.cliente, usuario)).map((d) => d.id)).toEqual([1, 5]);
    expect(c.pedidas).toEqual([3, 0]);
  });

  it("sigue las páginas hasta el final", async () => {
    const s = servidor({
      0: { decisiones: [dec(1)], siguiente: 1, version: 0 },
      1: { decisiones: [dec(2)], siguiente: null, version: 0 },
    });
    expect(await cargarDecisiones(s.cliente, `u-${crypto.randomUUID()}`)).toHaveLength(2);
    expect(s.pedidas).toEqual([0, 1]);
  });

  it("cada usuario tiene su copia, y se puede borrar", async () => {
    const usuario = `u-${crypto.randomUUID()}`;
    await cargarDecisiones(servidor({ 0: { decisiones: [dec(1)], siguiente: null, version: 0 } }).cliente, usuario);
    await borrarProgresoLocal(usuario);
    const s = servidor({ 0: { decisiones: [], siguiente: null, version: 0 } });
    expect(await cargarDecisiones(s.cliente, usuario)).toEqual([]);
    expect(s.pedidas).toEqual([0]);
  });
});
