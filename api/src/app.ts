import type { JWTVerifyGetKey } from "jose";
import { autenticar } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, cabecerasCors, conCabeceras, ipDe, json } from "./http";
import { limitar } from "./limites";
import { registrarRechazo } from "./registro";
import { responder } from "./respuestas";
import { crearSesion } from "./sesiones";
import { entregarAntes } from "./setups";

export interface Dependencias {
  claves: JWTVerifyGetKey;
}

export function crearApp(dependencias: Dependencias): ExportedHandler<Env> {
  return {
    async fetch(request, env) {
      const cors = cabecerasCors(request, env.ORIGEN_APP);
      if (request.method === "OPTIONS") return conCabeceras(new Response(null, { status: 204 }), cors);
      try {
        // Primero el límite por IP: frena a los robots antes de verificar tokens o tocar la base de datos.
        await limitar(env.LIMITE_IP, `ip:${ipDe(request)}`);
        return conCabeceras(await enrutar(request, env, dependencias), cors);
      } catch (error) {
        if (error instanceof ErrorHttp) {
          registrarRechazo(request, error.estado, error.message);
          return conCabeceras(json({ error: error.message }, error.estado, error.cabeceras), cors);
        }
        console.error(error);
        return conCabeceras(json({ error: "Error interno" }, 500), cors);
      }
    },
  };
}

const RUTA_ANTES = /^\/sesiones\/([^/]+)\/setups\/([^/]+)\/antes$/;

async function enrutar(request: Request, env: Env, dependencias: Dependencias): Promise<Response> {
  const { pathname } = new URL(request.url);
  const antes = RUTA_ANTES.exec(pathname);
  const ruta = antes ? "/sesiones/:sesion/setups/:setup/antes" : pathname;
  switch (`${request.method} ${ruta}`) {
    case "GET /yo":
      return json(await autenticar(request, env, dependencias.claves));
    case "POST /sesiones":
      return crearSesion(request, env, await autenticar(request, env, dependencias.claves));
    case "GET /sesiones/:sesion/setups/:setup/antes":
      return entregarAntes(env, await autenticar(request, env, dependencias.claves), antes![1], antes![2]);
    case "POST /respuestas":
      return responder(request, env, await autenticar(request, env, dependencias.claves));
    default:
      throw new ErrorHttp(404, "No encontrado");
  }
}
