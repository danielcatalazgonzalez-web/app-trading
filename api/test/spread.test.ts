/**
 * El spread en las competiciones (informe del 2026-12-07, punto 1b): su coste en R sale del «después» de cada setup, y
 * las competiciones no eligen los que pasan de medio stop.
 */
import type { ResultadoLado } from "@app/nucleo";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_SPREAD_COMPETICION, ResultadoIlegible, conSpreadAlto, costeDelSpread, exigirResultados, resultadosDe } from "../src/spread";
import { despuesDe, despuesSoloCola, fila, gz, gzTexto } from "./ayudas";

const lado = (r: number, toca: ResultadoLado["toca"]): ResultadoLado => ({ r, toca, minutos: 30 });

afterEach(() => {
  vi.restoreAllMocks();
});

let n = 0;
/** Un setup nuevo con ese «después» en R2; devuelve su id. */
async function conDespues(contenido: ArrayBuffer): Promise<string> {
  const id = `spread${++n}`;
  await env.SETUPS.put(`despues/${id}.json.gz`, contenido);
  return id;
}

describe("costeDelSpread", () => {
  it("con un lado en el stop, −1 − r de ese lado, redondeado a 4 decimales como la R", () => {
    expect(costeDelSpread({ compra: lado(0.6, "objetivo"), venta: lado(-1.6, "stop") })).toBe(0.6);
    expect(costeDelSpread({ compra: lado(-1.03, "stop"), venta: lado(1.17, "objetivo") })).toBe(0.03);   // y no 0,030000000000000027
  });

  it("con los dos por tiempo (cierran en la misma vela), −(r_compra + r_venta) / 2", () => {
    expect(costeDelSpread({ compra: lado(0.3, "tiempo"), venta: lado(-1.1, "tiempo") })).toBe(0.4);
  });

  it("medio stop justo es el tope: vale (solo se descarta lo que pasa de él)", () => {
    expect(costeDelSpread({ compra: lado(0.7, "objetivo"), venta: lado(-1.5, "stop") })).toBe(MAX_SPREAD_COMPETICION);
  });
});

describe("resultadosDe", () => {
  it("lee solo la cola, desde el último «\"compra\":»: lo de delante ni lo mira (aquí unas velas con NaN, que el JSON entero no admite)", async () => {
    const cola = '"compra":{"r":-2.395,"toca":"stop","minutos":24},"venta":{"r":0.105,"toca":"objetivo","minutos":27}}';
    const id = await conDespues(await gzTexto(`{"v":1,"id":"abc","velas":{"M5":[[0,NaN,1,-1,0,1],[300,0,1,-1,0,1]]},${cola}`));
    expect(await resultadosDe(env.SETUPS, id)).toEqual({
      compra: { r: -2.395, toca: "stop", minutos: 24 }, venta: { r: 0.105, toca: "objetivo", minutos: 27 },
    });
  });

  it("si la cola no trae r y toca de los dos lados, lee el JSON entero", async () => {
    const { v, id, velas, compra, venta } = despuesDe(fila(1), 0.6, -1.6);
    const ventaAntes = await conDespues(await gz({ v, id, velas, venta, compra }));   // la cola solo trae la compra
    const otroCompra = await conDespues(await gz({ v, id, velas, compra, venta, notas: { compra: 1 } }));   // la cola no es JSON
    expect(await resultadosDe(env.SETUPS, ventaAntes)).toEqual({ compra, venta });
    expect(await resultadosDe(env.SETUPS, otroCompra)).toEqual({ compra, venta });
  });

  it("sin fichero, null y sin apuntar ningún error (las pruebas que solo siembran D1 no lo tienen)", async () => {
    const error = vi.spyOn(console, "error");
    expect(await resultadosDe(env.SETUPS, "sinfichero01")).toBeNull();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("conSpreadAlto", () => {
  it("de los que se le dan, solo los que pasan de medio stop: uno sin fichero no sale", async () => {
    const base = despuesDe(fila(2));
    const con = async (compra: ResultadoLado, venta: ResultadoLado) => conDespues(await gz({ ...base, compra, venta }));
    const alto = await con(lado(0.6, "objetivo"), lado(-1.6, "stop"));         // 0,6
    const altoPorTiempo = await con(lado(0.2, "tiempo"), lado(-1.4, "tiempo"));  // 0,6
    const justo = await con(lado(0.7, "objetivo"), lado(-1.5, "stop"));          // 0,5
    const bajo = await con(lado(1.17, "objetivo"), lado(-1.03, "stop"));         // 0,03
    expect(await conSpreadAlto(env.SETUPS, [bajo, alto, "sinfichero02", justo, altoPorTiempo])).toEqual(new Set([alto, altoPorTiempo]));
    expect(await conSpreadAlto(env.SETUPS, [])).toEqual(new Set());
  });

  // Revisión final: el reto y el torneo eligen siempre lo mismo para una fecha; si un «después» que no se puede leer
  // lanzara, cada intento volvería a él y esa fecha (y las siguientes) no saldrían nunca. Sin él no se sabe su spread.
  it("un «después» que llegó y no se puede leer tampoco vale: sale con los altos y se apunta, con su clave", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const base = despuesDe(fila(3));   // 0,03: no pasa de medio stop
    const { venta: _venta, ...sinVenta } = base;
    const gzipCortado = await conDespues((await gz(base)).slice(0, 30));
    const noEsJson = await conDespues(await gzTexto('{"v":1,"velas":{"M5":[[0,NaN]]},"compra":{"r":1.17,'));   // ni la cola ni el entero
    const sinLaVenta = await conDespues(await gz(sinVenta));   // ni en la cola ni en el JSON entero
    const tocaRaro = await conDespues(await gz({ ...base, venta: { ...base.venta, toca: "cierre" } }));   // no es de la fábrica
    const bueno = await conDespues(await gz(base));
    const ilegibles = [gzipCortado, noEsJson, sinLaVenta, tocaRaro];
    expect(await conSpreadAlto(env.SETUPS, [...ilegibles, bueno])).toEqual(new Set(ilegibles));
    expect(error).toHaveBeenCalledTimes(ilegibles.length);
    for (const id of ilegibles) expect(error).toHaveBeenCalledWith(expect.stringContaining(`despues/${id}.json.gz no se puede leer`));
  });

  it("un error de R2 que no sea «no está» no se traga: la petición o la pasada fallan y se repiten después", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const caido = { get: async () => { throw new Error("R2 no responde"); } } as unknown as R2Bucket;
    await expect(conSpreadAlto(caido, ["spread1"])).rejects.toThrow("R2 no responde");
    expect(error).not.toHaveBeenCalled();   // ni se da por ilegible: no es del fichero
  });
});

describe("exigirResultados (el cierre del torneo y el de un duelo)", () => {
  it("lee la cola, como resultadosDe; sin fichero, el 404 de siempre con su aviso; ilegible, el error: aquí no se descarta nada", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const [compra, venta] = [lado(2.5, "objetivo"), lado(-1.25, "stop")];
    expect(await exigirResultados(env.SETUPS, await conDespues(await despuesSoloCola("x", compra, venta)))).toEqual({ compra, venta });
    await expect(exigirResultados(env.SETUPS, "sinfichero03")).rejects.toMatchObject({ estado: 404, codigo: "no_encontrado" });
    expect(error).toHaveBeenCalledWith("Falta despues/sinfichero03.json.gz en el almacén");
    error.mockClear();
    const roto = await conDespues((await gz(despuesDe(fila(4)))).slice(0, 30));
    const fallo = await exigirResultados(env.SETUPS, roto).catch((e: unknown) => e);
    expect(fallo).toBeInstanceOf(ResultadoIlegible);
    expect((fallo as Error).message).toContain(`despues/${roto}.json.gz no se puede leer`);
    expect(error).not.toHaveBeenCalled();   // lo apunta quien lo recoge: la tarea o el manejador de errores
  });
});
