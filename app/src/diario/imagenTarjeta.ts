import type { Casilla, ResultadoDiario } from "../api/tipos";

const LADO = 1080;

/** «+2,4 R» o «−0,8 R»: como en el texto de la tarjeta. */
const rTarjeta = (r: number) => {
  const texto = Math.abs(r).toFixed(1).replace(".", ",");
  return `${texto === "0,0" ? "" : r > 0 ? "+" : "−"}${texto} R`;
};

/**
 * La imagen para compartir (spec del hito 6, §9): un PNG de 1080 × 1080 con el estilo editorial de la app (fondo y
 * colores del tema, el título en Instrument Serif), el número del reto, las 5 casillas (cuadrados de color, no emoji),
 * la R total y el enlace. Sin activos, fechas, direcciones ni precios.
 */
export async function dibujarTarjeta(r: ResultadoDiario, enlace: string): Promise<Blob> {
  const estilo = getComputedStyle(document.documentElement);
  const color = (nombre: string, otro: string) => estilo.getPropertyValue(nombre).trim() || otro;
  const c = {
    suelo: color("--suelo", "#0d0c0a"), papel: color("--papel", "#171614"), tinta: color("--tinta", "#f6f5f2"), gris: color("--gris", "#b7b4af"),
    linea: color("--linea", "#2d2b28"), sube: color("--sube", "#7ae3d6"), baja: color("--baja", "#fe9376"), hundido: color("--hundido", "#22201d"),
  };
  await Promise.all([
    document.fonts?.load('180px "Instrument Serif"'), document.fonts?.load('600 34px "Archivo Variable"'),
  ].map((p) => p?.catch(() => undefined)));

  const lienzo = document.createElement("canvas");
  lienzo.width = LADO;
  lienzo.height = LADO;
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("Sin lienzo para dibujar la imagen");
  ctx.fillStyle = c.suelo;
  ctx.fillRect(0, 0, LADO, LADO);
  ctx.textBaseline = "alphabetic";

  // el rótulo editorial y el número del reto
  ctx.fillStyle = c.gris;
  ctx.font = '600 34px "Archivo Variable", system-ui, sans-serif';
  ctx.letterSpacing = "6px";
  ctx.fillText("¿TÚ ENTRARÍAS?", 96, 170);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = c.tinta;
  ctx.font = '200px "Instrument Serif", Georgia, serif';
  ctx.fillText(`Reto #${r.numero}`, 90, 360);

  // las 5 casillas
  const relleno: Record<Casilla, string> = { acierto: c.sube, fallo: c.baja, duda: c.hundido };
  const lado = 150;
  const hueco = (LADO - 2 * 96 - 5 * lado) / 4;
  r.casillas.forEach((casilla, i) => {
    const x = 96 + i * (lado + hueco);
    ctx.fillStyle = relleno[casilla];
    ctx.beginPath();
    ctx.roundRect(x, 460, lado, lado, 24);
    ctx.fill();
    if (casilla === "duda") {
      ctx.strokeStyle = c.linea;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  });

  // la R total y el enlace
  ctx.fillStyle = r.rTotal > 0 ? c.sube : r.rTotal < 0 ? c.baja : c.tinta;
  ctx.font = '600 120px "Archivo Variable", system-ui, sans-serif';
  ctx.fillText(rTarjeta(r.rTotal), 90, 820);
  ctx.fillStyle = c.gris;
  ctx.font = '36px "Archivo Variable", system-ui, sans-serif';
  ctx.fillText(enlace.replace(/^https?:\/\//, ""), 96, 960);

  return new Promise((resolver, rechazar) =>
    lienzo.toBlob((b) => (b ? resolver(b) : rechazar(new Error("No se pudo crear la imagen"))), "image/png"));
}
