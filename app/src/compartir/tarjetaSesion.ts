/**
 * La tarjeta de una sesión de Entrenar (spec del 2026-10-29, §4.6, diseño A de la maqueta): lo que enseña, sacado de la
 * sesión guardada en el dispositivo, y su imagen, un PNG de 1080 × 1350 dibujado en el navegador. Nunca sale del
 * dispositivo salvo que el usuario la comparta.
 */
import { type DecisionRevelada, PCT_AZAR_NIVEL2, aciertoDe, rEstrategia } from "@app/nucleo";
import { resumirValores } from "../catalogo/filtros";
import { estadisticas } from "../estadisticas";
import type { SesionGuardada } from "../sesion/tipos";
import { T } from "../textos";

export type CasillaTarjeta = "acierto" | "fallo" | "dudo";

export interface DatosTarjeta {
  fecha: string;
  eleccion: string;                                 // lo elegido: activos, estilo, dificultad y nivel
  aciertos: number;
  decisiones: number;                               // las que cuentan para el %: reveladas y sin «Dudo»
  pct: number | null;                               // aciertos ÷ decisiones, redondeado; null sin decisiones
  pctAzar: number;                                  // lo que se acierta al azar: 50 en el nivel 1 y 33 en el 2
  rTotal: number;
  entradas: number;
  desglose: { etiqueta: string; valor: string }[];
  casillas: CasillaTarjeta[];                       // una por setup revelado, en el orden de la sesión
  mejorRacha: number;                               // aciertos seguidos («Dudo» corta la racha)
}

const FECHA = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });
const SIN_CATEGORIAS = { activo: "", estrategia: "", tendencia: "", volatilidad: "", sesion: "", dificultad: "" };
/** «fácil», «fácil y media», «fácil, media y difícil». */
const enumerar = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : xs[0]);
const de = (ds: DecisionRevelada[], acertada: (d: DecisionRevelada) => boolean) => `${ds.filter(acertada).length}/${ds.length}`;

function eleccionDe(s: SesionGuardada, nombres: Record<string, string>): string {
  const { activos = [], estilos = [], dificultades = [] } = s.filtros;
  const etiquetas = Object.fromEntries(activos.map((id) => [id, nombres[id] ?? id.toUpperCase()]));
  return [
    resumirValores(activos, etiquetas, T.tarjetaSesion.todosLosActivos),
    estilos.length ? resumirValores(estilos, T.filtros.estilos, "") : null,
    dificultades.length ? T.tarjetaSesion.dificultad(enumerar(dificultades.map((d) => (T.filtros.dificultades[d] ?? d).toLowerCase()))) : null,
    T.tarjetaSesion.nivel(s.nivel),
  ].filter(Boolean).join(" · ");
}

/** Los datos de la tarjeta: solo las respuestas con resultado (las fallidas y las pendientes no cuentan). */
export function datosTarjeta(s: SesionGuardada, hoy: Date, nombres: Record<string, string> = {}): DatosTarjeta {
  const reveladas: DecisionRevelada[] = s.ids.flatMap((setup) => {
    const r = s.respuestas[setup];
    if (!r || r.estado === "fallida" || !r.resultado) return [];
    return [{ setup, nivel: s.nivel, decision: r.decision, direccion: r.resultado.direccion, rCompra: r.resultado.compra.r,
              rVenta: r.resultado.venta.r, categorias: SIN_CATEGORIAS }];
  });
  const casillas = reveladas.map((d): CasillaTarjeta => {
    const acierto = aciertoDe(d);
    return acierto === null ? "dudo" : acierto ? "acierto" : "fallo";
  });
  const aciertos = casillas.filter((c) => c === "acierto").length;
  const decisiones = casillas.filter((c) => c !== "dudo").length;
  let racha = 0;
  let mejorRacha = 0;
  for (const c of casillas) {
    racha = c === "acierto" ? racha + 1 : 0;
    mejorRacha = Math.max(mejorRacha, racha);
  }
  const decididas = reveladas.filter((d) => aciertoDe(d) !== null);
  const conDecision = (decision: string) => decididas.filter((d) => d.decision === decision);
  const desglose = s.nivel === 1
    ? [{ etiqueta: T.tarjetaSesion.ganadores, valor: de(decididas.filter((d) => rEstrategia(d) > 0), (d) => d.decision === "entraria") },
       { etiqueta: T.tarjetaSesion.perdedores, valor: de(decididas.filter((d) => rEstrategia(d) < 0), (d) => d.decision === "no_entraria") }]
    : [{ etiqueta: T.tarjetaSesion.compras, valor: de(conDecision("compra"), (d) => aciertoDe(d) === true) },
       { etiqueta: T.tarjetaSesion.ventas, valor: de(conDecision("venta"), (d) => aciertoDe(d) === true) },
       { etiqueta: T.tarjetaSesion.noOperar, valor: de(conDecision("no_operar"), (d) => aciertoDe(d) === true) }];
  const e = estadisticas(s);
  return {
    fecha: FECHA.format(hoy), eleccion: eleccionDe(s, nombres), aciertos, decisiones,
    pct: decisiones ? Math.round((aciertos / decisiones) * 100) : null, pctAzar: s.nivel === 1 ? 50 : Math.round(PCT_AZAR_NIVEL2),
    rTotal: e.rTotal, entradas: e.operaciones, desglose, casillas, mejorRacha,
  };
}

const ANCHO = 1080;
const ALTO = 1350;
const MARGEN = 80;
const UTIL = ANCHO - 2 * MARGEN;
const HUECO = 24;
/** Los colores de la maqueta: la tarjeta es siempre oscura, tenga la app el tema que tenga. */
const COLORES = {
  fondo: "#171614", caja: "#22201d", linea: "#2d2b28", tinta: "#f6f5f2", tinta2: "#d9d7d3", gris: "#b7b4af",
  sube: "#7ae3d6", baja: "#fe9376", acierto: "#04736a", fallo: "#b34121", dudo: "#3f3d38",
};
const SERIF = '"Instrument Serif", Georgia, serif';
const SANS = '"Archivo Variable", system-ui, sans-serif';

/** «+4,2 R» o «−0,8 R», como la tarjeta del reto diario. */
const rTarjeta = (r: number) => {
  const texto = Math.abs(r).toFixed(1).replace(".", ",");
  return `${texto === "0,0" ? "" : r > 0 ? "+" : "−"}${texto} R`;
};

/** Parte el texto en líneas que quepan en `ancho` con la fuente puesta (como mucho `max`; la última se recorta con «…»). */
function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number, max: number): string[] {
  const salida: string[] = [];
  let actual = "";
  for (const palabra of texto.split(" ")) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (actual && ctx.measureText(prueba).width > ancho) {
      salida.push(actual);
      actual = palabra;
    } else actual = prueba;
  }
  salida.push(actual);
  if (salida.length <= max) return salida;
  const ultima = salida.slice(max - 1).join(" ");
  let recortada = ultima;
  while (recortada && ctx.measureText(`${recortada}…`).width > ancho) recortada = recortada.slice(0, -1).trimEnd();
  return [...salida.slice(0, max - 1), `${recortada}…`];
}

/** La fuente en el mayor tamaño (hasta `tamano`) con el que el texto cabe en `ancho`. */
function ajustar(ctx: CanvasRenderingContext2D, texto: string, fuente: (tamano: number) => string, tamano: number, ancho: number) {
  let t = tamano;
  ctx.font = fuente(t);
  while (t > 24 && ctx.measureText(texto).width > ancho) ctx.font = fuente(--t);
}

/** Una caja de cifras: el rótulo (en una o dos líneas), el valor y una nota debajo. */
function caja(ctx: CanvasRenderingContext2D, x: number, y: number, ancho: number, alto: number,
              c: { rotulo: string; valor: string; colorValor?: string; tamanoValor: number; nota?: string }) {
  ctx.fillStyle = COLORES.caja;
  ctx.beginPath();
  ctx.roundRect(x, y, ancho, alto, 32);
  ctx.fill();
  const dentro = ancho - 2 * 36;
  ctx.fillStyle = COLORES.gris;
  ctx.font = `600 24px ${SANS}`;
  ctx.letterSpacing = "4px";
  lineas(ctx, c.rotulo.toUpperCase(), dentro, 2).forEach((l, i) => ctx.fillText(l, x + 36, y + 58 + i * 34));
  ctx.letterSpacing = "0px";
  ctx.fillStyle = c.colorValor ?? COLORES.tinta;
  ajustar(ctx, c.valor, (t) => `600 ${t}px ${SANS}`, c.tamanoValor, dentro);
  ctx.fillText(c.valor, x + 36, y + (c.nota ? alto - 70 : alto - 40));
  if (c.nota) {
    ctx.fillStyle = COLORES.gris;
    ctx.font = `28px ${SANS}`;
    ctx.fillText(c.nota, x + 36, y + alto - 30);
  }
}

/** La imagen de la tarjeta: un PNG de 1080 × 1350 (4:5, se lee bien en el móvil y en historias) con las letras de la app. */
/** El preajuste «Colores para daltónicos» (DESIGN.md) también en la tarjeta: azul y naranja en lugar de verde y rojo. */
const C_DALTONICO = { sube: "#69c1fc", baja: "#fb9f44", acierto: "#0060a6", fallo: "#ad5004" };

export async function dibujarTarjeta(d: DatosTarjeta, daltonico = false): Promise<Blob> {
  const C = daltonico ? { ...COLORES, ...C_DALTONICO } : COLORES;
  await Promise.all([
    document.fonts?.load(`120px ${SERIF}`), document.fonts?.load(`italic 44px ${SERIF}`), document.fonts?.load(`600 28px ${SANS}`),
    document.fonts?.load(`36px ${SANS}`),
  ].map((p) => p?.catch(() => undefined)));
  const lienzo = document.createElement("canvas");
  lienzo.width = ANCHO;
  lienzo.height = ALTO;
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("Sin lienzo para dibujar la tarjeta");
  ctx.fillStyle = C.fondo;
  ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.textBaseline = "alphabetic";

  // todo el bloque, del rótulo al pie, va centrado en vertical: lo que mide depende de las líneas de lo elegido y de las
  // filas de casillas (la sesión más larga, 50 setups, llena el lienzo)
  ctx.font = `36px ${SANS}`;
  const eleccion = lineas(ctx, d.eleccion, UTIL, 2);
  const filas = Math.max(1, Math.ceil(d.casillas.length / 10));
  const alto = 240 + (eleccion.length - 1) * 50 + 56 + 220 + HUECO + 200 + 48 + filas * 36 + (filas - 1) * 12 + 64 + 70;
  const arriba = Math.max(MARGEN, (ALTO - alto) / 2);

  // el rótulo con la fecha, los aciertos como titular y lo elegido
  ctx.fillStyle = C.gris;
  ctx.font = `600 28px ${SANS}`;
  ctx.letterSpacing = "5px";
  ctx.fillText(T.tarjetaSesion.etiqueta(d.fecha).toUpperCase(), MARGEN, arriba + 28);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = C.tinta;
  const titulo = T.tarjetaSesion.titulo(d.aciertos, d.decisiones);
  ajustar(ctx, titulo, (t) => `${t}px ${SERIF}`, 128, UTIL);
  ctx.fillText(titulo, MARGEN - 4, arriba + 170);
  ctx.fillStyle = C.tinta2;
  ctx.font = `36px ${SANS}`;
  eleccion.forEach((l, i) => ctx.fillText(l, MARGEN, arriba + 240 + i * 50));
  let y = arriba + 240 + (eleccion.length - 1) * 50 + 56;

  // aciertos frente al azar y resultado
  const mitad = (UTIL - HUECO) / 2;
  caja(ctx, MARGEN, y, mitad, 220, { rotulo: T.tarjetaSesion.aciertos, valor: d.pct === null ? "—" : `${d.pct} %`, tamanoValor: 88,
                                     nota: T.tarjetaSesion.azar(d.pctAzar) });
  caja(ctx, MARGEN + mitad + HUECO, y, mitad, 220, {
    rotulo: T.tarjetaSesion.resultado, valor: rTarjeta(d.rTotal), tamanoValor: 88, nota: T.tarjetaSesion.entradas(d.entradas),
    colorValor: d.rTotal > 0 ? C.sube : d.rTotal < 0 ? C.baja : C.tinta,
  });
  y += 220 + HUECO;

  // el desglose: ganadores y perdedores (nivel 1), o compras, ventas y «no operar» (nivel 2)
  const n = d.desglose.length;
  const ancho = (UTIL - HUECO * (n - 1)) / n;
  d.desglose.forEach((x, i) => caja(ctx, MARGEN + i * (ancho + HUECO), y, ancho, 200, { rotulo: x.etiqueta, valor: x.valor, tamanoValor: 64 }));
  y += 200 + 48;

  // una casilla por setup, 10 por fila
  const lado = (UTIL - 9 * 12) / 10;
  const relleno: Record<CasillaTarjeta, string> = { acierto: C.acierto, fallo: C.fallo, dudo: C.dudo };
  d.casillas.forEach((c, i) => {
    ctx.fillStyle = relleno[c];
    ctx.beginPath();
    ctx.roundRect(MARGEN + (i % 10) * (lado + 12), y + Math.floor(i / 10) * (36 + 12), lado, 36, 10);
    ctx.fill();
  });
  y += filas * 36 + (filas - 1) * 12 + 64;

  // el pie: la mejor racha y el nombre de la app
  ctx.fillStyle = C.linea;
  ctx.fillRect(MARGEN, y, UTIL, 2);
  y += 62;
  ctx.fillStyle = C.gris;
  ctx.font = `28px ${SANS}`;
  ctx.fillText(T.tarjetaSesion.racha(d.mejorRacha), MARGEN, y);
  const { antes, azar, despues } = T.marca;
  const partes: [string, string, string][] = [[antes, `44px ${SERIF}`, C.tinta], [azar, `italic 44px ${SERIF}`, C.gris], [despues, `44px ${SERIF}`, C.tinta]];
  const anchos = partes.map(([texto, fuente]) => {
    ctx.font = fuente;
    return ctx.measureText(texto).width;
  });
  let x = ANCHO - MARGEN - anchos.reduce((a, b) => a + b, 0);
  partes.forEach(([texto, fuente, color], i) => {
    ctx.font = fuente;
    ctx.fillStyle = color;
    ctx.fillText(texto, x, y + 2);
    x += anchos[i];
  });

  return new Promise((resolver, rechazar) =>
    lienzo.toBlob((b) => (b ? resolver(b) : rechazar(new Error("No se pudo crear la imagen"))), "image/png"));
}
