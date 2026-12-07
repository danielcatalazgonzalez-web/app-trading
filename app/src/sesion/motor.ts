import type { FiltrosSesion, SetupAntes } from "@app/nucleo";
import { type Cliente, ErrorApi } from "../api/cliente";
import type { CambioPuntuacion, Decision, Nivel, ExamenActual } from "../api/tipos";
import { eurosDeDistancia } from "../lotes";
import type { Almacen, EnvioPendiente, RespuestaGuardada, SesionGuardada } from "./tipos";

/** Versión gratuita: como mucho 5 setups descargados sin responder (lo impone también la API). */
export const MAX_DESCARGADOS = 5;
export const ESPERAS_COLA = [1000, 2000, 4000, 8000, 16000, 30000];
/** Sesiones de entrenamiento a medias a la vez (la activa más las aparcadas). */
export const MAX_SESIONES = 5;
/** El examen, igual para todos (spec del 2026-10-29, §4.3): 30 setups de nivel 2 que elige la API. */
export const TAMANO_EXAMEN = 30;
export const NIVEL_EXAMEN: Nivel = 2;

/** Lo que pide «empezar»: Entrenar (con `tipo` o sin él) elige nivel, tamaño y filtros; el examen no elige nada. */
export type PedirSesion = { tipo: "examen" } | { tipo?: "entrenamiento"; nivel: Nivel; tamano: number; filtros: FiltrosSesion };
/** Errores con los que el servidor nunca aceptará esa respuesta: petición no válida o setup inexistente. */
// Respuestas que no se pueden resolver nunca: se marcan como fallidas y no se reintentan. «reservado»: ese setup está en
// tu examen, reto o duelo abierto, y Entrenar no lo enseña antes (auditoría del 2026-11-04, §3.2.1).
const ERRORES_DEFINITIVOS = ["peticion", "no_encontrado", "examen_cerrado", "limite_invitado", "reservado"];

export type FaseMotor = "sin_sesion" | "creando" | "en_curso" | "terminada";

export interface EstadoMotor {
  cargado: boolean;                                 // ya se leyó lo guardado en el dispositivo
  fase: FaseMotor;
  sesion: SesionGuardada | null;
  aparcadas: SesionGuardada[];                      // las demás de entrenamiento a medias, para seguirlas luego
  antes: Readonly<Record<string, SetupAntes>>;     // «antes» descargados de la sesión (los que quedan por ver)
  // el último «empezar» que falló, con su modo: sobrevive a la navegación (también va del resumen a Entrenar) y Entrenar
  // lo enseña solo en ese modo
  errorCreacion: { tipo: SesionGuardada["tipo"]; error: ErrorApi } | null;
  limiteDia: boolean;
  limiteInvitado: boolean;                          // el invitado ya usó sus 20 setups de prueba
  examenCerrado: boolean;                           // el examen en curso ya está cerrado en el servidor (p. ej. desde otro dispositivo)
  sinConexion: boolean;
  ritmo: boolean;                                   // el servidor pidió ir más despacio (límite por minuto): se espera y sigue solo
  errorEnvio: ErrorApi | null;                      // el último envío de la cola que falló sin ser un corte (se reintenta): cerrar el examen no lo espera
  pendientes: number;                               // respuestas en la cola (de esta sesión o de anteriores)
}

const esDeRitmo = (e: ErrorApi | null) => e?.codigo === "limite_minuto" || e?.codigo === "limite_ritmo";

export interface DependenciasMotor {
  cliente: Cliente;
  almacen: Almacen;
  esperar?: (ms: number) => Promise<void>;
}

const faseDe = (s: SesionGuardada): FaseMotor => (s.indice >= s.ids.length ? "terminada" : "en_curso");
/** Una de entrenamiento sin terminar: al empezar o seguir otra se aparca en vez de borrarse. */
const aMedias = (s: SesionGuardada | null): s is SesionGuardada => !!s && s.tipo !== "examen" && s.indice < s.ids.length;
const numeroLibre = (ocupados: (number | undefined)[]) => {
  let n = 1;
  while (ocupados.includes(n)) n++;
  return n;
};
/** La sesión con el cambio aplicado a la respuesta de ese setup (con `null`, la respuesta se borra). */
function conCambio(s: SesionGuardada, setup: string, cambio: Partial<RespuestaGuardada> | null): SesionGuardada {
  const respuestas = { ...s.respuestas };
  if (cambio) respuestas[setup] = { ...respuestas[setup], ...cambio };
  else delete respuestas[setup];
  return { ...s, respuestas };
}
/** Respuestas que el servidor ya tiene de esta sesión (las de antes, en otro dispositivo, más las enviadas desde aquí). */
const enviadasDe = (s: SesionGuardada) =>
  (s.respondidasPrevias ?? 0) + Object.values(s.respuestas).filter((r) => r.estado === "enviada").length;
/**
 * Si de los setups anteriores al de la posición `p` ya no queda ninguno por contestar ni por enviar: cada uno está
 * enviado (aquí o en otro dispositivo), saltado o fallido.
 */
const anterioresResueltos = (s: SesionGuardada, p: number) => s.ids.slice(0, p).every((id, i) => {
  const r = s.respuestas[id];
  return r ? r.estado !== "pendiente" : s.saltados.includes(id) || i < s.indice;
});

/**
 * Lógica de una sesión de entrenamiento, sin React: guarda todo en el dispositivo, mantiene descargados los
 * 5 siguientes setups y envía las respuestas con una cola que sobrevive a cortes de red y a recargas.
 */
export class MotorSesion {
  private estado: EstadoMotor = {
    cargado: false, fase: "sin_sesion", sesion: null, aparcadas: [], antes: {}, errorCreacion: null,
    limiteDia: false, limiteInvitado: false, examenCerrado: false, sinConexion: false, ritmo: false, errorEnvio: null, pendientes: 0,
  };
  private readonly oyentes = new Set<(estado: EstadoMotor) => void>();
  private readonly oyentesLlegada = new Set<(setup: string) => void>();
  private cola: EnvioPendiente[] = [];
  private enviando = false;
  private precargando = false;
  private repetirPrecarga = false;
  private reintentoProgramado = false;
  private fallosDescarga = 0;
  private despertar: (() => void) | null = null;
  private readonly esperar: (ms: number) => Promise<void>;
  private esperandoCambio: (() => void)[] = [];

  constructor(private readonly dep: DependenciasMotor) {
    this.esperar = dep.esperar ?? ((ms) => new Promise<void>((listo) => setTimeout(listo, ms)));
  }

  obtener(): EstadoMotor {
    return this.estado;
  }

  suscribir(oyente: (estado: EstadoMotor) => void): () => void {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  }

  /** Avisa cuando llega el resultado de un setup de la sesión en curso. */
  alLlegar(oyente: (setup: string) => void): () => void {
    this.oyentesLlegada.add(oyente);
    return () => this.oyentesLlegada.delete(oyente);
  }

  private emitir(cambios: Partial<EstadoMotor>) {
    this.estado = { ...this.estado, ...cambios };
    for (const oyente of this.oyentes) oyente(this.estado);
    const esperando = this.esperandoCambio;
    this.esperandoCambio = [];
    for (const avisar of esperando) avisar();
  }

  /** Se resuelve con el siguiente cambio de estado (para esperar a la cola sin sondear). */
  private siguienteCambio(): Promise<void> {
    return new Promise((listo) => this.esperandoCambio.push(listo));
  }

  /** Recupera del dispositivo la sesión en curso y la cola; reanuda envíos y descargas. */
  async cargar(): Promise<void> {
    const [guardada, cola, aparcadas] = await Promise.all([
      this.dep.almacen.leerSesion(), this.dep.almacen.leerCola(), this.dep.almacen.leerAparcadas(),
    ]);
    const tipo = guardada?.tipo ?? "entrenamiento";
    const numero = guardada?.numero ?? (tipo === "entrenamiento" ? numeroLibre(aparcadas.map((a) => a.numero)) : undefined);
    const sesion = guardada && { ...guardada, tipo, numero };
    this.cola = cola;
    const antes: Record<string, SetupAntes> = {};
    if (sesion) {
      for (const id of sesion.ids.slice(sesion.indice)) {
        const guardado = await this.dep.almacen.leerAntes(id);
        if (guardado) antes[id] = guardado;
      }
    }
    this.emitir({ cargado: true, sesion: sesion ?? null, aparcadas, antes, fase: sesion ? faseDe(sesion) : "sin_sesion", pendientes: cola.length });
    void this.enviarCola();
    void this.precargar();
  }

  async empezar(p: PedirSesion): Promise<boolean> {
    const anterior = this.estado.sesion;
    const tipo = p.tipo ?? "entrenamiento";
    if (tipo === "entrenamiento" && this.estado.aparcadas.length + (aMedias(anterior) ? 1 : 0) >= MAX_SESIONES) {
      this.emitir({ errorCreacion: { tipo, error: new ErrorApi(0, "demasiadas_sesiones", `Ya tienes ${MAX_SESIONES} sesiones a medias`) } });
      return false;
    }
    this.emitir({ fase: "creando", errorCreacion: null });
    try {
      const { nivel, tamano, filtros }: { nivel: Nivel; tamano: number; filtros: FiltrosSesion } =
        p.tipo === "examen" ? { nivel: NIVEL_EXAMEN, tamano: TAMANO_EXAMEN, filtros: {} } : p;
      const creada = await this.dep.cliente.crearSesion(tipo === "examen" ? { tipo } : { tipo, nivel, tamano, filtros });
      await this.apartar(this.estado.sesion);   // la vigente ahora (otro «empezar» pudo crear una entretanto)
      const sesion: SesionGuardada = {
        id: creada.id, tipo, nivel, tamano, filtros, ids: creada.setups,
        indice: 0, respuestas: {}, saltados: [], creada: new Date().toISOString(),
        numero: tipo === "entrenamiento" ? numeroLibre(this.estado.aparcadas.map((a) => a.numero)) : undefined,
      };
      await this.dep.almacen.guardarSesion(sesion);
      this.emitir({ sesion, antes: {}, fase: "en_curso", limiteDia: false, examenCerrado: false });
      void this.precargar();
      return true;
    } catch (e) {
      const error = e instanceof ErrorApi ? e : new ErrorApi(0, "red", "No hay conexión con el servidor");
      this.emitir({ fase: anterior ? faseDe(anterior) : "sin_sesion", errorCreacion: { tipo, error } });
      return false;
    }
  }

  /** Sigue en este dispositivo un examen abierto en el servidor, en el primer setup sin responder. */
  async continuarExamen(e: ExamenActual): Promise<void> {
    await this.apartar(this.estado.sesion);
    const primero = e.setups.findIndex((id) => !e.respondidos.includes(id));
    const sesion: SesionGuardada = {
      id: e.id, tipo: "examen", nivel: e.nivel, tamano: e.tamano, filtros: e.filtros, ids: e.setups,
      indice: primero === -1 ? e.setups.length : primero, respuestas: {}, saltados: [], creada: new Date().toISOString(),
      respondidasPrevias: e.respondidos.length,
    };
    await this.dep.almacen.guardarSesion(sesion);
    this.emitir({ sesion, antes: {}, fase: faseDe(sesion), errorCreacion: null, examenCerrado: false });
    void this.precargar();
  }

  /**
   * Cierra el examen en curso: antes espera a que salgan todas sus respuestas de la cola (para que la revisión las
   * incluya); sin conexión lanza el error de red y el examen sigue abierto. Devuelve el id del examen y el cambio de
   * puntuación del cierre (para el aviso de rango; null si no hubo).
   */
  async terminarExamen(): Promise<{ id: string; puntuacion: CambioPuntuacion | null }> {
    const s = this.estado.sesion;
    if (!s || s.tipo !== "examen") throw new Error("No hay ningún examen en curso");
    // el tope del día o el error de antes pueden haber pasado: se prueba otra vez ya (si siguen, el servidor lo dirá)
    if (this.estado.limiteDia || this.estado.errorEnvio) {
      this.emitir({ limiteDia: false, errorEnvio: null });
      this.despertar?.();
    }
    while (this.cola.some((e) => e.sesion === s.id)) {
      if (this.estado.sinConexion) throw new ErrorApi(0, "red", "No hay conexión con el servidor");
      // lo que no se arregla esperando se dice: sin esto, la pantalla se quedaba cargando para siempre
      if (this.estado.limiteDia) throw new ErrorApi(429, "limite_dia", "Has llegado al máximo de setups de hoy");
      if (this.estado.errorEnvio) throw this.estado.errorEnvio;
      const cambio = this.siguienteCambio();
      void this.enviarCola();
      await cambio;
    }
    const revision = await this.dep.cliente.terminarExamen(s.id);
    await this.descartar(s);
    this.emitir({ sesion: null, antes: {}, fase: "sin_sesion", examenCerrado: false });
    return { id: s.id, puntuacion: revision?.puntuacion ?? null };
  }

  actual(): string | null {
    const s = this.estado.sesion;
    return s && s.indice < s.ids.length ? s.ids[s.indice] : null;
  }

  /** Guarda la decisión del setup actual (solo la primera: un doble toque no cuenta) y la pone en la cola. */
  async responder(decision: Decision): Promise<void> {
    const s = this.estado.sesion;
    const setup = this.actual();
    if (!s || !setup || s.respuestas[setup]) return;
    // los euros de 1 R se guardan ya: el resultado puede llegar con el setup ya pasado y su «antes» borrado
    const datos = this.estado.antes[setup];
    const eurosPorR = datos ? eurosDeDistancia(datos.activo, datos.stop) : null;
    const sesion: SesionGuardada = { ...s, respuestas: { ...s.respuestas, [setup]: { decision, estado: "pendiente", eurosPorR } } };
    this.cola = [...this.cola, { sesion: s.id, setup, decision }];
    this.emitir({ sesion, pendientes: this.cola.length });   // antes de esperar a nada: así el segundo toque ya lo ve
    await Promise.all([this.dep.almacen.guardarSesion(sesion), this.dep.almacen.guardarCola(this.cola)]);
    void this.enviarCola();
  }

  /** Pasa al siguiente setup, saltando los que no se pudieron cargar. */
  async siguiente(): Promise<void> {
    const s = this.estado.sesion;
    if (!s || s.indice >= s.ids.length) return;
    let indice = s.indice + 1;
    while (indice < s.ids.length && s.saltados.includes(s.ids[indice])) indice++;
    const visto = s.ids[s.indice];
    const antes = { ...this.estado.antes };
    delete antes[visto];
    const sesion = { ...s, indice };
    this.emitir({ sesion, antes, fase: faseDe(sesion) });
    await this.dep.almacen.guardarSesion(sesion);
    await this.dep.almacen.borrarAntes([visto]);
    void this.precargar();
  }

  /** Borra la sesión y sus gráficos del dispositivo. La cola de respuestas se conserva y se sigue enviando. */
  async terminar(): Promise<void> {
    // primero deja de ser la activa: una respuesta que llegue mientras se borra del dispositivo ya no la vuelve a guardar
    const sesion = this.estado.sesion;
    this.emitir({ sesion: null, antes: {}, fase: "sin_sesion", errorCreacion: null });
    await this.descartar(sesion);
  }

  /** «Abandonar sesión»: como terminar. Lo ya respondido cuenta; los setups que faltan se descartan. */
  abandonar(): Promise<void> {
    return this.terminar();
  }

  /**
   * «Borrar» una sesión a medias desde Inicio, la activa o una aparcada: como abandonarla. Lo ya respondido cuenta (y lo
   * que quede en la cola se sigue enviando); se borran sus gráficos, menos los que comparta con otra sesión.
   */
  async borrar(id: string): Promise<void> {
    if (this.estado.sesion?.id === id) return this.terminar();
    const borrada = this.estado.aparcadas.find((a) => a.id === id);
    if (!borrada) return;
    const aparcadas = this.estado.aparcadas.filter((a) => a !== borrada);
    const enUso = new Set([...(this.estado.sesion?.ids ?? []), ...aparcadas.flatMap((a) => a.ids)]);
    this.emitir({ aparcadas });
    await Promise.all([
      this.dep.almacen.guardarAparcadas(aparcadas),
      this.dep.almacen.borrarAntes(borrada.ids.filter((setup) => !enUso.has(setup))),
    ]);
  }

  /** Sigue una sesión aparcada donde se dejó; la activa, si estaba a medias, pasa a las aparcadas. */
  async cambiarA(id: string): Promise<void> {
    const elegida = this.estado.aparcadas.find((a) => a.id === id);
    if (!elegida) return;
    const activa = this.estado.sesion;
    let aparcadas = this.estado.aparcadas.filter((a) => a.id !== id);
    if (aMedias(activa)) aparcadas = [...aparcadas, activa];
    else await this.descartar(activa);
    await Promise.all([this.dep.almacen.guardarAparcadas(aparcadas), this.dep.almacen.guardarSesion(elegida)]);
    const antes: Record<string, SetupAntes> = {};
    for (const setup of elegida.ids.slice(elegida.indice)) {
      const guardado = await this.dep.almacen.leerAntes(setup);
      if (guardado) antes[setup] = guardado;
    }
    this.emitir({ sesion: elegida, aparcadas, antes, fase: faseDe(elegida), errorCreacion: null, examenCerrado: false });
    void this.precargar();
  }

  /** Reintenta ya los envíos y descargas pendientes (p. ej. al volver la conexión). */
  reanudar(): void {
    if (this.estado.limiteDia) this.emitir({ limiteDia: false });   // pasa con las horas; si no ha pasado, el servidor lo dirá otra vez
    this.despertar?.();
    void this.enviarCola();
    void this.precargar();
  }

  /** Deja de ser la activa: si es de entrenamiento y está a medias se aparca (con sus gráficos); si no, se borra. */
  private async apartar(sesion: SesionGuardada | null) {
    if (!aMedias(sesion)) return this.descartar(sesion);
    const aparcadas = [...this.estado.aparcadas.filter((a) => a.id !== sesion.id), sesion];
    await Promise.all([this.dep.almacen.guardarAparcadas(aparcadas), this.dep.almacen.borrarSesion()]);
    this.emitir({ aparcadas });
  }

  private async descartar(sesion: SesionGuardada | null) {
    if (!sesion) return;
    await Promise.all([this.dep.almacen.borrarSesion(), this.dep.almacen.borrarAntes(sesion.ids)]);
  }

  private async dormir(ms: number): Promise<void> {
    await Promise.race([this.esperar(ms), new Promise<void>((listo) => { this.despertar = listo; })]);
    this.despertar = null;
  }

  private async enviarCola(): Promise<void> {
    if (this.enviando) return;
    this.enviando = true;
    let fallos = 0;
    try {
      while (this.cola.length > 0 && !this.estado.limiteDia) {
        const envio = this.cola[0];
        try {
          const respuesta = await this.dep.cliente.responder(envio.sesion, envio.setup, envio.decision);
          fallos = 0;
          this.emitir({ sinConexion: false, ritmo: false, errorEnvio: null });
          // En un examen solo llega la confirmación: el resultado se ve al cerrarlo.
          await this.quitarDeCola(envio, "ok" in respuesta ? { estado: "enviada" } : { estado: "enviada", resultado: respuesta });
          void this.precargar();
        } catch (e) {
          const error = e instanceof ErrorApi ? e : null;
          if (esDeRitmo(error)) {
            // el usuario sigue con los descargados; si se le acaban, el ejercicio dice «Un momento»
            this.emitir({ ritmo: true });
            await this.dormir((error!.reintentarEn ?? 60) * 1000);
            continue;
          }
          if (error?.codigo === "limite_dia") {
            this.emitir({ limiteDia: true });
            break;
          }
          if (error?.codigo === "limite_invitado") {
            // No es un fallo del setup: el invitado ya no puede responder más. Queda sin responder para después de registrarse.
            this.emitir({ limiteInvitado: true });
            await this.quitarDeCola(envio, null);
            continue;
          }
          if (error?.codigo === "examen_cerrado") this.emitir({ examenCerrado: true });
          if (error && ERRORES_DEFINITIVOS.includes(error.codigo)) {
            await this.quitarDeCola(envio, { estado: "fallida" });   // 400/404: ese setup no se puede resolver
            void this.precargar();   // en un examen, el que esperaba por este ya no tiene a qué esperar
            continue;
          }
          // Sin red, sin respuesta, servidor caído, pase o alta por rehacer…: la respuesta no se pierde, se reintenta.
          if (!error || error.pasajero) this.emitir({ sinConexion: true });
          else this.emitir({ errorEnvio: error });
          await this.dormir(ESPERAS_COLA[Math.min(fallos, ESPERAS_COLA.length - 1)]);
          fallos++;
        }
      }
    } finally {
      this.enviando = false;
    }
  }

  /** Saca el envío de la cola y aplica el cambio a su respuesta guardada (con `null`, la respuesta se borra). */
  private async quitarDeCola(envio: EnvioPendiente, cambio: Partial<RespuestaGuardada> | null) {
    this.cola = this.cola.filter((x) => !(x.sesion === envio.sesion && x.setup === envio.setup));
    await this.dep.almacen.guardarCola(this.cola);
    const s = this.estado.sesion;
    const aparcada = this.estado.aparcadas.find((a) => a.id === envio.sesion && a.respuestas[envio.setup]);
    if (s && s.id === envio.sesion && s.respuestas[envio.setup]) {
      const sesion = conCambio(s, envio.setup, cambio);
      this.emitir({ sesion, pendientes: this.cola.length });
      await this.dep.almacen.guardarSesion(sesion);
      if (cambio?.estado === "enviada") for (const oyente of this.oyentesLlegada) oyente(envio.setup);
    } else if (aparcada) {   // de una sesión aparcada: el resultado se guarda en ella
      const aparcadas = this.estado.aparcadas.map((a) => (a === aparcada ? conCambio(a, envio.setup, cambio) : a));
      this.emitir({ aparcadas, pendientes: this.cola.length });
      await this.dep.almacen.guardarAparcadas(aparcadas);
    } else {
      this.emitir({ pendientes: this.cola.length });
    }
  }

  /** Mantiene descargados los setups de [actual, enviadas + 5): lo mismo que permite la API. */
  private async precargar(): Promise<void> {
    if (this.precargando) {
      this.repetirPrecarga = true;
      return;
    }
    this.precargando = true;
    try {
      do {
        this.repetirPrecarga = false;
        const s = this.estado.sesion;
        if (!s) return;
        const limite = Math.min(s.ids.length, enviadasDe(s) + MAX_DESCARGADOS);
        for (let p = s.indice; p < limite; p++) {
          const id = s.ids[p];
          if (this.estado.antes[id] || this.estado.sesion?.saltados.includes(id)) continue;
          const guardado = await this.dep.almacen.leerAntes(id);
          if (guardado) {
            this.emitir({ antes: { ...this.estado.antes, [id]: guardado } });
            continue;
          }
          const enviadasAlPedir = enviadasDe(this.estado.sesion ?? s);
          try {
            const antes = await this.dep.cliente.antes(s.id, id);
            if (this.estado.sesion?.id !== s.id) {   // la sesión cambió mientras tanto: se descarta y se sigue con la nueva
              this.repetirPrecarga = true;
              break;
            }
            this.fallosDescarga = 0;
            await this.dep.almacen.guardarAntes(id, antes);
            this.emitir({ antes: { ...this.estado.antes, [id]: antes }, sinConexion: false, ritmo: false });
          } catch (e) {
            const error = e instanceof ErrorApi ? e : null;
            if (error?.codigo === "no_encontrado") {
              await this.saltar(id);
              continue;
            }
            if (error?.codigo === "espera_anterior") {
              // En un examen: el servidor no entrega este hasta tener la respuesta de uno anterior del mismo activo.
              const ahora = this.estado.sesion;
              if (ahora?.id !== s.id || enviadasDe(ahora) !== enviadasAlPedir) {
                this.repetirPrecarga = true;   // llegó tarde: mientras tanto se envió una respuesta; se pide otra vez
              } else if (anterioresResueltos(ahora, p)) {
                // ese anterior ya no se va a contestar (saltado o fallido): este tampoco se puede ver; el examen sigue
                await this.saltar(id);
                continue;
              }
              // si no, el anterior está en pantalla o en la cola: se pedirá al enviarse su respuesta
            } else if (error?.codigo === "limite_descargas") {
              // El servidor cuenta menos respuestas que nosotros y nada queda por enviar: no se puede avanzar.
              if (p === this.estado.sesion?.indice && this.cola.length === 0) this.emitir({ fase: "terminada" });
            } else if (esDeRitmo(error)) {
              this.emitir({ ritmo: true });   // no es falta de conexión: se reintenta solo cuando dice el servidor
              this.programarPrecarga((error!.reintentarEn ?? 60) * 1000);
            } else {
              this.emitir({ sinConexion: true });
              this.programarPrecarga();
            }
            break;
          }
        }
        this.terminarSiAtascada();
      } while (this.repetirPrecarga);
    } finally {
      this.precargando = false;
    }
  }

  /**
   * Reintenta sola la descarga fallida, con esperas crecientes o lo que pidió el servidor (`ms`); no depende de que
   * llegue una respuesta.
   */
  private programarPrecarga(ms?: number) {
    if (this.reintentoProgramado) return;
    this.reintentoProgramado = true;
    const espera = ms ?? ESPERAS_COLA[Math.min(this.fallosDescarga++, ESPERAS_COLA.length - 1)];
    void this.esperar(espera).then(() => {
      this.reintentoProgramado = false;
      void this.precargar();
    });
  }

  /**
   * Los setups saltados (404) nunca se responden, así que ocupan la ventana de 5 para siempre. Si el actual queda
   * fuera de ella y no hay nada por enviar que la amplíe, la sesión ya no puede avanzar: pasa al resumen (spec §8.2).
   */
  private terminarSiAtascada() {
    const s = this.estado.sesion;
    if (!s || s.indice >= s.ids.length || this.estado.antes[s.ids[s.indice]] || this.cola.length > 0) return;
    if (s.indice >= enviadasDe(s) + MAX_DESCARGADOS) this.emitir({ fase: "terminada" });
  }

  private async saltar(id: string) {
    const s = this.estado.sesion;
    if (!s || s.saltados.includes(id)) return;
    let sesion: SesionGuardada = { ...s, saltados: [...s.saltados, id] };
    if (s.ids[s.indice] === id && !s.respuestas[id]) {   // era el actual: al siguiente disponible
      let indice = s.indice;
      while (indice < s.ids.length && sesion.saltados.includes(s.ids[indice])) indice++;
      sesion = { ...sesion, indice };
    }
    this.emitir({ sesion, fase: faseDe(sesion) });
    await this.dep.almacen.guardarSesion(sesion);
  }
}
