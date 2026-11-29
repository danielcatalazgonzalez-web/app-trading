/**
 * Publica la app (plan del hito 3b, T2; spec del hito 3, §13). Se niega si falta algo: secretos, huecos de los textos
 * legales, valores de la configuración o el catálogo entero en la base de producción (`npm run subir`). Después compila
 * la app para producción, migra D1, publica el Worker, le pasa los secretos y hace las comprobaciones desde fuera.
 *
 *     npm run publicar -w @app/api                # publicar de verdad
 *     npm run publicar -w @app/api -- --comprobar # solo lo que no toca la nube, con `wrangler deploy --dry-run`
 */
import { execSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { huecosPendientes } from "../../app/src/legal/huecos.ts";
import { problemasConfiguracion, problemasSecretos, sinRellenar } from "./publicar/comprobar.ts";
import { cabecerasEsperadas, comprobarDesdeFuera } from "./publicar/desde-fuera.ts";
import {
  CONFIG_PRODUCCION, RAIZ, asegurarVapid, leerBase, leerEnvApp, leerProduccion, leerSecretos, wrangler, wranglerConEntrada,
} from "./publicar/nube.ts";
import { SALIDA, leerActivo, leerActivos } from "./salida.ts";
import { problemasCatalogoRemoto } from "./subida/comprobar-remoto.ts";
import { d1Remota } from "./subida/d1-remota.ts";
import { r2S3 } from "./subida/r2.ts";

const soloComprobar = process.argv.includes("--comprobar");
const problemas: string[] = [];
const APP = path.join(RAIZ, "app");

let secretos = leerSecretos();
const faltanSecretos = problemasSecretos(secretos, ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "TURNSTILE_SECRETO"]);
problemas.push(...faltanSecretos);
for (const hueco of huecosPendientes()) problemas.push(`Falta el hueco legal «${hueco}» en app/src/legal/huecos.ts`);
const produccion = leerProduccion();
const envApp = leerEnvApp();
problemas.push(...problemasConfiguracion({ produccion, base: leerBase(), envApp }));
// Vite da prioridad a estos sobre app/.env.production: la app publicada no llevaría lo comprobado (revisión final)
for (const f of [".env.local", ".env.production.local"]) if (existsSync(path.join(APP, f))) problemas.push(`Sobra app/${f}: Vite lo usaría en vez de app/.env.production`);
const vitePorEntorno = Object.keys(process.env).filter((k) => k.startsWith("VITE_"));
if (vitePorEntorno.length) problemas.push(`Sobran variables de entorno que cambiarían la app: ${vitePorEntorno.join(", ")}`);

// el catálogo, en la base de producción (no en lo apuntado en el ordenador)
const { activos } = await leerActivos();
const bd = produccion.d1_databases[0].database_id;
if (faltanSecretos.length || !bd) {
  problemas.push("El catálogo en producción se comprueba cuando haya cuenta y base de datos");
} else {
  const esperado: Record<string, number> = {};
  for (const a of activos) esperado[a.id] = (await leerActivo(SALIDA, a.id)).filas.length;
  const db = d1Remota({ fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bd, token: secretos.CLOUDFLARE_API_TOKEN });
  const delCatalogo = await problemasCatalogoRemoto(db, esperado);
  if (delCatalogo.length) problemas.push(...delCatalogo, "Termina la subida: «npm run subir -w @app/api» (una vez al día hasta que diga «completa»)");
}

if (problemas.length) {
  console.error(`No se puede publicar todavía (${problemas.length}):`);
  for (const p of problemas) console.error(`  · ${p}`);
  if (!soloComprobar) process.exit(1);
}

console.log("Compilando la app para producción…");
const sinVite = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITE_")));
execSync("npm run build -w @app/app", { cwd: RAIZ, stdio: "inherit", env: sinVite });
const assets = path.join(APP, "dist", "assets");
const js = readdirSync(assets).filter((f) => f.endsWith(".js")).map((f) => readFileSync(path.join(assets, f), "utf8")).join("\n");
for (const marca of ["/api/dev/token", "acceso-local-sub"]) {
  if (js.includes(marca)) {
    console.error(`La app compilada lleva el acceso local («${marca}»): no se publica.`);
    process.exit(1);
  }
}
// y lleva los valores comprobados (Firebase y Turnstile), no otros
const ausentes = ["VITE_FIREBASE_API_KEY", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_TURNSTILE_CLAVE"]
  .filter((k) => envApp[k] && !js.includes(envApp[k]));
if (ausentes.length) {
  console.error(`La app compilada no lleva ${ausentes.join(", ")} de app/.env.production: no se publica.`);
  process.exit(1);
}
console.log("La app compilada no lleva el acceso local y sí la configuración de producción.");

if (soloComprobar) {
  const salida = mkdtempSync(path.join(tmpdir(), "publicar-"));
  try {
    wrangler(`deploy --dry-run --outdir "${salida}" -c ${CONFIG_PRODUCCION}`, secretos);
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
  console.log(problemas.length ? `Comprobado, pero faltan ${problemas.length} cosas (arriba).` : "Todo listo para publicar.");
  process.exit(problemas.length ? 1 : 0);
}

secretos = await asegurarVapid(secretos);
if (sinRellenar(secretos.VAPID_PUBLICA)) throw new Error("Faltan las claves de los avisos");
console.log("Migraciones de D1 en producción…");
wrangler(`d1 migrations apply entrenamiento --remote -c ${CONFIG_PRODUCCION}`, secretos);
console.log("Publicando el Worker…");
wrangler(`deploy -c ${CONFIG_PRODUCCION}`, secretos);
console.log("Secretos del Worker (Turnstile y avisos)…");
wranglerConEntrada(`secret bulk -c ${CONFIG_PRODUCCION}`, JSON.stringify({
  TURNSTILE_SECRETO: secretos.TURNSTILE_SECRETO, VAPID_PUBLICA: secretos.VAPID_PUBLICA, VAPID_PRIVADA: secretos.VAPID_PRIVADA,
}), secretos);

console.log("Comprobaciones desde fuera…");
const origen = produccion.vars.ORIGEN_APP;
const [[clave]] = (await leerActivo(SALIDA, activos[0].id)).ficheros;
const bucket = produccion.r2_buckets[0].bucket_name;
const resultados = await comprobarDesdeFuera(origen, {
  fetch,
  cabeceras: cabecerasEsperadas(readFileSync(path.join(APP, "public", "_headers"), "utf8")),
  urlR2: r2S3({ fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bucket, claveId: "-", claveSecreta: "-" }).url(clave),
  api: { cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, token: secretos.CLOUDFLARE_API_TOKEN, bucket },
  vapidPublica: secretos.VAPID_PUBLICA,
});
for (const r of resultados) console.log(`  ${r.bien ? "✓" : "✗"} ${r.que}${r.detalle ? `: ${r.detalle}` : ""}`);
if (resultados.some((r) => !r.bien)) {
  console.error("Publicada, pero alguna comprobación ha fallado (arriba).");
  process.exit(1);
}
console.log(`Publicada en ${origen}`);
