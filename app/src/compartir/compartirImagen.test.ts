import { afterEach, describe, expect, it, vi } from "vitest";
import { simularPantalla } from "../test/preparar";
import { compartirImagen } from "./compartirImagen";

const png = new Blob(["png"], { type: "image/png" });
const nav = navigator as unknown as Record<string, unknown>;

/** Las descargas que empezaría el navegador: el nombre del fichero y la dirección del PNG. */
function vigilarDescargas() {
  const descargas: { nombre: string; href: string }[] = [];
  const crear = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:tarjeta");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    descargas.push({ nombre: this.download, href: this.href });
  });
  return { descargas, crear };
}

afterEach(() => {
  delete nav.canShare;
  delete nav.share;
  vi.restoreAllMocks();
});

describe("compartir la tarjeta como imagen (spec del 2026-10-29, §4.1 y §4.6)", () => {
  it("en el móvil, si el navegador puede compartir ficheros, la comparte como PNG y no la descarga", async () => {
    simularPantalla({ movil: true });
    const { descargas } = vigilarDescargas();
    const share = vi.fn(async (_d: ShareData) => {});
    Object.assign(navigator, { canShare: (d: ShareData) => !!d.files?.length, share });
    expect(await compartirImagen(png, "tarjeta.png")).toBe("compartida");
    expect(share.mock.calls[0][0].files).toEqual([expect.objectContaining({ name: "tarjeta.png", type: "image/png" })]);
    expect(descargas).toEqual([]);
  });

  it("en el móvil, si se cierra el diálogo de compartir, «cancelada» y no se descarga", async () => {
    simularPantalla({ movil: true });
    const { descargas } = vigilarDescargas();
    Object.assign(navigator, { canShare: () => true, share: async () => { throw new DOMException("cerrado", "AbortError"); } });
    expect(await compartirImagen(png, "tarjeta.png")).toBe("cancelada");
    expect(descargas).toEqual([]);
  });

  it("en el ordenador se descarga, aunque el navegador sepa compartir ficheros (Chrome en Windows, Safari en macOS)", async () => {
    const { descargas, crear } = vigilarDescargas();
    const share = vi.fn();
    Object.assign(navigator, { canShare: () => true, share });
    expect(await compartirImagen(png, "tarjeta.png")).toBe("descargada");
    expect(crear).toHaveBeenCalledWith(png);
    expect(descargas).toEqual([{ nombre: "tarjeta.png", href: "blob:tarjeta" }]);
    expect(share).not.toHaveBeenCalled();
  });

  it("en el móvil sin compartir ficheros, sin Web Share, o si compartir falla por otra cosa, se descarga (Review Focus 5)", async () => {
    simularPantalla({ movil: true });
    const { descargas } = vigilarDescargas();
    Object.assign(navigator, { canShare: () => false, share: vi.fn() });
    expect(await compartirImagen(png, "a.png")).toBe("descargada");
    delete nav.canShare;
    delete nav.share;
    expect(await compartirImagen(png, "b.png")).toBe("descargada");
    Object.assign(navigator, { canShare: () => true, share: async () => { throw new DOMException("sin permiso", "NotAllowedError"); } });
    expect(await compartirImagen(png, "c.png")).toBe("descargada");
    expect(descargas.map((d) => d.nombre)).toEqual(["a.png", "b.png", "c.png"]);
  });
});
