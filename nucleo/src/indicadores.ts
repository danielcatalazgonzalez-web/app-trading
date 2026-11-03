import type { Vela } from "./tipos";

/**
 * Indicadores con las fórmulas de la fábrica (fabrica/src/fabrica/indicadores.py), que son las de TradingView:
 * las medias exponenciales arrancan con la media simple de los n primeros valores válidos.
 * `null` significa «todavía no hay valor» (NaN en pandas).
 */
export type Serie = (number | null)[];

function suavizar(valores: Serie, n: number, alfa: number): Serie {
  const salida: Serie = new Array(valores.length).fill(null);
  const validos = valores.filter((v) => v !== null && !Number.isNaN(v)).length;
  if (validos < n) return salida;
  const p = valores.findIndex((v) => v !== null && !Number.isNaN(v));
  for (let i = p; i < valores.length; i++) {
    if (valores[i] === null || Number.isNaN(valores[i])) throw new Error("Hay huecos en mitad de la serie");
  }
  let anterior = 0;
  for (let i = p; i < p + n; i++) anterior += valores[i] as number;
  anterior /= n;
  salida[p + n - 1] = anterior;
  for (let i = p + n; i < valores.length; i++) {
    anterior = alfa * (valores[i] as number) + (1 - alfa) * anterior;
    salida[i] = anterior;
  }
  return salida;
}

/** Media móvil simple; vacía mientras falte algún valor de la ventana. */
export function sma(valores: Serie, n: number): Serie {
  return valores.map((_, i) => {
    if (i < n - 1) return null;
    let suma = 0;
    for (let j = i - n + 1; j <= i; j++) {
      const v = valores[j];
      if (v === null) return null;
      suma += v;
    }
    return suma / n;
  });
}

export function ema(valores: Serie, n: number): Serie {
  return suavizar(valores, n, 2 / (n + 1));
}

/** Media de Wilder, la que usan el RSI y el ATR. */
export function rma(valores: Serie, n: number): Serie {
  return suavizar(valores, n, 1 / n);
}

export function rsi(cierres: number[], n = 14): Serie {
  const subidas: Serie = [null];
  const bajadas: Serie = [null];
  for (let i = 1; i < cierres.length; i++) {
    const cambio = cierres[i] - cierres[i - 1];
    subidas.push(Math.max(cambio, 0));
    bajadas.push(Math.max(-cambio, 0));
  }
  const mediaSubida = rma(subidas, n);
  const mediaBajada = rma(bajadas, n);
  return mediaSubida.map((s, i) => {
    const b = mediaBajada[i];
    if (s === null || b === null) return null;
    if (b === 0) return 100;
    return 100 - 100 / (1 + s / b);
  });
}

const restar = (a: Serie, b: Serie): Serie => a.map((v, i) => (v === null || b[i] === null ? null : v - (b[i] as number)));

export function macd(cierres: number[], rapida = 12, lenta = 26, senal = 9): { macd: Serie; senal: Serie; hist: Serie } {
  const linea = restar(ema(cierres, rapida), ema(cierres, lenta));
  const lineaSenal = ema(linea, senal);
  return { macd: linea, senal: lineaSenal, hist: restar(linea, lineaSenal) };
}

/** Bandas de Bollinger con la desviación típica poblacional (ddof = 0), como la fábrica. */
export function bollinger(cierres: number[], n = 20, k = 2): { media: Serie; sup: Serie; inf: Serie } {
  const media = sma(cierres, n);
  const sup: Serie = [];
  const inf: Serie = [];
  media.forEach((m, i) => {
    if (m === null) {
      sup.push(null);
      inf.push(null);
      return;
    }
    let suma = 0;
    for (let j = i - n + 1; j <= i; j++) suma += (cierres[j] - m) ** 2;
    const desviacion = Math.sqrt(suma / n);
    sup.push(m + k * desviacion);
    inf.push(m - k * desviacion);
  });
  return { media, sup, inf };
}

export function atr(altos: number[], bajos: number[], cierres: number[], n = 14): Serie {
  const rango: Serie = altos.map((alto, i) => i === 0
    ? alto - bajos[i]
    : Math.max(alto - bajos[i], Math.abs(alto - cierres[i - 1]), Math.abs(bajos[i] - cierres[i - 1])));
  return rma(rango, n);
}

const combinar = (a: Serie, b: Serie, f: (x: number, y: number) => number): Serie =>
  a.map((x, i) => (x === null || b[i] === null ? null : f(x, b[i] as number)));

/** f sobre las n últimas (incluida la actual); vacía mientras falte alguna. */
function ventana(valores: Serie, n: number, f: (v: number[]) => number): Serie {
  return valores.map((_, i) => {
    if (i < n - 1) return null;
    const trozo = valores.slice(i - n + 1, i + 1);
    return trozo.some((v) => v === null) ? null : f(trozo as number[]);
  });
}

/** Media ponderada (ta.wma): pesos 1…n, el mayor en la vela más reciente. */
export function wma(valores: Serie, n: number): Serie {
  const pesos = (n * (n + 1)) / 2;
  return ventana(valores, n, (v) => v.reduce((suma, x, j) => suma + x * (j + 1), 0) / pesos);
}

/** Canal de Keltner de TradingView: EMA del cierre ± multiplicador × ATR de su período. */
export function keltner(altos: number[], bajos: number[], cierres: number[], n = 20, multiplicador = 2, nAtr = 10): { media: Serie; sup: Serie; inf: Serie } {
  const media = ema(cierres, n);
  const rango = atr(altos, bajos, cierres, nAtr);
  return { media, sup: combinar(media, rango, (m, r) => m + multiplicador * r), inf: combinar(media, rango, (m, r) => m - multiplicador * r) };
}

/** Canal de Donchian: el máximo de los máximos y el mínimo de los mínimos de las n últimas, y su punto medio. */
export function donchian(altos: number[], bajos: number[], n = 20): { sup: Serie; inf: Serie; media: Serie } {
  const sup = ventana(altos, n, (v) => Math.max(...v));
  const inf = ventana(bajos, n, (v) => Math.min(...v));
  return { sup, inf, media: combinar(sup, inf, (s, b) => (s + b) / 2) };
}

/** Parabolic SAR de Wilder, como `ta.sar` de Pine (la vela 0, sin valor). */
export function parabolicSar(altos: number[], bajos: number[], cierres: number[], inicio = 0.02, paso = 0.02, maximo = 0.2): Serie {
  const salida: Serie = cierres.length ? [null] : [];
  let sar = 0;
  let extremo = 0;
  let acel = inicio;
  let abajo = false;   // el SAR va por debajo del precio (tramo alcista)
  for (let i = 1; i < cierres.length; i++) {
    let primera = false;
    if (i === 1) {
      abajo = cierres[1] > cierres[0];
      extremo = abajo ? altos[1] : bajos[1];
      sar = abajo ? bajos[0] : altos[0];
      primera = true;
    }
    sar += acel * (extremo - sar);
    if (abajo) {
      if (sar > bajos[i]) [primera, abajo, sar, extremo, acel] = [true, false, Math.max(altos[i], extremo), bajos[i], inicio];
    } else if (sar < altos[i]) {
      [primera, abajo, sar, extremo, acel] = [true, true, Math.min(bajos[i], extremo), altos[i], inicio];
    }
    if (!primera && abajo && altos[i] > extremo) [extremo, acel] = [altos[i], Math.min(acel + paso, maximo)];
    else if (!primera && !abajo && bajos[i] < extremo) [extremo, acel] = [bajos[i], Math.min(acel + paso, maximo)];
    sar = abajo
      ? Math.min(sar, bajos[i - 1], i > 1 ? bajos[i - 2] : Number.POSITIVE_INFINITY)
      : Math.max(sar, altos[i - 1], i > 1 ? altos[i - 2] : Number.NEGATIVE_INFINITY);
    salida.push(sar);
  }
  return salida;
}

/**
 * Supertrend, como `ta.supertrend` de Pine, sobre (máximo + mínimo) / 2 y el ATR. `alcista`: la línea va por debajo
 * del precio. En la primera vela con ATR, las bandas son las suyas: es lo que hace el `nz()` de Pine con precios
 * reales, y aquí los precios son distancias a la entrada (también negativas).
 */
export function supertrend(altos: number[], bajos: number[], cierres: number[], nAtr = 10, factor = 3): { linea: Serie; alcista: (boolean | null)[] } {
  const rango = atr(altos, bajos, cierres, nAtr);
  const linea: Serie = [];
  const alcista: (boolean | null)[] = [];
  let sup: number | null = null;
  let inf: number | null = null;
  let anterior: number | null = null;
  rango.forEach((r, i) => {
    if (r === null) {
      linea.push(null);
      alcista.push(null);
      return;
    }
    const medio = (altos[i] + bajos[i]) / 2;
    let s = medio + factor * r;
    let b = medio - factor * r;
    if (sup !== null && inf !== null) {
      b = b > inf || cierres[i - 1] < inf ? b : inf;
      s = s < sup || cierres[i - 1] > sup ? s : sup;
    }
    const sube = i > 0 && rango[i - 1] !== null && (anterior === sup ? cierres[i] > s : cierres[i] >= b);
    const valor = sube ? b : s;
    linea.push(valor);
    alcista.push(sube);
    [sup, inf, anterior] = [s, b, valor];
  });
  return { linea, alcista };
}

/**
 * +DI, −DI y ADX con medias de Wilder, como `ta.dmi` de Pine: la vela 0 no tiene rango verdadero ni movimiento; si el
 * rango medio es 0, cada DI se queda con su valor anterior.
 */
export function dmi(altos: number[], bajos: number[], cierres: number[], nDi = 14, nAdx = 14): { mas: Serie; menos: Serie; adx: Serie } {
  const masDm: Serie = [null];
  const menosDm: Serie = [null];
  const rango: Serie = [null];
  for (let i = 1; i < cierres.length; i++) {
    const sube = altos[i] - altos[i - 1];
    const baja = bajos[i - 1] - bajos[i];
    masDm.push(sube > baja && sube > 0 ? sube : 0);
    menosDm.push(baja > sube && baja > 0 ? baja : 0);
    rango.push(Math.max(altos[i] - bajos[i], Math.abs(altos[i] - cierres[i - 1]), Math.abs(bajos[i] - cierres[i - 1])));
  }
  const tr = rma(rango, nDi);
  const di = (movimiento: Serie): Serie => {
    let ultimo: number | null = null;
    return rma(movimiento, nDi).map((m, i) => {
      const t = tr[i];
      if (m === null || t === null) return null;
      if (t !== 0) ultimo = (100 * m) / t;
      return ultimo;
    });
  };
  const mas = di(masDm);
  const menos = di(menosDm);
  const dx = combinar(mas, menos, (a, b) => Math.abs(a - b) / (a + b === 0 ? 1 : a + b));
  return { mas, menos, adx: rma(dx, nAdx).map((v) => (v === null ? null : 100 * v)) };
}

/**
 * 100 × (valor − mínimo) / (máximo − mínimo) de las n últimas; sin valor si el tramo es plano. «Plano» admite el ruido
 * de la coma flotante: un RSI que en teoría no se mueve oscila en la cifra 14 y haría saltar el Stoch RSI de 0 a 100.
 */
function estocasticoCrudo(valor: Serie, altos: Serie, bajos: Serie, n: number): Serie {
  const alto = ventana(altos, n, (v) => Math.max(...v));
  const bajo = ventana(bajos, n, (v) => Math.min(...v));
  return valor.map((x, i) => {
    const a = alto[i];
    const b = bajo[i];
    if (x === null || a === null || b === null || a - b <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) return null;
    return (100 * (x - b)) / (a - b);
  });
}

/** Estocástico de TradingView: %K = SMA (de su suavizado) del estocástico de n velas; %D = SMA de %K. */
export function estocastico(altos: number[], bajos: number[], cierres: number[], n = 14, suavizadoK = 1, nD = 3): { k: Serie; d: Serie } {
  const k = sma(estocasticoCrudo(cierres, altos, bajos, n), suavizadoK);
  return { k, d: sma(k, nD) };
}

/** Stoch RSI de TradingView: el estocástico del propio RSI, con K y D como SMA. */
export function stochRsi(cierres: number[], k = 3, d = 3, nRsi = 14, n = 14): { k: Serie; d: Serie } {
  const r = rsi(cierres, nRsi);
  const lineaK = sma(estocasticoCrudo(r, r, r, n), k);
  return { k: lineaK, d: sma(lineaK, d) };
}

/**
 * CCI sobre el precio típico: (típico − su SMA) / (0,015 × desviación media); sin valor si el tramo es plano (se mira
 * en los precios de la ventana: su media no sale exacta en coma flotante y la desviación no daría 0, sino ±66,67).
 */
export function cci(altos: number[], bajos: number[], cierres: number[], n = 20): Serie {
  const tipico = cierres.map((c, i) => (altos[i] + bajos[i] + c) / 3);
  return sma(tipico, n).map((m, i) => {
    if (m === null) return null;
    const trozo = tipico.slice(i - n + 1, i + 1);
    if (Math.max(...trozo) === Math.min(...trozo)) return null;
    let desviacion = 0;
    for (let j = i - n + 1; j <= i; j++) desviacion += Math.abs(tipico[j] - m);
    desviacion /= n;
    return desviacion === 0 ? null : (tipico[i] - m) / (0.015 * desviacion);
  });
}

const DIA = 86_400;
const NIVELES_DIA = ["pp", "r1", "r2", "r3", "s1", "s2", "s3", "maximo", "minimo"] as const;
export type NivelDia = (typeof NIVELES_DIA)[number];

/**
 * Pivotes clásicos y máximo y mínimo del día anterior para cada vela (`segundos`, en orden), con las D1 del setup
 * (que cortan a las 17:00 de Nueva York). El día de una vela es la última D1 que empieza antes que ella; sin valor si
 * es la primera, o si es la última conocida y la vela queda más allá de sus 24 horas (un día nuevo sin su D1).
 */
export function nivelesDia(segundos: number[], d1: Vela[]): Record<NivelDia, Serie> {
  const salida = Object.fromEntries(NIVELES_DIA.map((n) => [n, [] as Serie])) as Record<NivelDia, Serie>;
  let k = -1;
  for (const s of segundos) {
    while (k + 1 < d1.length && d1[k + 1][0] <= s) k++;
    if (k < 1 || (k === d1.length - 1 && s >= d1[k][0] + DIA)) {
      for (const n of NIVELES_DIA) salida[n].push(null);
      continue;
    }
    const [, , alto, bajo, cierre] = d1[k - 1];
    const pp = (alto + bajo + cierre) / 3;
    const r = alto - bajo;
    const valores: Record<NivelDia, number> = {
      pp, r1: 2 * pp - bajo, r2: pp + r, r3: pp + 2 * r, s1: 2 * pp - alto, s2: pp - r, s3: pp - 2 * r, maximo: alto, minimo: bajo,
    };
    for (const n of NIVELES_DIA) salida[n].push(valores[n]);
  }
  return salida;
}
