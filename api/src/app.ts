import type { JWTVerifyGetKey } from "jose";
import { darDeAlta } from "./alta";
import { autenticar } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, cabecerasCors, conCabeceras, ipDe, json } from "./http";
import { limitar } from "./limites";
import { registrarRechazo } from "./registro";
import { responder } from "./respuestas";
import { crearSesion } from "./sesiones";
import { entregarAntes } from "./setups";
import { examenActual, historialExamenes, terminarExamen, verResultado, verRevision } from "./examenes";
import { decisionesReveladas } from "./progreso";
import { reenviarAuth } from "./proxy-auth";
import type { VerificarTurnstile } from "./turnstile";
import { confirmarEdad, datosYo, guardarPreferenciasCuenta, leerPreferenciasCuenta } from "./yo";
import { borrarCuenta, fusionar } from "./cuenta";
import { crearReto, retoActual } from "./fondeo";
import { abandonarReto } from "./fondeo-jugar";
import { historialRetos, verFinalReto } from "./fondeo-final";
import { empezarDiario, historialDiarios, resultadoDiario, verDiario } from "./diario";
import { borrarSuscripcion, claveAvisos, guardarSuscripcion, tareaProgramada } from "./avisos";
import { verRango } from "./puntuacion";
import { apodoLibre, elegirApodo, guardarPrivacidad, verPrivacidad } from "./apodos";
import { verPerfil } from "./perfiles";
import { verMiFila, verRanking } from "./rankings";
import { empezarSemanal, verClasificacion, verSemanal } from "./semanal";
import { aceptarDuelo, crearDuelo, misDuelos, revancha, verDuelo } from "./duelos";

export interface Dependencias {
  claves: JWTVerifyGetKey;
  verificarTurnstile: VerificarTurnstile;
  fetchExterno?: typeof fetch;   // para el reenvío de /__/auth y los avisos push; las pruebas lo sustituyen
}

export function crearApp(dependencias: Dependencias): ExportedHandler<Env> {
  return {
    async fetch(request, env) {
      const cors = cabecerasCors(request, env.ORIGEN_APP);
      if (request.method === "OPTIONS") return conCabeceras(new Response(null, { status: 204 }), cors);
      try {
        // Primero el límite por IP: frena a los robots antes de verificar tokens o tocar la base de datos.
        await limitar(env.LIMITE_IP, `ip:${ipDe(request)}`);
        if (new URL(request.url).pathname.startsWith("/__/auth/")) {
          return await reenviarAuth(request, env, dependencias.fetchExterno ?? ((r) => fetch(r)));
        }
        return conCabeceras(await enrutar(request, env, dependencias), cors);
      } catch (error) {
        if (error instanceof ErrorHttp) {
          registrarRechazo(request, error.estado, error.message, error.codigo, error.usoNormal);
          return conCabeceras(json({ ...error.extra, error: error.message, codigo: error.codigo }, error.estado, error.cabeceras), cors);
        }
        console.error(error);
        return conCabeceras(json({ error: "Error interno", codigo: "interno" }, 500), cors);
      }
    },
    // cada 15 minutos (wrangler.jsonc): prepara los retos diarios, manda los avisos y borra a los invitados inactivos
    scheduled(controller, env, ctx) {
      ctx.waitUntil(tareaProgramada(env, controller.scheduledTime, dependencias.fetchExterno ?? ((r, i) => fetch(r, i))));
    },
  };
}

const RUTA_ANTES = /^\/sesiones\/([^/]+)\/setups\/([^/]+)\/antes$/;
const RUTA_SESION = /^\/sesiones\/([^/]+)\/(terminar|revision)$/;
const RUTA_RESULTADO = /^\/sesiones\/([^/]+)\/setups\/([^/]+)\/resultado$/;
const RUTA_ABANDONAR = /^\/fondeo\/([^/]+)\/abandonar$/;
const RUTA_RETO = /^\/fondeo\/([^/]+)$/;   // «/fondeo/actual» se mira antes
const RUTA_DIARIO = /^\/diario\/(\d{4}-\d{2}-\d{2})\/resultado$/;
const RUTA_PERFIL = /^\/perfiles\/([^/]+)$/;
const RUTA_RANKING = /^\/rankings\/([^/]+)$/;
const RUTA_MI_FILA = /^\/rankings\/([^/]+)\/yo$/;
const RUTA_SEMANAL = /^\/semanal\/([^/]+)$/;
const RUTA_DUELO = /^\/duelos\/([^/]+)$/;
const RUTA_DUELO_ACCION = /^\/duelos\/([^/]+)\/(aceptar|revancha)$/;

async function enrutar(request: Request, env: Env, dependencias: Dependencias): Promise<Response> {
  const { pathname } = new URL(request.url);
  // La app y la API comparten dirección: la app en «/» y la API solo bajo «/api/».
  if (!pathname.startsWith("/api/")) throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  const ruta = pathname.slice("/api".length);
  const antes = RUTA_ANTES.exec(ruta);
  const deSesion = RUTA_SESION.exec(ruta);
  const resultado = RUTA_RESULTADO.exec(ruta);
  const abandonar = RUTA_ABANDONAR.exec(ruta);
  const unReto = ruta === "/fondeo/actual" ? null : RUTA_RETO.exec(ruta);
  const diario = RUTA_DIARIO.exec(ruta);
  const perfil = RUTA_PERFIL.exec(ruta);
  const ranking = RUTA_RANKING.exec(ruta);
  const miFila = RUTA_MI_FILA.exec(ruta);
  const semanal = RUTA_SEMANAL.exec(ruta);
  const duelo = RUTA_DUELO.exec(ruta);
  const accionDuelo = RUTA_DUELO_ACCION.exec(ruta);
  const clave = antes ? "/sesiones/:sesion/setups/:setup/antes"
    : resultado ? "/sesiones/:sesion/setups/:setup/resultado"
    : deSesion ? `/sesiones/:sesion/${deSesion[2]}`
    : abandonar ? "/fondeo/:id/abandonar"
    : unReto ? "/fondeo/:id"
    : diario ? "/diario/:fecha/resultado"
    : perfil ? "/perfiles/:apodo"
    : ranking ? "/rankings/:tipo"
    : miFila ? "/rankings/:tipo/yo"
    : semanal ? "/semanal/:semana"
    : duelo ? "/duelos/:codigo"
    : accionDuelo ? `/duelos/:codigo/${accionDuelo[2]}` : ruta;
  const parametros = new URL(request.url).searchParams;
  switch (`${request.method} ${clave}`) {
    case "POST /alta":
      return darDeAlta(request, env, dependencias);
    case "GET /yo":
      return datosYo(env, await autenticar(request, env, dependencias.claves));
    case "PUT /yo":
      return confirmarEdad(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /yo/preferencias":
      return leerPreferenciasCuenta(env, await autenticar(request, env, dependencias.claves));
    case "PUT /yo/preferencias":
      return guardarPreferenciasCuenta(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /yo/rango":
      return verRango(env, await autenticar(request, env, dependencias.claves));
    case "GET /yo/apodo/libre":
      return apodoLibre(env, await autenticar(request, env, dependencias.claves), parametros.get("apodo"));
    case "PUT /yo/apodo":
      return elegirApodo(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /yo/privacidad":
      return verPrivacidad(env, await autenticar(request, env, dependencias.claves));
    case "PUT /yo/privacidad":
      return guardarPrivacidad(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /rankings/:tipo":
      return verRanking(env, await autenticar(request, env, dependencias.claves), ranking![1], parametros.get("periodo"));
    case "GET /rankings/:tipo/yo":
      return verMiFila(env, await autenticar(request, env, dependencias.claves), miFila![1], parametros.get("periodo"));
    case "GET /perfiles/:apodo":
      await autenticar(request, env, dependencias.claves);   // cualquiera con sesión, también un invitado
      return verPerfil(env, perfil![1]);
    case "POST /cuenta/fusionar":
      return fusionar(request, env, await autenticar(request, env, dependencias.claves), dependencias.claves);
    case "DELETE /cuenta":
      return borrarCuenta(env, await autenticar(request, env, dependencias.claves));
    case "POST /sesiones":
      return crearSesion(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /sesiones/:sesion/setups/:setup/antes":
      return entregarAntes(env, await autenticar(request, env, dependencias.claves), antes![1], antes![2]);
    case "POST /respuestas":
      return responder(request, env, await autenticar(request, env, dependencias.claves), dependencias.fetchExterno ?? ((r, i) => fetch(r, i)));
    case "GET /sesiones/actual":
      return examenActual(env, await autenticar(request, env, dependencias.claves));
    case "POST /sesiones/:sesion/terminar":
      return terminarExamen(env, await autenticar(request, env, dependencias.claves), deSesion![1]);
    case "GET /sesiones/:sesion/revision":
      return verRevision(env, await autenticar(request, env, dependencias.claves), deSesion![1]);
    case "GET /sesiones/:sesion/setups/:setup/resultado":
      return verResultado(env, await autenticar(request, env, dependencias.claves), resultado![1], resultado![2]);
    case "GET /examenes":
      return historialExamenes(env, await autenticar(request, env, dependencias.claves), parametros.get("antes"));
    case "POST /fondeo":
      return crearReto(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /fondeo/actual":
      return retoActual(env, await autenticar(request, env, dependencias.claves), parametros.get("modo"));
    case "GET /fondeo":
      return historialRetos(env, await autenticar(request, env, dependencias.claves), parametros.get("antes"));
    case "GET /fondeo/:id":
      return verFinalReto(env, await autenticar(request, env, dependencias.claves), unReto![1]);
    case "POST /fondeo/:id/abandonar":
      return abandonarReto(env, await autenticar(request, env, dependencias.claves), abandonar![1]);
    case "GET /diario":
      return verDiario(env, await autenticar(request, env, dependencias.claves), parametros.get("fecha"));
    case "POST /diario":
      return empezarDiario(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /diario/:fecha/resultado":
      return resultadoDiario(env, await autenticar(request, env, dependencias.claves), diario![1]);
    case "GET /diarios":
      return historialDiarios(env, await autenticar(request, env, dependencias.claves), parametros.get("antes"));
    case "GET /push/clave":
      return claveAvisos(env);
    case "PUT /push/suscripcion":
      return guardarSuscripcion(request, env, await autenticar(request, env, dependencias.claves));
    case "DELETE /push/suscripcion":
      return borrarSuscripcion(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /semanal":
      return verSemanal(env, await autenticar(request, env, dependencias.claves));
    case "POST /semanal":
      return empezarSemanal(env, await autenticar(request, env, dependencias.claves));
    case "GET /semanal/:semana":
      return verClasificacion(env, await autenticar(request, env, dependencias.claves), semanal![1]);
    case "POST /duelos":
      return crearDuelo(env, await autenticar(request, env, dependencias.claves), null);
    case "GET /duelos":
      return misDuelos(env, await autenticar(request, env, dependencias.claves));
    case "GET /duelos/:codigo":
      return verDuelo(env, await autenticar(request, env, dependencias.claves), duelo![1]);
    case "POST /duelos/:codigo/aceptar":
      return aceptarDuelo(env, await autenticar(request, env, dependencias.claves), accionDuelo![1]);
    case "POST /duelos/:codigo/revancha":
      return revancha(env, await autenticar(request, env, dependencias.claves), accionDuelo![1]);
    case "GET /progreso/decisiones":
      return decisionesReveladas(env, await autenticar(request, env, dependencias.claves), Math.max(0, Number(parametros.get("desde")) || 0));
    default:
      throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  }
}
