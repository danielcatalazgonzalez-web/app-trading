/**
 * Publica la app (plan del hito 3b, T2; spec del hito 3, §13). Se niega si falta algo: secretos, huecos de los textos
 * legales, valores de la configuración o el catálogo entero en la nube (`npm run subir`). Después compila la app para
 * producción, migra D1, publica el Worker, le pasa los secretos y hace las comprobaciones desde fuera.
 *
 *     npm run publicar -w @app/api                # publicar de verdad
 *     npm run publicar -w @app/api -- --comprobar # solo lo que no toca la nube, con `wrangler deploy --dry-run`
 */
import { execSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { huecosPendientes } from "../../app/src/legal/huecos.ts";
import { problemasConfiguracion, problemasSecretos } from "./publicar/comprobar.ts";
import { cabecerasEsperadas, comprobarDesdeFuera } from "./publicar/desde-fuera.ts";
import {
  CARPETA_SUBIDA, CONFIG_PRODUCCION, RAIZ, asegurarVapid, leerBase, leerEnvApp, leerProduccion, leerSecretos, wrangler, wranglerConEntrada,
} from "./publicar/nube.ts";
import { SALIDA, leerActivo, leerActivos } from "./salida.ts";
import { r2S3 } from "./subida/r2.ts";

const soloComprobar = process.argv.includes("--comprobar");
const problemas: string[] = [];

let secretos = leerSecretos();
problemas.push(...problemasSecretos(secretos, ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "TURNSTILE_SECRETO"]));
for (const hueco of huecosPendientes()) problemas.push(`Falta el hueco legal «${hueco}» en app/src/legal/huecos.ts`);
const produccion = leerProduccion();
problemas.push(...problemasConfiguracion({ produccion, base: leerBase(), envApp: leerEnvApp() }));
const apunte = path.join(CARPETA_SUBIDA, "d1.json");
const completa = existsSync(apunte) && (JSON.parse(readFileSync(apunte, "utf8")) as { completa?: boolean }).completa === true;
if (!completa) problemas.push("El catálogo no está entero en producción: «npm run subir -w @app/api» (una vez al día hasta que diga «completa»)");

if (problemas.length) {
  console.error(`No se puede publicar todavía (${problemas.length}):`);
  for (const p of problemas) console.error(`  · ${p}`);
  if (!soloComprobar) process.exit(1);
}

console.log("Compilando la app para producción…");
execSync("npm run build -w @app/app", { cwd: RAIZ, stdio: "inherit" });
const assets = path.join(RAIZ, "app", "dist", "assets");
const js = readdirSync(assets).filter((f) => f.endsWith(".js")).map((f) => readFileSync(path.join(assets, f), "utf8")).join("\n");
for (const marca of ["/api/dev/token", "acceso-local-sub"]) {
  if (js.includes(marca)) {
    console.error(`La app compilada lleva el acceso local («${marca}»): no se publica.`);
    process.exit(1);
  }
}
console.log("La app compilada no lleva el acceso local.");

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
const [primero] = (await leerActivos()).activos;
const [[clave]] = (await leerActivo(SALIDA, primero.id)).ficheros;
const bucket = produccion.r2_buckets[0].bucket_name;
const resultados = await comprobarDesdeFuera(origen, {
  fetch,
  cabeceras: cabecerasEsperadas(readFileSync(path.join(RAIZ, "app", "public", "_headers"), "utf8")),
  urlR2: r2S3({ fetch, cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, bucket, claveId: "-", claveSecreta: "-" }).url(clave),
  api: { cuenta: secretos.CLOUDFLARE_ACCOUNT_ID, token: secretos.CLOUDFLARE_API_TOKEN, bucket },
});
for (const r of resultados) console.log(`  ${r.bien ? "✓" : "✗"} ${r.que}${r.detalle ? `: ${r.detalle}` : ""}`);
if (resultados.some((r) => !r.bien)) {
  console.error("Publicada, pero alguna comprobación ha fallado (arriba).");
  process.exit(1);
}
console.log(`Publicada en ${origen}`);
