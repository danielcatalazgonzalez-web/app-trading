import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { type JWTVerifyGetKey, SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { SQL_ALTA } from "../src/auth";
import { crearApp } from "../src/app";
import type { Env } from "../src/env";
import { type FilaSetup, RESERVA_COMPETICION, SQL_INSERTAR_SETUP, azarDe, valoresFila } from "../src/catalogo";
import { type ResultadoLado, type SetupAntes, type SetupDespues, normalizarApodo, periodoAnterior, periodoDe } from "@app/nucleo";

const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "clave-prueba", alg: "RS256", use: "sig" };
export const clavesPrueba = createLocalJWKSet({ keys: [jwk] });
export const otraClavePrivada = (await generateKeyPair("RS256")).privateKey;
/** Turnstile de prueba: solo vale el token «valido». */
export const turnstilePrueba = async (t: string) => t === "valido";
export const appConClaves = (claves: JWTVerifyGetKey) => crearApp({ claves, verificarTurnstile: turnstilePrueba });
export const app = appConClaves(clavesPrueba);

export interface OpcionesToken {
  sub?: string;
  proyecto?: string;
  caduca?: number;        // segundos desde 1970
  proveedor?: string;
  identidades?: Record<string, string[]>;   // reclamación firebase.identities (vacía en una cuenta anónima)
  /** email_verified: el enlace por email y Google lo traen a true; una cuenta con contraseña recién creada, a false. */
  emailVerificado?: boolean;
  clave?: CryptoKey;
  alta?: boolean;   // por defecto el usuario ya está dado de alta
  /** auth_time (segundos): cuándo se identificó; por defecto, ahora; null, sin él. */
  autenticadoEn?: number | null;
}

export async function token(opciones: OpcionesToken = {}): Promise<string> {
  const proyecto = opciones.proyecto ?? env.FIREBASE_PROYECTO;
  const sub = opciones.sub ?? crypto.randomUUID();
  const proveedor = opciones.proveedor ?? "google.com";   // por defecto, un registrado (el invitado tiene límites)
  if (opciones.alta ?? true) {
    await env.DB.prepare(SQL_ALTA).bind(sub, proveedor === "anonymous" ? 1 : 0, new Date().toISOString()).run();
  }
  const autenticadoEn = opciones.autenticadoEn === undefined ? Math.floor(Date.now() / 1000) : opciones.autenticadoEn;
  return new SignJWT({
    firebase: { sign_in_provider: proveedor, identities: opciones.identidades ?? {} },
    ...(opciones.emailVerificado === undefined ? {} : { email_verified: opciones.emailVerificado }),
    ...(autenticadoEn === null ? {} : { auth_time: autenticadoEn }),
  })
    .setProtectedHeader({ alg: "RS256", kid: "clave-prueba" })
    .setIssuer(`https://securetoken.google.com/${proyecto}`)
    .setAudience(proyecto)
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(opciones.caduca ?? Math.floor(Date.now() / 1000) + 3600)
    .sign(opciones.clave ?? privateKey);
}

export interface OpcionesPeticion {
  token?: string;
  cuerpo?: unknown;
  cuerpoCrudo?: string;
  origen?: string;
  ip?: string;                // por defecto, una distinta en cada petición (así no salta el límite por IP)
  entorno?: Partial<Env>;     // para sustituir bindings, p. ej. un limitador lleno
  cabeceras?: Record<string, string>;
}

const ipAlAzar = () => `10.${Array.from(crypto.getRandomValues(new Uint8Array(3))).join(".")}`;

/** Limitador que siempre responde «límite superado» y apunta las claves que le piden. */
export function limitadorLleno(claves: string[] = []): RateLimit {
  return { limit: async ({ key }: { key: string }) => { claves.push(key); return { success: false }; } } as RateLimit;
}

export async function pedir(metodo: string, ruta: string, opciones: OpcionesPeticion = {},
                            aplicacion = app): Promise<Response> {
  const cabeceras = new Headers();
  if (opciones.token) cabeceras.set("Authorization", `Bearer ${opciones.token}`);
  if (opciones.origen) cabeceras.set("Origin", opciones.origen);
  cabeceras.set("CF-Connecting-IP", opciones.ip ?? ipAlAzar());
  for (const [clave, valor] of Object.entries(opciones.cabeceras ?? {})) cabeceras.set(clave, valor);
  let cuerpo: string | undefined = opciones.cuerpoCrudo;
  if (opciones.cuerpo !== undefined) {
    cabeceras.set("Content-Type", "application/json");
    cuerpo = JSON.stringify(opciones.cuerpo);
  }
  const peticion = new Request(`https://api.prueba${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo });
  const ctx = createExecutionContext();
  const entorno = opciones.entorno ? { ...env, ...opciones.entorno } : env;
  const respuesta = await aplicacion.fetch!(peticion, entorno, ctx);
  await waitOnExecutionContext(ctx);
  return respuesta;
}

const ALFABETO = "abcdefghijkmnpqrstuvwxyz23456789";

/** Id válido (12 caracteres del alfabeto de la fábrica) distinto para cada número. */
export function idPrueba(i: number): string {
  let s = "";
  let x = i;
  do {
    s = ALFABETO[x % 32] + s;
    x = Math.floor(x / 32);
  } while (x > 0);
  return s.padStart(12, "a");
}

export function fila(i: number, cambios: Partial<FilaSetup> = {}): FilaSetup {
  const id = idPrueba(i);
  return {
    id, activo: "xauusd", estilo: "intradia", estrategia: "rebote_rsi", direccion: "compra",
    tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil",
    indicadores: '["RSI"]', reserva: 0, azar: azarDe(id), momento: null, cierre: null, ...cambios,
  };
}

/** Como `fila`, del grupo del que salen el examen y el Competitivo. */
export const filaCompeticion = (i: number, cambios: Partial<FilaSetup> = {}): FilaSetup => fila(i, { reserva: RESERVA_COMPETICION, ...cambios });

const ESTRATEGIAS_REALES = ["cruce_medias", "rebote_rsi", "cruce_macd", "bollinger", "ruptura_rango", "retroceso_tendencia"];

/** Catálogo de 24 activos («act00»…«act23») con 500 setups cada uno, unos 83 por estrategia (spec del hito 10, §8 bis). */
export function catalogo24(base: number): FilaSetup[] {
  return Array.from({ length: 24 * 500 }, (_, i) => fila(base + i, {
    activo: `act${String(i % 24).padStart(2, "0")}`, estrategia: ESTRATEGIAS_REALES[Math.floor(i / 24) % 6],
  }));
}

export async function sembrarFilas(filas: FilaSetup[]): Promise<void> {
  for (let i = 0; i < filas.length; i += 100) {
    await env.DB.batch(filas.slice(i, i + 100).map((f) => env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(f))));
  }
}

export async function gz(datos: unknown): Promise<ArrayBuffer> {
  const flujo = new Blob([JSON.stringify(datos)]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(flujo).arrayBuffer();
}

/** Un fichero comprimido con ese texto tal cual: para lo que JSON.stringify no escribe (un NaN, un JSON a medias). */
export const gzTexto = (texto: string): Promise<ArrayBuffer> =>
  new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();

/**
 * Un «después» que solo se puede leer por la cola: los lados al final, como los escribe la fábrica, y unas velas con un
 * NaN, que el JSON entero no admite. Para probar que quien lo lee no pasa por las velas.
 */
export const despuesSoloCola = (id: string, compra: ResultadoLado, venta: ResultadoLado): Promise<ArrayBuffer> =>
  gzTexto(`{"v":1,"id":"${id}","velas":{"M5":[[0,NaN,1,-1,0,1]]},"compra":${JSON.stringify(compra)},"venta":${JSON.stringify(venta)}}`);

export function antesDe(f: FilaSetup): SetupAntes {
  return {
    v: 1, id: f.id, activo: f.activo, nombre: "Prueba", familia: "metales",
    estilo: f.estilo as SetupAntes["estilo"], estrategia: f.estrategia, direccion: f.direccion as "compra" | "venta",
    unidad: "$", decimales: 2, stop: 2, objetivo: 2.4, ratio: 1.2, dia_semana: 1, hora_utc: "10:05",
    etiquetas: { tendencia: "alcista", volatilidad: "normal", sesion: "londres", dificultad: "facil",
                 puntos_dificultad: 0, indicadores: ["RSI"] },
    velas: { M5: [[-300, -0.5, 1, -1, 0, 1]] },
  };
}

export function despuesDe(f: FilaSetup, rCompra = 1.17, rVenta = -1.03): SetupDespues {
  return {
    v: 1, id: f.id, velas: { M5: [[0, 0, 3, -0.5, 2.4, 1]] },
    compra: { r: rCompra, toca: "objetivo", minutos: 12 },
    venta: { r: rVenta, toca: "stop", minutos: 12 },
  };
}

export async function sembrarCompletos(filas: FilaSetup[]): Promise<void> {
  await sembrarFilas(filas);
  for (const f of filas) {
    await env.SETUPS.put(`antes/${f.id}.json.gz`, await gz(antesDe(f)));
    await env.SETUPS.put(`despues/${f.id}.json.gz`, await gz(despuesDe(f)));
  }
}

/**
 * Cambia el «después» de esos setups por uno con el spread por encima de medio stop (informe del 2026-12-07, punto 1b),
 * con la física de la fábrica: la venta, en el stop con −1,6 R (un spread de 0,6 R); la compra, en el objetivo con el
 * ratio menos el spread (1,2 − 0,6).
 */
export async function ponerSpreadAlto(filas: FilaSetup[]): Promise<void> {
  for (const f of filas) await env.SETUPS.put(`despues/${f.id}.json.gz`, await gz(despuesDe(f, 0.6, -1.6)));
}

/** El R2 de las pruebas apuntando la clave de cada lectura (`get`), en orden. */
export function contarLecturasR2(): { bucket: R2Bucket; claves: string[] } {
  const claves: string[] = [];
  const bucket = new Proxy(env.SETUPS, {
    get(o, k) {
      const v = Reflect.get(o, k, o);
      if (typeof v !== "function") return v;
      if (k !== "get") return v.bind(o);
      return (...argumentos: unknown[]) => {
        claves.push(String(argumentos[0]));
        return (v as (...a: unknown[]) => unknown).apply(o, argumentos);
      };
    },
  });
  return { bucket, claves };
}

export async function nuevaSesion(t: string, cuerpo: Record<string, unknown> = {}): Promise<{ id: string; setups: string[] }> {
  const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, ...cuerpo } });
  if (r.status !== 201) throw new Error(`No se pudo crear la sesión: ${r.status}`);
  return r.json();
}

/** El examen, con la única petición que admite: no se elige nada (spec del 2026-10-29, §4.3). */
export async function nuevoExamen(t: string): Promise<{ id: string; setups: string[] }> {
  const r = await pedir("POST", "/api/sesiones", { token: t, cuerpo: { tipo: "examen" } });
  if (r.status !== 201) throw new Error(`No se pudo crear el examen: ${r.status}`);
  return r.json();
}

/**
 * Saca del catálogo público y del grupo del examen y el Competitivo lo que sembraron antes las otras pruebas del fichero, que comparten el
 * almacenamiento: así solo pueden salir los setups que siembre la prueba. El 9 no significa nada: es «retirado».
 */
export async function retirarCatalogo(): Promise<void> {
  await env.DB.prepare("UPDATE setups SET reserva = 9 WHERE reserva IN (0, 1)").run();
}

/**
 * Cambia de grupo lo sembrado (0, público; 1, examen y Competitivo). Hoy ningún setup puede estar en los dos, pero las
 * defensas entre modos tienen que aguantar si un cambio del catálogo mueve alguno: las pruebas lo simulan así.
 */
export async function moverGrupo(desde: 0 | 1, hasta: 0 | 1): Promise<void> {
  await env.DB.prepare("UPDATE setups SET reserva = ? WHERE reserva = ?").bind(hasta, desde).run();
}

/** El «sub» (id de usuario) de un pase de prueba, sin verificar la firma. */
export function decodificarSub(t: string): string {
  const cuerpo = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return (JSON.parse(atob(cuerpo)) as { sub: string }).sub;
}

export function responder(t: string, sesion: string, setup: string, decision: string): Promise<Response> {
  return pedir("POST", "/api/respuestas", { token: t, cuerpo: { sesion, setup, decision } });
}

/**
 * Setups de un activo con momento y cierre (spec del hito 7), uno cada `cadaMin` minutos desde `desde`, con sus
 * ficheros. El «después» da `r(i)` a la compra (la dirección de la estrategia) y lo contrario a la venta.
 */
export async function sembrarMes(o: { activo: string; base: number; n: number; desde?: string; cadaMin?: number; cierre?: number;
  estilo?: string; dificultad?: string; reserva?: FilaSetup["reserva"]; r?: (i: number) => number;
  despues?: (f: FilaSetup, i: number) => SetupDespues }): Promise<FilaSetup[]> {
  const desde = Date.parse(o.desde ?? "2024-03-01T00:00:00Z");
  const cada = (o.cadaMin ?? 720) * 60_000;
  const r = o.r ?? (() => 1);
  const filas = Array.from({ length: o.n }, (_, i) => fila(o.base + i, {
    activo: o.activo, estilo: o.estilo ?? "intradia", cierre: o.cierre ?? 60, ...(o.dificultad ? { dificultad: o.dificultad } : {}),
    ...(o.reserva !== undefined ? { reserva: o.reserva } : {}),
    momento: new Date(desde + i * cada).toISOString().replace(/\.\d{3}Z$/, "Z"),
  }));
  await sembrarFilas(filas);
  for (const [i, f] of filas.entries()) {
    await env.SETUPS.put(`antes/${f.id}.json.gz`, await gz(antesDe(f)));
    await env.SETUPS.put(`despues/${f.id}.json.gz`, await gz(o.despues?.(f, i) ?? despuesDe(f, r(i), -r(i))));
  }
  return filas;
}

/**
 * La reserva del reto diario sembrada a mano (spec del hito 6, §5): `activos` activos («dia00»…) con `n` setups cada
 * uno, uno cada 12 h, intradía y swing alternos y las tres dificultades repartidas; con reserva = 2, su fila «libre»
 * en la cola y sus ficheros (el «después» dura 24 h, así que llega al siguiente setup del activo).
 */
export async function sembrarReserva(activos: number, n: number, base = 50_000): Promise<FilaSetup[]> {
  const dificultades = ["facil", "media", "dificil"];
  const filas = Array.from({ length: activos * n }, (_, k) => {
    const a = Math.floor(k / n);
    const i = k % n;
    return fila(base + k, {
      activo: `dia${String(a).padStart(2, "0")}`, estilo: i % 2 ? "swing" : "intradia", dificultad: dificultades[(i + a) % 3], reserva: 2,
      momento: new Date(Date.UTC(2024, 0, 1) + a * 3_600_000 + i * 43_200_000).toISOString().replace(/\.\d{3}Z$/, "Z"), cierre: 60,
    });
  });
  await sembrarFilas(filas);
  for (let i = 0; i < filas.length; i += 50) {
    await env.DB.batch(filas.slice(i, i + 50).map((f) =>
      env.DB.prepare("INSERT INTO reserva_diario (setup, activo, momento, estado) VALUES (?, ?, ?, 'libre')").bind(f.id, f.activo, f.momento)));
  }
  for (const f of filas) {
    await env.SETUPS.put(`antes/${f.id}.json.gz`, await gz(antesDe(f)));
    await env.SETUPS.put(`despues/${f.id}.json.gz`, await gz({
      ...despuesDe(f, 1.2, -1), velas: { M5: Array.from({ length: 289 }, (_, j) => [j * 300, 0, 1, -1, 0, 1]) },
    }));
  }
  return filas;
}

/**
 * La reserva del torneo semanal sembrada a mano (spec del hito 9, §7.4): `activos` activos con `porActivo` setups cada uno
 * (como `sembrarReserva`), todos de uso «semanal». Por defecto, 22 activos: un torneo de 20 tiene de sobra.
 */
export async function sembrarSemanal({ activos = 22, porActivo = 3, base = 70_000 }: { activos?: number; porActivo?: number; base?: number } = {}):
    Promise<FilaSetup[]> {
  const filas = await sembrarReserva(activos, porActivo, base);
  for (let i = 0; i < filas.length; i += 90) {
    const trozo = filas.slice(i, i + 90).map((f) => f.id);
    await env.DB.prepare(`UPDATE reserva_diario SET uso = 'semanal' WHERE setup IN (${trozo.map(() => "?").join(", ")})`).bind(...trozo).run();
  }
  return filas;
}

const TABLAS_RANGOS = ["apodos_retenidos", "puntuaciones", "puntuaciones_setups", "puntuaciones_dias", "aciertos_mes", "diario_semanas",
                       "torneos_fondeo", "dias_torneo", "temporadas_rango", "cierres", "semanales", "semanal_setups", "semanal_participantes",
                       "duelos", "medallas", "clasificaciones"];

let apodos = 0;

/** Un usuario registrado con apodo (o sin él, u oculto) y su token. */
export async function conApodo(o: { apodo?: string | null; oculto?: boolean } = {}): Promise<{ id: string; t: string; apodo: string | null }> {
  const id = crypto.randomUUID();
  const t = await token({ sub: id });
  const apodo = o.apodo === undefined ? `jug${++apodos}x${Math.floor(Math.random() * 1e6)}` : o.apodo;
  await env.DB.prepare("UPDATE usuarios SET apodo = ?2, apodo_normal = ?3, oculto = ?4 WHERE id = ?1")
    .bind(id, apodo, apodo === null ? null : normalizarApodo(apodo), o.oculto ? 1 : 0).run();
  return { id, t, apodo };
}

/** Vacía las tablas del hito 8 (puntuaciones, apodos retenidos, totales por periodo y torneo), para el «beforeEach» de sus pruebas. */
/** La temporada de `instante` ya cerrada por la tarea (el rango y las medallas del Competitivo): ese mantenimiento no tiene trabajo. */
export async function sinTemporadasPorCerrar(instante: number): Promise<void> {
  const temporada = periodoDe("temporada", instante).clave;
  await env.DB.batch([`rango:${temporada}`, `competitivo:${periodoAnterior("temporada", temporada)}`]
    .map((clave) => env.DB.prepare("INSERT OR IGNORE INTO cierres (clave, hecho) VALUES (?, ?)").bind(clave, new Date(instante).toISOString())));
}

export async function vaciarTablasRangos(): Promise<void> {
  await env.DB.batch(TABLAS_RANGOS.map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
}

/**
 * El D1 de las pruebas sumando las filas leídas (meta.rows_read) y escritas (meta.rows_written, con los índices) de cada
 * consulta y de cada sentencia de cada lote: lo que cuenta para las cuotas diarias del plan gratuito (auditoría del
 * 2026-11-04, §3.3; el mismo medidor que su arnés; las escrituras, desde la simulación de carga del 2026-12-07).
 */
export function medirFilas(): { db: D1Database; filas: () => number; escritas: () => number; consultas: () => number } {
  let filas = 0;
  let escritas = 0;
  let consultas = 0;
  const sumar = <T>(r: T): T => {
    consultas++;
    const meta = (r as { meta?: { rows_read?: number; rows_written?: number } })?.meta;
    filas += meta?.rows_read ?? 0;
    escritas += meta?.rows_written ?? 0;
    return r;
  };
  const envolver = (s: D1PreparedStatement): D1PreparedStatement => {
    const all = s.all.bind(s);
    const run = s.run.bind(s);
    const o = s as unknown as Record<string, unknown>;
    o.all = async () => sumar(await all());
    o.run = async () => sumar(await run());
    o.first = async (col?: string) => {
      const r = sumar(await all()) as { results: Record<string, unknown>[] };
      const f = r.results[0] ?? null;
      return col ? (f ? f[col] : null) : f;
    };
    const bind = s.bind.bind(s);
    s.bind = (...v: unknown[]) => envolver(bind(...v));
    return s;
  };
  const db = new Proxy(env.DB, {
    get(o, k) {
      if (k === "prepare") return (sql: string) => envolver(o.prepare(sql));
      if (k === "batch") return async (ss: D1PreparedStatement[]) => (await o.batch(ss)).map((r) => sumar(r));
      const v = Reflect.get(o, k, o);
      return typeof v === "function" ? v.bind(o) : v;
    },
  });
  return { db, filas: () => filas, escritas: () => escritas, consultas: () => consultas };
}

/** Lo más que debería hacer una petición: D1 admite unas 50 consultas por petición en el plan gratuito; esto deja margen. */
export const TOPE_CONSULTAS = 40;

/** El D1 de las pruebas, contando cada consulta suelta y cada sentencia de cada lote (cada una cuenta como una). */
export function contarConsultas(): { db: D1Database; consultas: () => number } {
  let n = 0;
  const contar = (s: D1PreparedStatement): D1PreparedStatement => {
    for (const m of ["first", "all", "run", "raw"] as const) {
      const original = (s[m] as (...a: unknown[]) => unknown).bind(s);
      (s as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => { n++; return original(...a); };
    }
    const bind = s.bind.bind(s);
    s.bind = (...valores: unknown[]) => contar(bind(...valores));
    return s;
  };
  const db = new Proxy(env.DB, {
    get(o, k) {
      if (k === "prepare") return (sql: string) => contar(o.prepare(sql));
      if (k === "batch") return (sentencias: D1PreparedStatement[]) => { n += sentencias.length; return o.batch(sentencias); };
      const v = Reflect.get(o, k, o);
      return typeof v === "function" ? v.bind(o) : v;
    },
  });
  return { db, consultas: () => n };
}
