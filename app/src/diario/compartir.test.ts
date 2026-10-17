import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResultadoDiario } from "../api/tipos";
import { compartir, descargarImagen } from "./compartir";

const RES = { numero: 6, texto: "¿Tú entrarías? · Reto #6 🟩🟥🟩🟥⬜ +2,4 R\nhttp://localhost" } as ResultadoDiario;
const png = new Blob(["png"], { type: "image/png" });
const dibujar = vi.fn(async () => png);
const nav = navigator as unknown as Record<string, unknown>;

afterEach(() => {
  dibujar.mockClear();
  delete nav.canShare;
  delete nav.share;
});

describe("compartir el resultado", () => {
  it("con Web Share y ficheros: el texto de la tarjeta y la imagen", async () => {
    const share = vi.fn(async (_d: ShareData) => {});
    Object.assign(navigator, { canShare: (d: ShareData) => !!d.files?.length, share });
    expect(await compartir(RES, "http://localhost", dibujar)).toBe("compartido");
    const datos = share.mock.calls[0][0];
    expect(datos.text).toBe(RES.texto);
    expect(datos.files).toHaveLength(1);
    expect(datos.files![0]).toMatchObject({ name: "reto-6.png", type: "image/png" });
  });

  it("sin Web Share, copia el texto", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    expect(await compartir(RES, "http://localhost", dibujar)).toBe("copiado");
    expect(writeText).toHaveBeenCalledWith(RES.texto);
  });

  it("sin Web Share ni portapapeles (http en la red local): «fallo», sin romper", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    expect(await compartir(RES, "http://localhost", dibujar)).toBe("fallo");
  });

  it("si se cancela el diálogo de compartir, «cancelado» y no copia nada", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    Object.assign(navigator, { canShare: () => true, share: async () => { throw new DOMException("cancelado", "AbortError"); } });
    expect(await compartir(RES, "http://localhost", dibujar)).toBe("cancelado");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("«Descargar imagen» descarga el PNG con un enlace", async () => {
    const crear = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:imagen");
    const soltar = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    expect(await descargarImagen(RES, "http://localhost", dibujar)).toBe("descargado");
    expect(crear).toHaveBeenCalledWith(png);
    expect(clic).toHaveBeenCalled();
    [crear, soltar, clic].forEach((e) => e.mockRestore());
  });
});
