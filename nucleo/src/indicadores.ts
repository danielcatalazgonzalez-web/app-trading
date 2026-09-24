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
