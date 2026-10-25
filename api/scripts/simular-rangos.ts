/**
 * Fija las constantes de la puntuación con el catálogo real (spec del hito 8, §4.5): lee de cada activo de la fábrica la
 * dirección y la dificultad del catálogo y las dos R del «después», simula la población del lanzamiento con Glicko-2 y
 * comprueba los rangos. Imprime FRECUENCIAS y CORTES para copiarlos al núcleo; termina con código 1 si algo falla.
 *
 *     npm run simular-rangos -w @app/api
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import {
  CORTES, type Cortes, FRECUENCIAS, INICIAL_SETUP, type SetupSimulado, claveTipo, cortesDe, frecuenciasDe, percentilDe,
  poblacionLanzamiento, puntuacionesSinVentaja, rangoDe, simular,
} from "@app/nucleo";
import { SALIDA, catalogosDe } from "./salida.ts";

const SEMILLA = 20261025;
const A_LA_VEZ = 32;
const MAX_R_CERO = 0.001;   // por encima, aviso: claseDe cuenta R = 0 como «pierde», pero «No entraría» solo acierta con R < 0

const inicio = Date.now();
const segundos = (desde = inicio) => `${((Date.now() - desde) / 1000).toFixed(1)} s`;
const pct = (x: number) => `${(100 * x).toFixed(1)} %`;
const descomprimir = promisify(gunzip);
type Despues = { compra: { r: number }; venta: { r: number } };

// 1. El catálogo de cada activo (las carpetas de la salida; activos.json e informe.json no lo son).
const activos = (await readdir(SALIDA, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const catalogo: (Omit<SetupSimulado, "rCompra" | "rVenta"> & { activo: string })[] = [];
for (const activo of activos) {
  for (const c of await catalogosDe(SALIDA, activo)) {
    for (const s of c.setups) catalogo.push({ activo, id: s.id, direccion: s.direccion, dificultad: s.etiquetas.dificultad });
  }
}
console.log(`${catalogo.length} setups en el catálogo de ${activos.length} activos. Leyendo sus resultados de ${A_LA_VEZ} en ${A_LA_VEZ}…`);

// 2. Sus resultados: de cada «después», solo las dos R.
const setups: SetupSimulado[] = [];
let aviso = 0.1;
for (let i = 0; i < catalogo.length; i += A_LA_VEZ) {
  setups.push(...await Promise.all(catalogo.slice(i, i + A_LA_VEZ).map(async ({ activo, ...s }) => {
    const ruta = path.join(SALIDA, activo, "privado", "despues", `${s.id}.json.gz`);
    const despues = JSON.parse((await descomprimir(await readFile(ruta))).toString("utf8")) as Despues;
    return { ...s, rCompra: despues.compra.r, rVenta: despues.venta.r };
  })));
  if (setups.length >= aviso * catalogo.length || setups.length === catalogo.length) {
    console.log(`  ${setups.length} de ${catalogo.length} (${pct(setups.length / catalogo.length)}) · ${segundos()}`);
    aviso += 0.1;
  }
}
const lectura = segundos();

// 3. La simulación, con las frecuencias de este catálogo.
const rCero = setups.filter((s) => (s.direccion === "compra" ? s.rCompra : s.rVenta) === 0).length;
const frecuencias = frecuenciasDe(setups);
const antesDeSimular = Date.now();
const poblacion = poblacionLanzamiento();
const informe = simular(setups, poblacion, SEMILLA, frecuencias);
const cortes = cortesDe(informe);
const simulacion = segundos(antesDeSimular);

const sinVentaja = puntuacionesSinVentaja(informe);
const sinRedondear = {
  b: Math.min(...sinVentaja.map((xs) => percentilDe(xs, 0.05))),
  a: Math.max(...sinVentaja.map((xs) => percentilDe(xs, 0.95))),
};
const iguales = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
const conCortes = (c: Cortes) => `{ b: ${c.b}, a: ${c.a} }`;

console.log(`\n${setups.length} setups leídos (semilla ${SEMILLA}, ${poblacion.jugadores.length} jugadores × ${poblacion.decisiones} decisiones).`);
console.log(`FRECUENCIAS = ${JSON.stringify(frecuencias)}${iguales(frecuencias, FRECUENCIAS) ? "  (igual que en el núcleo)" : `  (en el núcleo: ${JSON.stringify(FRECUENCIAS)})`}`);
console.log(`CORTES = ${conCortes(cortes)}${iguales(conCortes(cortes), conCortes(CORTES)) ? "  (igual que en el núcleo)" : `  (en el núcleo: ${conCortes(CORTES)})`}`);
console.log(`  sin redondear (todos los tipos sin ventaja): B = ${sinRedondear.b.toFixed(2)} y A = ${sinRedondear.a.toFixed(2)}; W = ${cortes.a - cortes.b}`);
console.log(`Inicio de los setups: nivel 1 ${JSON.stringify(INICIAL_SETUP[1])}, nivel 2 ${JSON.stringify(INICIAL_SETUP[2])}`);
console.log(`R de la estrategia exactamente 0: ${rCero} setups (${(100 * rCero / setups.length).toFixed(3)} %)`);
if (rCero > MAX_R_CERO * setups.length) {
  console.log(`  Atención: pasan del ${pct(MAX_R_CERO)}. claseDe los cuenta como «pierde», pero «No entraría» solo acierta con R < 0.`);
}

// 4. Percentiles por tipo y punto de control.
const porEncima = (xs: number[]) => xs.filter((x) => !["principiante", "intermedio"].includes(rangoDe(x, cortes).rango)).length / xs.length;
const enPrincipiante = (xs: number[]) => xs.filter((x) => rangoDe(x, cortes).rango === "principiante").length / xs.length;
console.log("\nPuntuación por tipo y punto de control: p5 · p25 · p50 · p75 · p95 (rango de la mediana; por encima de Intermedio; en Principiante)");
for (const [clave, controles] of Object.entries(informe.porTipo)) {
  for (const [control, xs] of Object.entries(controles)) {
    const ps = [0.05, 0.25, 0.5, 0.75, 0.95].map((q) => percentilDe(xs, q).toFixed(0).padStart(4)).join(" · ");
    const mediana = rangoDe(percentilDe(xs, 0.5), cortes);
    console.log(`  ${clave.padEnd(14)} ${control.padStart(5)}  ${ps}  (${mediana.rango} ${"I".repeat(mediana.division)}; ${pct(porEncima(xs))}; ${pct(enPrincipiante(xs))})`);
  }
}

// 5. Las comprobaciones de la spec §4.5.
const ultimo = Math.max(...poblacion.puntosDeControl);
const comprobaciones: { bien: boolean; texto: string }[] = [];
for (const nivel of [1, 2] as const) {
  for (const control of poblacion.puntosDeControl) {
    const encima = porEncima(informe.porTipo[claveTipo({ tipo: "azar", nivel })][control]);
    comprobaciones.push({ bien: encima <= 0.05, texto: `azar n${nivel} tras ${control}: por encima de Intermedio ${pct(encima)} (como mucho 5 %)` });
  }
}
for (const tipo of ["siempre_no", "siempre_si"] as const) {
  const encima = porEncima(informe.porTipo[claveTipo({ tipo, nivel: 1 })][ultimo]);
  comprobaciones.push({ bien: encima <= 0.05, texto: `${tipo} n1 tras ${ultimo}: por encima de Intermedio ${pct(encima)} (como mucho 5 %)` });
}
const mediana = percentilDe(informe.porTipo[claveTipo({ tipo: "ventaja", puntos: 20, nivel: 1 })][ultimo], 0.5);
const rangoMediana = rangoDe(mediana, cortes).rango;
comprobaciones.push({
  bien: ["avanzado", "experto", "maestro"].includes(rangoMediana),
  texto: `mediana de ventaja 20 n1 (70 % equilibrado) tras ${ultimo}: ${mediana.toFixed(0)}, ${rangoMediana} (al menos avanzado)`,
});

console.log("\nComprobaciones (spec §4.5):");
for (const c of comprobaciones) console.log(`  ${c.bien ? "bien " : "FALLA"}  ${c.texto}`);
const fallan = comprobaciones.filter((c) => !c.bien).length;
console.log(fallan === 0 ? "Comprobaciones: todas bien" : `Comprobaciones: ${fallan} fallan`);
console.log(`Tiempo: lectura ${lectura}, simulación ${simulacion}, total ${segundos()}`);
if (fallan > 0) process.exitCode = 1;
