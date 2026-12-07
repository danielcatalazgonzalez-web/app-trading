/**
 * Simulación de carga con jugadores ficticios (2026-12-07). Solo contra el servidor LOCAL
 * (`npm run dev:local -w @app/api`), que dice en cada respuesta lo que gastó de D1 y R2 (src/medir-local.ts): nunca
 * toca producción ni Firebase. Los recorridos imitan las peticiones que hace la app de verdad (grabadas con el
 * navegador el mismo día: al abrir cada pantalla, `GET /api/yo`). Hasta el recorte de escrituras del 2026-12-07, con
 * cuenta también `PUT /api/yo/preferencias` en cada pantalla; desde entonces la app solo las guarda cuando cambian (y
 * la primera vez en un dispositivo nuevo, si la cuenta no tiene).
 *
 *     npm run simular-carga -w @app/api                          # coste por jugador, tarea programada y avalancha
 *     npm run simular-carga -w @app/api -- --sin-avalancha       # solo el coste y la capacidad
 *     npm run simular-carga -w @app/api -- --avalancha 50,200    # otros tamaños de avalancha
 *     npm run simular-carga -w @app/api -- --solo-avalancha      # sin el coste por jugador
 *
 * Deja jugadores ficticios (ids «carga-…») en la base local: si la quieres limpia, guarda antes una copia de
 * api/.wrangler/state/v3/d1 con el servidor parado. El resultado completo va a api/.carga/ (ignorada por git).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CUOTAS_GRATIS, type Capacidad, type Gasto, NOMBRES_LIMITE, capacidadDiaria, gastoVacio, mezclar, percentil } from "./carga/capacidad.ts";

const BASE = "http://127.0.0.1:8787";
const CARPETA = path.join(import.meta.dirname, "..", ".carga");
const DECISIONES = { 1: ["entraria", "no_entraria", "dudo"], 2: ["compra", "venta", "no_operar"] } as const;
const PREFERENCIAS = JSON.stringify({ tema: "sistema" });
const argumento = (nombre: string) => {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alAzar = (min: number, max: number) => min + Math.random() * (max - min);
/** La fecha local, como la manda la app para el reto diario. */
const hoy = () => new Date().toLocaleDateString("sv-SE");

// ---------------------------------------------------------------------------------------------------------------- registro

interface MedidaRuta { n: number; ms: number[]; leidas: number; escritas: number; r2A: number; r2B: number; estados: Record<number, number> }

/** Lo que pasó en un tramo de la simulación, por ruta (con las cabeceras `x-medida-*` del servidor local). */
class Registro {
  rutas = new Map<string, MedidaRuta>();
  errores = 0;
  errores5xx = 0;

  apuntar(clave: string, ms: number, estado: number, cabeceras: Headers, esperado: boolean) {
    const m = this.rutas.get(clave) ?? { n: 0, ms: [], leidas: 0, escritas: 0, r2A: 0, r2B: 0, estados: {} };
    m.n++;
    m.ms.push(ms);
    m.leidas += Number(cabeceras.get("x-medida-leidas") ?? 0);
    m.escritas += Number(cabeceras.get("x-medida-escritas") ?? 0);
    m.r2A += Number(cabeceras.get("x-medida-r2a") ?? 0);
    m.r2B += Number(cabeceras.get("x-medida-r2b") ?? 0);
    m.estados[estado] = (m.estados[estado] ?? 0) + 1;
    this.rutas.set(clave, m);
    if (estado >= 400 && !esperado) this.errores++;
    if (estado >= 500) this.errores5xx++;
  }

  gasto(): Gasto {
    const g = gastoVacio();
    for (const m of this.rutas.values()) {
      g.peticiones += m.n;
      g.leidas += m.leidas;
      g.escritas += m.escritas;
      g.r2A += m.r2A;
      g.r2B += m.r2B;
    }
    return g;
  }

  porRuta() {
    return [...this.rutas.entries()]
      .map(([ruta, m]) => ({
        ruta, n: m.n, leidas: m.leidas, escritas: m.escritas, r2B: m.r2B, estados: m.estados,
        p50: Math.round(percentil(m.ms, 50)), p95: Math.round(percentil(m.ms, 95)), p99: Math.round(percentil(m.ms, 99)),
      }))
      .sort((a, b) => b.escritas - a.escritas || b.leidas - a.leidas);
  }

  todosLosMs(): number[] {
    return [...this.rutas.values()].flatMap((m) => m.ms);
  }
}

const normalizar = (metodo: string, ruta: string) => {
  const [camino, consulta] = ruta.split("?");
  const limpio = camino
    .replace(/\/sesiones\/(?!actual)[^/]+/, "/sesiones/:s")
    .replace(/\/setups\/[^/]+/, "/setups/:id")
    .replace(/\d{4}-\d{2}-\d{2}/, ":fecha")
    .replace(/\/duelos\/[^/]+/, "/duelos/:c")
    .replace(/\/semanal\/[^/]+/, "/semanal/:semana")
    .replace(/\/perfiles\/[^/]+/, "/perfiles/:apodo");
  const claves = consulta ? `?${[...new URLSearchParams(consulta).keys()].join("&")}` : "";
  return `${metodo} ${limpio}${claves}`;
};

// ---------------------------------------------------------------------------------------------------------------- jugador

let ipSiguiente = 1;
/**
 * El ritmo de una persona, por debajo de los frenos de la app: 120 peticiones por minuto y usuario (LIMITE_USUARIO) y
 * 30 respuestas por minuto (MAX_POR_MINUTO, src/limites.ts). Sin él, el jugador ficticio choca con esos frenos y lo
 * medido son negativas, no partidas.
 */
const MAX_PETICIONES_MINUTO = 100;
const PAUSA_ENTRE_RESPUESTAS_MS = 2_100;

/** Un jugador ficticio: su pase del «Google de mentira» local, su IP y sus peticiones apuntadas en un registro. */
class Jugador {
  readonly sub = `carga-${crypto.randomUUID()}`;
  readonly ip = `10.${(ipSiguiente >> 16) & 255}.${(ipSiguiente >> 8) & 255}.${ipSiguiente++ & 255}`;
  private token = "";
  private recientes: number[] = [];
  private ultimaRespuesta = 0;

  constructor(public registro: Registro, readonly registrado: boolean) {}

  /** Espera lo que haga falta para no pasar de los frenos (la comprobación y el apunte van juntos, sin await en medio). */
  private async ritmo(esRespuesta: boolean) {
    for (;;) {
      const ahora = Date.now();
      this.recientes = this.recientes.filter((t) => ahora - t < 60_000);
      const porPeticiones = this.recientes.length >= MAX_PETICIONES_MINUTO ? 60_000 - (ahora - this.recientes[0]) + 50 : 0;
      const porRespuesta = esRespuesta ? this.ultimaRespuesta + PAUSA_ENTRE_RESPUESTAS_MS - ahora : 0;
      const espera = Math.max(porPeticiones, porRespuesta);
      if (espera <= 0) break;
      await esperar(espera);
    }
    this.recientes.push(Date.now());
    if (esRespuesta) this.ultimaRespuesta = Date.now();
  }

  async pase() {
    const cuerpo = { sub: this.sub, proveedor: this.registrado ? "google.com" : "anonymous", ...(this.registrado ? { email: `${this.sub}@prueba.local` } : {}) };
    const r = await fetch(`${BASE}/api/dev/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    this.token = ((await r.json()) as { token: string }).token;
  }

  async api<T = unknown>(metodo: string, ruta: string, cuerpo?: unknown, esperados: number[] = []): Promise<{ estado: number; datos: T | null }> {
    await this.ritmo(metodo === "POST" && ruta === "/api/respuestas");
    const cabeceras: Record<string, string> = { Authorization: `Bearer ${this.token}`, "CF-Connecting-IP": this.ip };
    if (cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
    const inicio = performance.now();
    let estado = 0;
    let texto = "";
    let respuesta: Response | null = null;
    try {
      respuesta = await fetch(`${BASE}${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
      estado = respuesta.status;
      texto = await respuesta.text();
    } catch {
      estado = 599;   // sin respuesta (conexión rechazada o cortada)
    }
    this.registro.apuntar(normalizar(metodo, ruta), performance.now() - inicio, estado, respuesta?.headers ?? new Headers(), esperados.includes(estado));
    let datos: T | null = null;
    try {
      datos = texto ? (JSON.parse(texto) as T) : null;
    } catch { /* no era JSON */ }
    return { estado, datos: estado < 400 ? datos : null };
  }

  guardarPreferencias() {
    return this.api("PUT", "/api/yo/preferencias", { preferencias: PREFERENCIAS });
  }
}

// ---------------------------------------------------------------------------------------------------------------- recorridos

/** Primera visita de un invitado: bienvenida, «Tengo 18 años o más» e Inicio (grabado con el navegador). */
async function abrirInvitadoNuevo(j: Jugador) {
  await j.pase();
  await j.api("GET", "/api/yo", undefined, [403]);   // aún sin alta
  await j.api("POST", "/api/alta", { turnstile: "local" });
  await j.api("GET", "/api/yo");
  await j.api("PUT", "/api/yo", { mayorEdad: true });
  await Promise.all([j.api("GET", "/api/yo"), j.api("GET", `/api/diario?fecha=${hoy()}`)]);
}

/** Inicio con cuenta: la app pide todo esto a la vez al abrir. */
async function inicioRegistrado(j: Jugador) {
  await Promise.all(["/api/yo", "/api/yo/preferencias", "/api/yo/rango", "/api/sesiones/actual", "/api/semanal", "/api/duelos",
    `/api/diario?fecha=${hoy()}`, "/api/rankings/torneo/yo", "/api/fondeo/actual"].map((r) => j.api("GET", r)));
}

async function abrirRegistradoNuevo(j: Jugador) {
  await j.pase();
  await j.api("GET", "/api/yo", undefined, [403]);
  await j.api("POST", "/api/alta", { turnstile: "local" });
  await inicioRegistrado(j);
  await j.guardarPreferencias();   // la primera vez en este dispositivo, la cuenta aún no tiene: sube las suyas
}

type Pausa = () => Promise<void>;
const sinPausa: Pausa = async () => {};

/** Una sesión de Entrenar: crearla y, por cada setup, el «antes» y la respuesta. */
async function entrenar(j: Jugador, nivel: 1 | 2, tamano: number, pausa: Pausa = sinPausa) {
  await j.api("GET", "/api/yo");
  const { datos } = await j.api<{ id: string; setups: string[] }>("POST", "/api/sesiones", { tipo: "entrenamiento", nivel, tamano, filtros: {} });
  if (!datos) return;
  for (const [i, setup] of datos.setups.entries()) {
    await j.api("GET", `/api/sesiones/${datos.id}/setups/${setup}/antes`);
    await pausa();
    await j.api("POST", "/api/respuestas", { sesion: datos.id, setup, decision: DECISIONES[nivel][i % 3] });
  }
  await j.api("GET", "/api/yo");
  if (!j.registrado) await j.api("GET", "/api/yo");
}

/** El reto diario: 5 setups de «¿Entrarías?» y el resultado. */
async function diario(j: Jugador) {
  const fecha = hoy();
  await Promise.all([j.api("GET", "/api/yo"), j.api("GET", `/api/diario?fecha=${fecha}`)]);
  const { datos } = await j.api<{ sesion: string; setups: string[] }>("POST", "/api/diario", { fecha });
  if (!datos) return;
  for (const [i, setup] of datos.setups.entries()) {
    await j.api("GET", `/api/sesiones/${datos.sesion}/setups/${setup}/antes`);
    await j.api("POST", "/api/respuestas", { sesion: datos.sesion, setup, decision: DECISIONES[1][i % 3] });
  }
  await j.api("GET", `/api/diario/${fecha}/resultado`);
}

const PANTALLAS = {
  rankings: ["/api/yo", "/api/rankings/puntuacion", "/api/yo/privacidad", "/api/yo/rango"],
  progreso: ["/api/yo", "/api/progreso/decisiones?desde=0"],
  competir: ["/api/yo", "/api/semanal", "/api/rankings/torneo/yo", "/api/yo/rango", "/api/yo/rango", "/api/duelos"],
  perfil: ["/api/yo", "/api/yo/privacidad", "/api/yo/rango", "/api/yo/rango"],
  examenes: ["/api/yo", "/api/examenes"],
  // el invitado, en Inicio y en Progreso, solo pide quién es (grabado con el navegador)
  inicioInvitado: ["/api/yo", "/api/yo"],
} as const;

async function pantalla(j: Jugador, nombre: keyof typeof PANTALLAS) {
  await Promise.all(PANTALLAS[nombre].map((r) => j.api("GET", r)));
}

async function elegirApodo(j: Jugador) {
  const apodo = `carga${j.sub.slice(6, 14)}`;
  await j.api("GET", `/api/yo/apodo/libre?apodo=${apodo}`);
  await j.api("PUT", "/api/yo/apodo", { apodo });
}

/** Un examen entero: 30 setups, cerrarlo y ver la revisión. */
async function examen(j: Jugador) {
  await j.api("GET", "/api/yo");
  const { datos } = await j.api<{ id: string; setups: string[] }>("POST", "/api/sesiones", { tipo: "examen" });
  if (!datos) return 0;
  for (const [i, setup] of datos.setups.entries()) {
    await j.api("GET", `/api/sesiones/${datos.id}/setups/${setup}/antes`);
    await j.api("POST", "/api/respuestas", { sesion: datos.id, setup, decision: DECISIONES[2][i % 3] });
  }
  await j.api("POST", `/api/sesiones/${datos.id}/terminar`);
  await j.api("GET", `/api/sesiones/${datos.id}/revision`);
  await pantalla(j, "examenes");
  return datos.setups.length;
}

/** Contestar los setups de una sesión de torneo o de duelo, probando las decisiones de los dos niveles. */
async function contestar(j: Jugador, sesion: string, setups: string[]) {
  for (const [i, setup] of setups.entries()) {
    await j.api("GET", `/api/sesiones/${sesion}/setups/${setup}/antes`);
    const primera = await j.api("POST", "/api/respuestas", { sesion, setup, decision: DECISIONES[2][i % 3] }, [400]);
    if (primera.estado === 400) await j.api("POST", "/api/respuestas", { sesion, setup, decision: DECISIONES[1][i % 3] });
  }
}

async function torneoSemanal(j: Jugador) {
  const { datos: estado } = await j.api<{ semana: string }>("GET", "/api/semanal");
  const { datos } = await j.api<{ sesion: string; setups: string[]; respondidos: string[] }>("POST", "/api/semanal");
  if (datos) await contestar(j, datos.sesion, datos.setups.filter((s) => !datos.respondidos.includes(s)));
  // la clasificación de la semana en curso no existe hasta que se cierra: 404 a propósito (src/semanal.ts)
  if (estado?.semana) await j.api("GET", `/api/semanal/${estado.semana}`, undefined, [404]);
}

async function retarADuelo(j: Jugador) {
  const { datos } = await j.api<{ codigo: string; tuSesion: { sesion: string; setups: string[] } | null }>("POST", "/api/duelos");
  if (!datos) return;
  if (datos.tuSesion) await contestar(j, datos.tuSesion.sesion, datos.tuSesion.setups);
  await j.api("GET", `/api/duelos/${datos.codigo}`);
}

// ---------------------------------------------------------------------------------------------------------------- medir

async function medidasDelServidor(): Promise<Gasto & { pasadasTarea: number; consultas: number }> {
  const r = await fetch(`${BASE}/api/dev/medidas`);
  if (!r.ok) throw new Error(`/api/dev/medidas respondió ${r.status}`);
  return (await r.json()) as Gasto & { pasadasTarea: number; consultas: number };
}

async function ponerACero() {
  await fetch(`${BASE}/api/dev/medidas`, { method: "DELETE" });
}

/** Mide un tramo: pone a cero el contador del servidor, lo ejecuta y compara el total con lo apuntado por cabeceras. */
async function medir(nombre: string, tramo: (registro: Registro) => Promise<void>) {
  const registro = new Registro();
  await ponerACero();
  const inicio = performance.now();
  await tramo(registro);
  const segundos = (performance.now() - inicio) / 1000;
  const servidor = await medidasDelServidor();
  const gasto = registro.gasto();
  if (servidor.escritas !== gasto.escritas || servidor.leidas !== gasto.leidas) {
    console.warn(`  (aviso) ${nombre}: el servidor contó ${servidor.leidas}/${servidor.escritas} y las cabeceras ${gasto.leidas}/${gasto.escritas}`);
  }
  return { nombre, gasto: { peticiones: servidor.peticiones, leidas: servidor.leidas, escritas: servidor.escritas, r2A: servidor.r2A, r2B: servidor.r2B },
    consultas: servidor.consultas, errores: registro.errores, segundos: Math.round(segundos * 10) / 10, porRuta: registro.porRuta() };
}

/** Una pasada de la tarea programada (cada 15 minutos en producción), con lo que gasta mientras dura. */
async function pasadaTarea() {
  await ponerACero();
  await fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("*/15 * * * *")}`);
  let anterior = "";
  for (let i = 0; i < 60; i++) {
    await esperar(1000);
    const m = await medidasDelServidor();
    const ahora = JSON.stringify(m);
    if (m.pasadasTarea >= 1 && ahora === anterior) return m;
    anterior = ahora;
  }
  return medidasDelServidor();
}

// ---------------------------------------------------------------------------------------------------------------- avalancha

/**
 * N jugadores ficticios a la vez: cada uno entra como invitado, juega 10 setups pensando de 2 a 4 s cada uno (el freno
 * de 30 respuestas por minuto no deja menos de 2,1 s) y vuelve a Inicio. Al ranking no va: es solo para registrados
 * (403 «solo_registrados») y la app, a un invitado, ni siquiera se lo pide.
 */
async function avalancha(n: number) {
  const registro = new Registro();
  await ponerACero();
  const pausa: Pausa = () => esperar(alAzar(500, 3000));
  const inicio = performance.now();
  await Promise.all(Array.from({ length: n }, async () => {
    const j = new Jugador(registro, false);
    await esperar(alAzar(0, 1000));   // no llegan todos en el mismo milisegundo
    await abrirInvitadoNuevo(j);
    await entrenar(j, 1, 10, pausa);
    await pantalla(j, "inicioInvitado");
  }));
  const segundos = (performance.now() - inicio) / 1000;
  const total = registro.gasto();
  const todos = registro.todosLosMs();
  return {
    jugadores: n, segundos: Math.round(segundos * 10) / 10, peticiones: total.peticiones,
    porSegundo: Math.round(total.peticiones / segundos), errores: registro.errores, errores5xx: registro.errores5xx,
    ms: { p50: Math.round(percentil(todos, 50)), p95: Math.round(percentil(todos, 95)), p99: Math.round(percentil(todos, 99)), max: Math.round(Math.max(...todos)) },
    porRuta: registro.porRuta().filter((r) => r.n >= n).map(({ ruta, n: veces, p50, p95, p99, estados }) => ({ ruta, veces, p50, p95, p99, estados })),
  };
}

// ---------------------------------------------------------------------------------------------------------------- principal

const formato = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString("es-ES") : "sin límite");

function contarCapacidad(nombre: string, c: Capacidad) {
  const partes = (Object.keys(c.porLimite) as (keyof Capacidad["porLimite"])[])
    .map((k) => `${k} ${formato(c.porLimite[k])}`).join(" · ");
  console.log(`  ${nombre.padEnd(34)} ${formato(c.maximo).padStart(7)} al día — se acaba antes: ${NOMBRES_LIMITE[c.primero]}  [${partes}]`);
}

async function costeYCapacidad(resultado: Record<string, unknown>) {
  console.log("1) Lo que gasta cada tipo de jugador (uno detrás de otro, sin prisa)");
  const invitado = await medir("Invitado que prueba (día 1)", async (reg) => {
    const j = new Jugador(reg, false);
    await abrirInvitadoNuevo(j);
    await entrenar(j, 1, 10);
    await pantalla(j, "inicioInvitado");
    await pantalla(j, "inicioInvitado");
  });

  const habitualJ = new Jugador(new Registro(), true);
  await abrirRegistradoNuevo(habitualJ);   // su primer día, sin medir: así el día medido ya tiene historia
  await entrenar(habitualJ, 2, 20);
  const habitual = await medir("Habitual con cuenta (un día normal)", async (reg) => {
    habitualJ.registro = reg;
    await inicioRegistrado(habitualJ);
    await diario(habitualJ);
    await entrenar(habitualJ, 2, 20);
    await pantalla(habitualJ, "rankings");
    await pantalla(habitualJ, "progreso");
    await pantalla(habitualJ, "competir");
  });

  const fuerteJ = new Jugador(new Registro(), true);
  await abrirRegistradoNuevo(fuerteJ);
  await elegirApodo(fuerteJ);
  await entrenar(fuerteJ, 2, 20);
  const competitivo = await medir("Competitivo (día fuerte, sin examen)", async (reg) => {
    fuerteJ.registro = reg;
    await inicioRegistrado(fuerteJ);
    await diario(fuerteJ);
    await entrenar(fuerteJ, 2, 20);
    await torneoSemanal(fuerteJ);
    await retarADuelo(fuerteJ);
    await pantalla(fuerteJ, "rankings");
    await pantalla(fuerteJ, "competir");
    await pantalla(fuerteJ, "progreso");
    await pantalla(fuerteJ, "perfil");
  });
  let setupsExamen = 0;
  const unExamen = await medir("Un examen (30 setups)", async (reg) => {
    fuerteJ.registro = reg;
    setupsExamen = await examen(fuerteJ);
  });
  for (const t of [invitado, habitual, competitivo, unExamen]) {
    const g = t.gasto;
    console.log(`  ${t.nombre.padEnd(38)} ${String(g.peticiones).padStart(4)} peticiones · ${formato(g.leidas).padStart(7)} filas leídas · ${String(g.escritas).padStart(4)} escritas · R2 ${g.r2B} lecturas · ${t.errores} errores`);
  }
  if (!setupsExamen) console.warn("  (aviso) el examen no se pudo empezar: su coste no cuenta");

  console.log("\n2) Lo que gasta la app sola: la tarea programada (cada 15 minutos, 96 veces al día)");
  const pasadas = [];
  for (let i = 0; i < 3; i++) pasadas.push(await pasadaTarea());
  // La primera pasada hace el trabajo atrasado (cerrar el día de métricas, preparar retos, vaciar cachés), que en
  // producción toca una vez al día; las demás, casi nada. Al día: una pasada como la más cara y 95 como la más barata.
  const peso = (p: Gasto) => p.leidas + p.escritas * 50;
  const cara = pasadas.reduce((a, b) => (peso(b) > peso(a) ? b : a));
  const barata = pasadas.reduce((a, b) => (peso(b) < peso(a) ? b : a));
  const tareaDia: Gasto = {
    peticiones: 96,   // por si Cloudflare cuenta cada pasada como una petición: son pocas igualmente
    leidas: cara.leidas + barata.leidas * 95, escritas: cara.escritas + barata.escritas * 95,
    r2A: cara.r2A + barata.r2A * 95, r2B: cara.r2B + barata.r2B * 95,
  };
  for (const p of pasadas) console.log(`  pasada: ${p.consultas} consultas · ${formato(p.leidas)} filas leídas · ${p.escritas} escritas`);
  console.log(`  al día (una cara + 95 baratas): ${formato(tareaDia.leidas)} filas leídas · ${formato(tareaDia.escritas)} escritas`);

  console.log("\n3) Cuántos jugadores al día caben en el plan gratuito (después de la tarea programada)");
  const competitivoConExamen = mezclar([{ gasto: competitivo.gasto, peso: 1 }]);
  // como mucho 3 exámenes al mes (90 decisiones): un día cualquiera, una décima de examen
  for (const k of Object.keys(competitivoConExamen) as (keyof Gasto)[]) competitivoConExamen[k] += unExamen.gasto[k] / 10;
  const mezcla = mezclar([{ gasto: invitado.gasto, peso: 6 }, { gasto: habitual.gasto, peso: 3 }, { gasto: competitivoConExamen, peso: 1 }]);
  const capacidades = {
    invitado: capacidadDiaria(invitado.gasto, tareaDia),
    habitual: capacidadDiaria(habitual.gasto, tareaDia),
    competitivo: capacidadDiaria(competitivoConExamen, tareaDia),
    mezcla: capacidadDiaria(mezcla, tareaDia),
  };
  contarCapacidad("Solo invitados que prueban", capacidades.invitado);
  contarCapacidad("Solo habituales", capacidades.habitual);
  contarCapacidad("Solo competitivos (con examen)", capacidades.competitivo);
  contarCapacidad("Mezcla 60 % / 30 % / 10 %", capacidades.mezcla);
  Object.assign(resultado, { perfiles: { invitado, habitual, competitivo, unExamen }, tarea: { pasadas, tareaDia }, mezcla, capacidades });
}

async function principal() {
  const prueba = await fetch(`${BASE}/api/dev/medidas`).catch(() => null);
  if (!prueba?.ok) {
    console.error(`No encuentro el servidor local con medidas en ${BASE}. Arráncalo con «npm run dev:local -w @app/api».`);
    process.exit(1);
  }
  const resultado: Record<string, unknown> = { fecha: new Date().toISOString(), base: BASE, cuotas: CUOTAS_GRATIS };

  if (!process.argv.includes("--solo-avalancha")) await costeYCapacidad(resultado);
  else console.log("(sin coste por jugador: --solo-avalancha)");

  if (!process.argv.includes("--sin-avalancha")) {
    const tamanos = (argumento("--avalancha") ?? "50,200,500").split(",").map(Number).filter((n) => n > 0);
    console.log("\n4) Avalancha: muchos jugadores a la vez en el servidor local (indicativo: no es la red de Cloudflare)");
    const niveles = [];
    for (const n of tamanos) {
      const nivel = await avalancha(n);
      niveles.push(nivel);
      console.log(`  ${String(n).padStart(4)} a la vez: ${nivel.peticiones} peticiones en ${nivel.segundos} s (${nivel.porSegundo}/s) · ` +
        `espera típica ${nivel.ms.p50} ms, el 95 % en menos de ${nivel.ms.p95} ms, la peor ${nivel.ms.max} ms · ${nivel.errores} errores (${nivel.errores5xx} del servidor)`);
      await esperar(3000);
    }
    resultado.avalancha = niveles;
  }

  mkdirSync(CARPETA, { recursive: true });
  const fichero = path.join(CARPETA, `resultado-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(fichero, JSON.stringify(resultado, (_, v) => (v === Infinity ? "sin límite" : v), 2));
  console.log(`\nTodo el detalle (por ruta, con tiempos y estados) en ${path.relative(process.cwd(), fichero)}`);
}

await principal();
