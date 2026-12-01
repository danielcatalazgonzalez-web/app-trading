import { describe, expect, it } from "vitest";
import envAppReal from "../../app/.env.production?raw";
import {
  type Configuracion, leerEnv, leerJsonc, problemasConfiguracion, problemasSecretos,
} from "../scripts/publicar/comprobar.ts";
import baseReal from "../wrangler.jsonc?raw";
import produccionReal from "../wrangler.produccion.jsonc?raw";

/** Los ficheros de verdad, con los valores que se rellenan al crear las cuentas. */
function rellenos(): Configuracion {
  const produccion = leerJsonc(produccionReal) as Configuracion["produccion"];
  produccion.vars = {
    ...produccion.vars,
    FIREBASE_PROYECTO: "entrenamiento-trading", ORIGEN_APP: "https://app.daniel.workers.dev",
    DIARIO_INICIO: "2026-12-07", VAPID_SUJETO: "mailto:hola@example.com",
  };
  produccion.d1_databases[0].database_id = "0d6c2a8e-1111-4222-8333-944455556666";
  return {
    produccion,
    base: leerJsonc(baseReal) as Configuracion["base"],
    envApp: {
      ...leerEnv(envAppReal),
      VITE_FIREBASE_API_KEY: "AIzaSyClavePublica", VITE_FIREBASE_AUTH_DOMAIN: "app.daniel.workers.dev",
      VITE_FIREBASE_PROJECT_ID: "entrenamiento-trading", VITE_FIREBASE_APP_ID: "1:123:web:abc", VITE_TURNSTILE_CLAVE: "0x4AAAAAAA",
    },
  };
}

describe("leer los ficheros de configuración", () => {
  it("JSONC: quita los comentarios y las comas finales, pero no lo que va dentro de un texto", () => {
    const texto = `{
      // comentario de línea
      "a": "https://x.dev/*", /* de bloque */ "b": [1, 2,],
      "c": "no // es comentario",
    }`;
    expect(leerJsonc(texto)).toEqual({ a: "https://x.dev/*", b: [1, 2], c: "no // es comentario" });
  });

  it(".env: CLAVE=valor, sin comentarios ni líneas vacías, con finales de línea de Windows", () => {
    expect(leerEnv("# nota\r\nA=1\r\n\r\nB=dos=tres\r\nC=\r\n")).toEqual({ A: "1", B: "dos=tres", C: "" });
  });
});

describe("secretos de api/.env.publicar", () => {
  it("dice qué falta por nombre, nunca el valor", () => {
    const problemas = problemasSecretos({
      CLOUDFLARE_API_TOKEN: "pega-aqui-el-token", CLOUDFLARE_ACCOUNT_ID: "", TURNSTILE_SECRETO: "0x4secreto-de-verdad",
      R2_CLAVE_ID: "pega-aqui", R2_CLAVE_SECRETA: "secreta",
    });
    expect(problemas).toEqual([
      "Falta CLOUDFLARE_API_TOKEN en api/.env.publicar",
      "Falta CLOUDFLARE_ACCOUNT_ID en api/.env.publicar",
      "Falta R2_CLAVE_ID en api/.env.publicar",
    ]);
    expect(problemas.join(" ")).not.toContain("0x4secreto");
  });

  it("con todo relleno, ninguno", () => {
    expect(problemasSecretos({
      CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "c", TURNSTILE_SECRETO: "s", R2_CLAVE_ID: "i", R2_CLAVE_SECRETA: "k",
    })).toEqual([]);
  });
});

describe("configuración de producción", () => {
  // Las cuentas ya están creadas (2026-12-01): solo quedan la base de datos, el día del lanzamiento y el email de
  // los avisos. Lo ya relleno tiene que ser válido: todos los problemas que quedan son «Falta …».
  it("los ficheros del repositorio solo tienen pendientes la base de datos, el lanzamiento y los avisos", () => {
    const problemas = problemasConfiguracion({
      produccion: leerJsonc(produccionReal) as Configuracion["produccion"],
      base: leerJsonc(baseReal) as Configuracion["base"],
      envApp: leerEnv(envAppReal),
    });
    expect(problemas.every((p) => p.startsWith("Falta "))).toBe(true);
    expect(problemas.toSorted()).toEqual([
      "Falta DIARIO_INICIO en api/wrangler.produccion.jsonc",
      "Falta VAPID_SUJETO en api/wrangler.produccion.jsonc",
      "Falta database_id en api/wrangler.produccion.jsonc",
    ]);
    expect(problemas.some((p) => p.includes("VITE_CF_ANALYTICS"))).toBe(false);   // la analítica es opcional
  });

  it("rellenos, no queda ningún problema", () => {
    expect(problemasConfiguracion(rellenos())).toEqual([]);
  });

  it("la dirección de la app es https://app.<subdominio>.workers.dev, sin barra final", () => {
    for (const origen of ["http://app.daniel.workers.dev", "https://api.daniel.workers.dev", "https://app.daniel.workers.dev/",
                          "https://app.workers.dev"]) {
      const c = rellenos();
      c.produccion.vars.ORIGEN_APP = origen;
      c.envApp.VITE_FIREBASE_AUTH_DOMAIN = origen.replace(/^https?:\/\//, "").replace(/\/$/, "");
      expect(problemasConfiguracion(c).some((p) => p.includes("ORIGEN_APP")), origen).toBe(true);
    }
  });

  it("Firebase: el mismo proyecto en la API y en la app, y el dominio de acceso es el de la app", () => {
    const proyecto = rellenos();
    proyecto.envApp.VITE_FIREBASE_PROJECT_ID = "otro-proyecto";
    expect(problemasConfiguracion(proyecto)).toEqual([expect.stringContaining("VITE_FIREBASE_PROJECT_ID")]);
    const dominio = rellenos();
    dominio.envApp.VITE_FIREBASE_AUTH_DOMAIN = "entrenamiento-trading.firebaseapp.com";
    expect(problemasConfiguracion(dominio)).toEqual([expect.stringContaining("VITE_FIREBASE_AUTH_DOMAIN")]);
  });

  it("la fecha del reto diario y el contacto de los avisos tienen su forma", () => {
    const fecha = rellenos();
    fecha.produccion.vars.DIARIO_INICIO = "07-12-2026";
    expect(problemasConfiguracion(fecha)).toEqual([expect.stringContaining("DIARIO_INICIO")]);
    const sujeto = rellenos();
    sujeto.produccion.vars.VAPID_SUJETO = "hola@example.com";
    expect(problemasConfiguracion(sujeto)).toEqual([expect.stringContaining("VAPID_SUJETO")]);
  });

  it("el Worker se llama app, arranca sin el acceso local y sirve la app compilada para producción", () => {
    const nombre = rellenos();
    nombre.produccion.name = "api-entrenamiento";
    expect(problemasConfiguracion(nombre)).toEqual([expect.stringContaining("name")]);
    const entrada = rellenos();
    entrada.produccion.main = "src/indice-local.ts";
    expect(problemasConfiguracion(entrada)).toEqual([expect.stringContaining("main")]);
    const carpeta = rellenos();
    carpeta.produccion.assets!.directory = "../app/dist-local";
    expect(problemasConfiguracion(carpeta)).toEqual([expect.stringContaining("assets")]);
    const primero = rellenos();
    primero.produccion.assets!.run_worker_first = ["/api/*"];
    expect(problemasConfiguracion(primero)).toEqual([expect.stringContaining("run_worker_first")]);
  });

  it("los mismos límites, tarea programada y fecha de compatibilidad que la configuración probada", () => {
    const limite = rellenos();
    limite.produccion.ratelimits[0].simple.limit = 6000;
    expect(problemasConfiguracion(limite)).toEqual([expect.stringContaining("ratelimits")]);
    const tarea = rellenos();
    tarea.produccion.triggers.crons = ["0 * * * *"];
    expect(problemasConfiguracion(tarea)).toEqual([expect.stringContaining("crons")]);
    const fecha = rellenos();
    fecha.produccion.compatibility_date = "2025-01-01";
    expect(problemasConfiguracion(fecha)).toEqual([expect.stringContaining("compatibility_date")]);
  });

  it("R2 en la UE, registros activados y sin direcciones de vista previa", () => {
    const r2 = rellenos();
    delete r2.produccion.r2_buckets[0].jurisdiction;
    expect(problemasConfiguracion(r2)).toEqual([expect.stringContaining("jurisdiction")]);
    const registros = rellenos();
    registros.produccion.observability = { enabled: false, logs: { invocation_logs: false } };
    expect(problemasConfiguracion(registros)).toEqual([expect.stringContaining("observability")]);
    // sin el registro de cada petición: la del enlace del email (/__/auth/action?oobCode=…) lleva un código de acceso
    const peticiones = rellenos();
    peticiones.produccion.observability = { enabled: true };
    expect(problemasConfiguracion(peticiones)).toEqual([expect.stringContaining("invocation_logs")]);
    const vista = rellenos();
    vista.produccion.preview_urls = true;
    expect(problemasConfiguracion(vista)).toEqual([expect.stringContaining("preview_urls")]);
  });
});
