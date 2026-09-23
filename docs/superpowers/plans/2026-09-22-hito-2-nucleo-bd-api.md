# Hito 2 — Núcleo, base de datos y API: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un núcleo TypeScript con la estadística frente al azar y una API en Cloudflare Workers (D1 + R2 + tokens de Firebase) que entrega setups y revela resultados de forma segura, todo probado en local.

**Architecture:**
- **Espacio de trabajo npm** con dos paquetes:
  - `nucleo/`: tipos y estadística, sin dependencias;
  - `api/`: el Worker, sus migraciones de D1, el cargador local y las pruebas.
- **Pruebas de la API:** se ejecutan dentro del simulador oficial (`@cloudflare/vitest-plugin`), con D1 y R2 locales.
- **Autenticación inyectable:** la verificación de tokens se inyecta (`crearApp({claves})`), así que las pruebas firman sus propios tokens sin tocar Google.

**Tech Stack:** Node 24, npm workspaces, TypeScript ^5.9, Vitest ^4.1, @cloudflare/vitest-plugin ^1.2, wrangler ^4.136, jose ^6.2, zod ^4.6.

**Spec:** `docs/superpowers/specs/2026-09-22-hito-2-nucleo-bd-api-design.md` (y, para el contexto general, `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md`).

## Global Constraints

- **Local:** todo el hito funciona en local, sin cuentas ni internet, salvo al instalar paquetes. No se toca `fabrica/`.
- **Versiones:**
  - TypeScript `^5.9.0`, no la 7.
  - Vitest `^4.1.0`, no la 5: el plugin de Cloudflare exige `^4.1.0`.
  - `@cloudflare/vitest-plugin` `^1.2.0`, `wrangler` `^4.136.0`, `jose` `^6.2.0`, `zod` `^4.6.0` y `@cloudflare/workers-types` `^5.20260922.1`.
- **Nombres:** base de datos D1 `entrenamiento` (binding `DB`), bucket R2 `setups-entrenamiento` (binding `SETUPS`). Variables `FIREBASE_PROYECTO = "entrenamiento-trading-local"` y `ORIGEN_APP = "http://localhost:5173"`.
- **Formato de las respuestas:** JSON; los errores son `{"error": "mensaje en español"}` sin detalles internos. Cabeceras: `X-Content-Type-Options: nosniff` y `Cache-Control: no-store`.
- **Sesiones:** `tamano` de 1 a 50 (20 por defecto); como mucho 90 candidatos. **La reserva (`reserva = 1`) no se selecciona nunca.**
- **Límites de ritmo** (todos 429 con `Retry-After`):
  - por IP (cabecera `CF-Connecting-IP`), antes de verificar el token: 600 peticiones por minuto (`Retry-After: 60`), limitador `LIMITE_IP`;
  - por usuario, en todas las rutas: 120 por minuto (`Retry-After: 60`), limitador `LIMITE_USUARIO`;
  - sesiones nuevas: 20 por hora y 100 al día por usuario (`Retry-After: 3600`);
  - respuestas: 30 en 60 s (`Retry-After: 60`) y 500 en 24 h (`Retry-After: 3600`).
- **Registro:** cada 4xx salvo 409 y 422 escribe con `console.warn` una línea JSON `{evento: "peticion_rechazada", estado, motivo, metodo, ruta, ip}`. **Nunca el token.**
- **Alta de usuarios:** si el usuario ya existe y no cambia `anonimo`, no se escribe nada (D1 cobra por fila escrita).
- **Decisiones válidas:** nivel 1: `entraria`, `no_entraria`, `dudo`; nivel 2: `compra`, `venta`, `no_operar`.
- **Estadística:** siempre por simulación, 10.000 repeticiones, semilla `20260922`. Cuenta los empates (≥).
- **Estados:** `datos_insuficientes` (menos de 30 decisiones o menos de 10 operaciones), `sin_filtrar` (nivel 1: entró en todo o en nada), `verde` (ventaja > 0 y p < 0,05), `amarillo` (ventaja > 0 y p < 0,20) y `rojo`.
- **Ids:** de setup, `^[a-z2-9]{12}$`; de sesión, UUID v4.
- **Estilo:** nombres, mensajes y comentarios en español.
- **Commits:** cada uno termina con `-m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"`.

## Review Focus

1. **Google no responde al verificar el token** (fallo de red o tiempo agotado): 503, no 401, para que la app no cierre la sesión. Prueba en la tarea 5.
2. **Doble clic en «responder»** (dos peticiones a la vez para el mismo setup): una da 201 y la otra 409, y solo se guarda una respuesta. Prueba en la tarea 8.
3. **Se piden más setups de los que hay:** devuelve los que haya, sin error; 422 solo si no hay ninguno. Prueba en la tarea 6.
4. **Cuerpo no JSON o enorme:** 400 o 413, nunca 500. Prueba en la tarea 6.
5. **Setup en la base de datos sin sus ficheros en R2** (carga incompleta): 404 limpio, y no se guarda ninguna respuesta. Prueba en la tarea 8.

---

## Estructura de ficheros

```
package.json                    espacio de trabajo (nucleo, api)
.gitignore                      + .wrangler/
nucleo/
  package.json, tsconfig.json
  src/aleatorio.ts              mulberry32 y crearAleatorio
  src/tipos.ts                  formato de los ficheros de la fábrica
  src/estadistica.ts            veredictos de nivel 1 y 2
  src/index.ts
  test/aleatorio.test.ts, test/estadistica-nivel1.test.ts, test/estadistica-nivel2.test.ts
api/
  package.json, tsconfig.json, wrangler.jsonc, vitest.config.ts, vitest.real.config.ts, README.md
  migraciones/0001_inicial.sql
  src/env.ts                    tipo Env
  src/http.ts                   ErrorHttp, json, leerJson, CORS, ids, IP
  src/limites.ts                límites por IP y por usuario (limitador de Cloudflare)
  src/registro.ts               registro de peticiones rechazadas
  src/almacen.ts                leer JSON comprimido de R2
  src/catalogo.ts               filas de setups (usado también por el cargador)
  src/auth.ts                   verificación de tokens de Firebase
  src/sesiones.ts               crear sesión y elegir setups
  src/setups.ts                 entregar el «antes»
  src/respuestas.ts             responder, límites y revelado
  src/app.ts                    crearApp y enrutado
  src/indice.ts                 punto de entrada del Worker
  scripts/cargar-local.ts       mete fabrica/salida en D1/R2 locales
  test/env.d.ts, test/aplicar-migraciones.ts, test/ayudas.ts
  test/esqueleto.test.ts, test/auth.test.ts, test/catalogo.test.ts, test/sesiones.test.ts,
  test/antes.test.ts, test/respuestas.test.ts
  test-real/completa.test.ts
```

Todos los comandos se lanzan desde la raíz del repositorio.

---

### Task 1: Espacio de trabajo y núcleo básico

**Files:**
- Create: `package.json`, `nucleo/package.json`, `nucleo/tsconfig.json`, `nucleo/src/aleatorio.ts`, `nucleo/src/tipos.ts`, `nucleo/src/index.ts`
- Modify: `.gitignore`
- Test: `nucleo/test/aleatorio.test.ts`

**Interfaces:**
- Produces:
  - `mulberry32(semilla: number): () => number`, que da enteros de 32 bits sin signo.
  - `crearAleatorio(semilla: number): () => number`, que da reales en [0, 1).
  - Los tipos `Vela`, `Temporalidad`, `Etiquetas`, `SetupAntes` (con `direccion?` opcional), `ResultadoLado`, `SetupDespues` y `EntradaCatalogo`.
  - Todo se exporta desde el paquete `@app/nucleo`.

- [ ] **Step 1: Crear el espacio de trabajo**

`package.json` (raíz):
```json
{
  "name": "app-entrenamiento-trading",
  "private": true,
  "workspaces": ["nucleo", "api"],
  "scripts": {
    "test": "npm test --workspaces --if-present"
  }
}
```

Añadir al final de `.gitignore`:
```gitignore
# Cloudflare: estado local del simulador
.wrangler/
```

`nucleo/package.json`:
```json
{
  "name": "@app/nucleo",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "types": "./src/index.ts",
  "scripts": {
    "test": "vitest run",
    "tipos": "tsc --noEmit"
  },
  "devDependencies": {
    "typescript": "^5.9.0",
    "vitest": "^4.1.0"
  }
}
```

`nucleo/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 2: Escribir la prueba que falla**

`nucleo/test/aleatorio.test.ts`:
```ts
import { expect, it } from "vitest";
import { crearAleatorio, mulberry32 } from "../src/aleatorio";

it("la misma semilla da la misma secuencia", () => {
  const a = crearAleatorio(7);
  const b = crearAleatorio(7);
  expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
});

it("semillas distintas dan secuencias distintas", () => {
  const a = crearAleatorio(7);
  const b = crearAleatorio(8);
  expect(Array.from({ length: 5 }, a)).not.toEqual(Array.from({ length: 5 }, b));
});

it("los valores están en [0, 1) y su media ronda 0,5", () => {
  const azar = crearAleatorio(1);
  let minimo = 1, maximo = 0, suma = 0;
  for (let i = 0; i < 100_000; i++) {
    const x = azar();
    minimo = Math.min(minimo, x);
    maximo = Math.max(maximo, x);
    suma += x;
  }
  expect(minimo).toBeGreaterThanOrEqual(0);
  expect(maximo).toBeLessThan(1);
  expect(suma / 100_000).toBeGreaterThan(0.49);
  expect(suma / 100_000).toBeLessThan(0.51);
});

it("mulberry32 da enteros de 32 bits sin signo", () => {
  const siguiente = mulberry32(3);
  for (let i = 0; i < 1000; i++) {
    const x = siguiente();
    expect(Number.isInteger(x) && x >= 0 && x < 2 ** 32).toBe(true);
  }
});
```

- [ ] **Step 3: Instalar y comprobar que falla**

Run: `npm install` y después `npm test -w nucleo`
Expected: `npm install` crea `node_modules` y `package-lock.json`; la prueba FALLA con `Failed to load url ../src/aleatorio`.

- [ ] **Step 4: Implementar**

`nucleo/src/aleatorio.ts`:
```ts
/** Generador pseudoaleatorio reproducible (mulberry32): misma semilla, misma secuencia. */
export function mulberry32(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Números reales en [0, 1) a partir de mulberry32. */
export function crearAleatorio(semilla: number): () => number {
  const siguiente = mulberry32(semilla);
  return () => siguiente() / 4294967296;
}
```

`nucleo/src/tipos.ts`:
```ts
/** Formato de los ficheros que genera la fábrica (versión 1). */

export type Temporalidad = "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1";

/** [segundos respecto al momento del setup, open, high, low, close, volumen]; precios como distancia a la entrada. */
export type Vela = [number, number, number, number, number, number];

export interface Etiquetas {
  tendencia: "alcista" | "bajista" | "rango";
  volatilidad: "baja" | "normal" | "alta";
  sesion: "asia" | "londres" | "nueva_york" | "cierre";
  dificultad: "facil" | "media" | "dificil";
  puntos_dificultad: number;
  indicadores: string[];
}

export interface SetupAntes {
  v: 1;
  id: string;
  activo: string;
  nombre: string;
  familia: string;
  estilo: "intradia" | "swing";
  estrategia: string;
  direccion?: "compra" | "venta";   // la API la quita en el nivel 2
  unidad: string;
  decimales: number;
  stop: number;
  objetivo: number;
  ratio: number;
  dia_semana: number;
  hora_utc: string;
  etiquetas: Etiquetas;
  velas: Partial<Record<Temporalidad, Vela[]>>;
}

export interface ResultadoLado {
  r: number;
  toca: "objetivo" | "stop" | "tiempo";
  minutos: number;
}

export interface SetupDespues {
  v: 1;
  id: string;
  velas: Partial<Record<Temporalidad, Vela[]>>;
  compra: ResultadoLado;
  venta: ResultadoLado;
}

export interface EntradaCatalogo {
  id: string;
  estrategia: string;
  direccion: "compra" | "venta";
  etiquetas: Etiquetas;
}
```

`nucleo/src/index.ts`:
```ts
export * from "./aleatorio";
export * from "./tipos";
```

- [ ] **Step 5: Comprobar que pasa y que los tipos compilan**

Run: `npm test -w nucleo` y `npm run tipos -w nucleo`
Expected: 4 passed; `tsc` sin errores.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json .gitignore nucleo
git commit -m "feat(nucleo): espacio de trabajo, tipos del formato y generador reproducible" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: Estadística de nivel 1 («¿Entrarías?»)

**Files:**
- Create: `nucleo/src/estadistica.ts`
- Modify: `nucleo/src/index.ts`
- Test: `nucleo/test/estadistica-nivel1.test.ts`

**Interfaces:**
- Consumes: `mulberry32` (tarea 1).
- Produces:
  - Constantes `MIN_DECISIONES = 30`, `MIN_OPERACIONES = 10`, `REPETICIONES = 10_000` y `SEMILLA = 20260922`.
  - Los tipos `Estado` y `Veredicto` (`{estado, ventaja: number | null, p: number | null, n, operaciones}`).
  - `pNivel1(rs: number[], k: number, sumaUsuario: number, repeticiones?: number): number`.
  - `veredictoNivel1(decisiones: {entro: boolean; r: number}[], repeticiones?: number): Veredicto`.
  - `semaforo(ventaja: number, p: number): Estado`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`nucleo/test/estadistica-nivel1.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { crearAleatorio } from "../src/aleatorio";
import { pNivel1, veredictoNivel1 } from "../src/estadistica";

const d = (entro: boolean, r: number) => ({ entro, r });
const repetir = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

/** p exacto: proporción de subconjuntos de tamaño k cuya suma iguala o supera la del usuario. */
function pExacto(rs: number[], k: number, sumaUsuario: number): number {
  let total = 0;
  let alcanzan = 0;
  const recorrer = (inicio: number, elegidos: number, suma: number) => {
    if (elegidos === k) {
      total++;
      if (suma >= sumaUsuario - 1e-9) alcanzan++;
      return;
    }
    for (let i = inicio; i <= rs.length - (k - elegidos); i++) recorrer(i + 1, elegidos + 1, suma + rs[i]);
  };
  recorrer(0, 0, 0);
  return alcanzan / total;
}

describe("veredicto de nivel 1", () => {
  it("con menos de 30 decisiones no hay veredicto", () => {
    const v = veredictoNivel1([...repetir(15, d(true, 1.5)), ...repetir(14, d(false, -1))]);
    expect(v).toEqual({ estado: "datos_insuficientes", ventaja: null, p: null, n: 29, operaciones: 15 });
  });

  it("si entró en todo o en nada, no ha filtrado", () => {
    expect(veredictoNivel1(repetir(40, d(true, 1.5))).estado).toBe("sin_filtrar");
    expect(veredictoNivel1(repetir(40, d(false, 1.5))).estado).toBe("sin_filtrar");
  });

  it("con menos de 10 operaciones no hay veredicto", () => {
    const v = veredictoNivel1([...repetir(9, d(true, 1.5)), ...repetir(31, d(false, -1))]);
    expect(v.estado).toBe("datos_insuficientes");
  });

  it("elegir justo los ganadores es ventaja sólida", () => {
    const v = veredictoNivel1([...repetir(15, d(true, 1.5)), ...repetir(15, d(false, -1))]);
    expect(v.estado).toBe("verde");
    expect(v.ventaja).toBeCloseTo(1.25);
    expect(v.p).toBeLessThan(0.001);
    expect(v.operaciones).toBe(15);
  });

  it("elegir justo los perdedores es rojo", () => {
    const v = veredictoNivel1([...repetir(15, d(false, 1.5)), ...repetir(15, d(true, -1))]);
    expect(v.estado).toBe("rojo");
    expect(v.ventaja).toBeLessThan(0);
  });

  it("es reproducible: las mismas decisiones dan el mismo p", () => {
    const azar = crearAleatorio(5);
    const ds = Array.from({ length: 50 }, () => d(azar() < 0.5, azar() < 0.45 ? 1.5 : -1));
    expect(veredictoNivel1(ds).p).toBe(veredictoNivel1(ds).p);
  });
});

describe("probabilidad de que sea suerte (nivel 1)", () => {
  it("coincide con el cálculo exacto en casos pequeños", () => {
    const azar = crearAleatorio(11);
    for (let caso = 0; caso < 20; caso++) {
      const n = 8 + Math.floor(azar() * 5);
      const k = 2 + Math.floor(azar() * (n - 3));
      const rs = Array.from({ length: n }, () => (azar() < 0.45 ? 1.5 : -1) + Math.round(azar() * 10) / 100);
      const sumaUsuario = rs.slice(0, k).reduce((a, b) => a + b, 0);
      expect(Math.abs(pNivel1(rs, k, sumaUsuario) - pExacto(rs, k, sumaUsuario))).toBeLessThan(0.015);
    }
  });

  it("también cuando entra en casi todos (se sortea el complemento)", () => {
    const rs = [1.5, -1, 1.5, -1, -1, 1.2, 1.5, -1, -1, 1.5, -1, 1.2];
    const k = 10;
    const sumaUsuario = rs.slice(0, k).reduce((a, b) => a + b, 0);
    expect(Math.abs(pNivel1(rs, k, sumaUsuario) - pExacto(rs, k, sumaUsuario))).toBeLessThan(0.015);
  });
});

describe("calibración con jugadores simulados (1.000 exámenes de 60 setups)", () => {
  const examen = (azar: () => number) => Array.from({ length: 60 }, () => (azar() < 0.45 ? 1.5 : -1));

  it("quien responde al azar sale verde como mucho en el 6 %", () => {
    const azar = crearAleatorio(2024);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = examen(azar).map((r) => d(azar() < 0.5, r));
      if (veredictoNivel1(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeLessThanOrEqual(0.06);
  });

  it("quien conoce el resultado sale verde en el 99 % o más", () => {
    const azar = crearAleatorio(2025);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = examen(azar).map((r) => d(r > 0, r));
      if (veredictoNivel1(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeGreaterThanOrEqual(0.99);
  });
});
```

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w nucleo`
Expected: FAIL con `Failed to load url ../src/estadistica`.

- [ ] **Step 3: Implementar**

`nucleo/src/estadistica.ts`:
```ts
/** Medición frente al azar (spec §4.10). p = proporción de repeticiones al azar que igualan o superan al usuario. */
import { mulberry32 } from "./aleatorio";

export const MIN_DECISIONES = 30;
export const MIN_OPERACIONES = 10;
export const REPETICIONES = 10_000;
export const SEMILLA = 20260922;
const TOLERANCIA = 1e-9;

export type Estado = "datos_insuficientes" | "sin_filtrar" | "verde" | "amarillo" | "rojo";

export interface Veredicto {
  estado: Estado;
  ventaja: number | null;   // en R por operación, frente al azar
  p: number | null;         // probabilidad de que sea suerte
  n: number;                // decisiones
  operaciones: number;
}

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function semaforo(ventaja: number, p: number): Estado {
  if (ventaja > 0 && p < 0.05) return "verde";
  if (ventaja > 0 && p < 0.2) return "amarillo";
  return "rojo";
}

/** Nivel 1: probabilidad de que k setups elegidos al azar (sin repetir) sumen al menos sumaUsuario. */
export function pNivel1(rs: number[], k: number, sumaUsuario: number, repeticiones = REPETICIONES): number {
  const n = rs.length;
  const total = suma(rs);
  const m = Math.min(k, n - k);          // se sortea el grupo más pequeño: los elegidos o los descartados
  const complemento = m !== k;
  const valores = Float64Array.from(rs);
  const siguiente = mulberry32(SEMILLA);
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) {
    let s = 0;
    for (let j = 0; j < m; j++) {        // Fisher-Yates parcial
      const x = j + Math.floor((siguiente() / 4294967296) * (n - j));
      const t = valores[j];
      valores[j] = valores[x];
      valores[x] = t;
      s += valores[j];
    }
    if ((complemento ? total - s : s) >= sumaUsuario - TOLERANCIA) alcanzan++;
  }
  return alcanzan / repeticiones;
}

export function veredictoNivel1(decisiones: { entro: boolean; r: number }[], repeticiones = REPETICIONES): Veredicto {
  const n = decisiones.length;
  const elegidos = decisiones.filter((d) => d.entro).map((d) => d.r);
  const k = elegidos.length;
  const sinVeredicto = (estado: Estado): Veredicto => ({ estado, ventaja: null, p: null, n, operaciones: k });
  if (n < MIN_DECISIONES) return sinVeredicto("datos_insuficientes");
  if (k === 0 || k === n) return sinVeredicto("sin_filtrar");
  if (k < MIN_OPERACIONES) return sinVeredicto("datos_insuficientes");
  const rs = decisiones.map((d) => d.r);
  const sumaUsuario = suma(elegidos);
  const ventaja = sumaUsuario / k - suma(rs) / n;
  const p = pNivel1(rs, k, sumaUsuario, repeticiones);
  return { estado: semaforo(ventaja, p), ventaja, p, n, operaciones: k };
}
```

Modificar `nucleo/src/index.ts`:
```ts
export * from "./aleatorio";
export * from "./estadistica";
export * from "./tipos";
```

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w nucleo` y `npm run tipos -w nucleo`
Expected: 14 passed (4 + 10); `tsc` sin errores.

- [ ] **Step 5: Commit**

```bash
git add nucleo
git commit -m "feat(nucleo): veredicto de nivel 1 frente al azar por simulación" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: Estadística de nivel 2 («Dirección»)

**Files:**
- Modify: `nucleo/src/estadistica.ts`
- Test: `nucleo/test/estadistica-nivel2.test.ts`

**Interfaces:**
- Consumes: `mulberry32`, `semaforo`, `SEMILLA`, `REPETICIONES`, `MIN_DECISIONES`, `MIN_OPERACIONES` y `Veredicto` (tareas 1 y 2).
- Produces:
  - `Operacion2 = {eleccion: "compra" | "venta" | null; rCompra: number; rVenta: number}`.
  - `pNivel2(ops: Operacion2[], sumaUsuario: number, repeticiones?: number): number`, que solo recibe operaciones con elección.
  - `veredictoNivel2(decisiones: Operacion2[], repeticiones?: number): Veredicto`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`nucleo/test/estadistica-nivel2.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { crearAleatorio } from "../src/aleatorio";
import { type Operacion2, pNivel2, veredictoNivel2 } from "../src/estadistica";

const op = (eleccion: Operacion2["eleccion"], rCompra: number, rVenta: number): Operacion2 => ({ eleccion, rCompra, rVenta });
const repetir = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

function pExacto(ops: Operacion2[], sumaUsuario: number): number {
  let alcanzan = 0;
  const total = 2 ** ops.length;
  for (let mascara = 0; mascara < total; mascara++) {
    let s = 0;
    ops.forEach((o, i) => { s += (mascara >> i) & 1 ? o.rCompra : o.rVenta; });
    if (s >= sumaUsuario - 1e-9) alcanzan++;
  }
  return alcanzan / total;
}

describe("veredicto de nivel 2", () => {
  it("con menos de 30 decisiones o de 10 operaciones no hay veredicto", () => {
    expect(veredictoNivel2(repetir(29, op("compra", 1.5, -1))).estado).toBe("datos_insuficientes");
    const pocas = [...repetir(9, op("compra", 1.5, -1)), ...repetir(31, op(null, 1.5, -1))];
    expect(veredictoNivel2(pocas)).toEqual({ estado: "datos_insuficientes", ventaja: null, p: null, n: 40, operaciones: 9 });
  });

  it("elegir siempre el lado ganador es ventaja sólida", () => {
    const v = veredictoNivel2(repetir(30, op("compra", 1.5, -1)));
    expect(v.estado).toBe("verde");
    expect(v.ventaja).toBeCloseTo(1.25);
    expect(v.operaciones).toBe(30);
  });

  it("elegir siempre el lado perdedor es rojo", () => {
    expect(veredictoNivel2(repetir(30, op("venta", 1.5, -1))).estado).toBe("rojo");
  });

  it("si los dos lados dan lo mismo no hay ventaja posible", () => {
    const v = veredictoNivel2(repetir(30, op("compra", -1, -1)));
    expect(v.ventaja).toBe(0);
    expect(v.p).toBe(1);
    expect(v.estado).toBe("rojo");
  });
});

describe("probabilidad de que sea suerte (nivel 2)", () => {
  it("coincide con el cálculo exacto en casos pequeños", () => {
    const azar = crearAleatorio(13);
    for (let caso = 0; caso < 20; caso++) {
      const ops = Array.from({ length: 8 }, () =>
        op(azar() < 0.5 ? "compra" : "venta", azar() < 0.45 ? 1.5 : -1, azar() < 0.45 ? 1.2 : -1));
      const sumaUsuario = ops.reduce((a, o) => a + (o.eleccion === "compra" ? o.rCompra : o.rVenta), 0);
      expect(Math.abs(pNivel2(ops, sumaUsuario) - pExacto(ops, sumaUsuario))).toBeLessThan(0.015);
    }
  });
});

describe("calibración con jugadores simulados (1.000 exámenes de 60 setups)", () => {
  const setup = (azar: () => number): [number, number] => {
    const u = azar();
    if (u < 0.4) return [1.5, -1];   // gana la compra
    if (u < 0.8) return [-1, 1.5];   // gana la venta
    return [-1, -1];                 // pierden las dos
  };

  it("quien elige al azar sale verde como mucho en el 6 %", () => {
    const azar = crearAleatorio(3031);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = Array.from({ length: 60 }, () => {
        const [c, v] = setup(azar);
        return op(azar() < 0.5 ? "compra" : "venta", c, v);
      });
      if (veredictoNivel2(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeLessThanOrEqual(0.06);
  });

  it("quien conoce el resultado sale verde en el 99 % o más", () => {
    const azar = crearAleatorio(3032);
    let verdes = 0;
    for (let e = 0; e < 1000; e++) {
      const ds = Array.from({ length: 60 }, () => {
        const [c, v] = setup(azar);
        return op(c > 0 ? "compra" : v > 0 ? "venta" : null, c, v);
      });
      if (veredictoNivel2(ds, 2000).estado === "verde") verdes++;
    }
    expect(verdes / 1000).toBeGreaterThanOrEqual(0.99);
  });
});
```

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w nucleo`
Expected: FAIL con `pNivel2` o `veredictoNivel2` sin definir (`is not a function` / export inexistente).

- [ ] **Step 3: Implementar (añadir al final de `nucleo/src/estadistica.ts`)**

```ts
export interface Operacion2 {
  eleccion: "compra" | "venta" | null;   // null = no operar
  rCompra: number;
  rVenta: number;
}

/** Nivel 2: probabilidad de que elegir compra o venta al azar (50 %) sume al menos sumaUsuario. */
export function pNivel2(ops: Operacion2[], sumaUsuario: number, repeticiones = REPETICIONES): number {
  const m = ops.length;
  const compra = Float64Array.from(ops, (o) => o.rCompra);
  const venta = Float64Array.from(ops, (o) => o.rVenta);
  const siguiente = mulberry32(SEMILLA);
  let alcanzan = 0;
  for (let i = 0; i < repeticiones; i++) {
    let s = 0;
    let bits = 0;
    for (let j = 0; j < m; j++) {
      if ((j & 31) === 0) bits = siguiente();   // 32 decisiones al azar por cada número
      s += bits & 1 ? compra[j] : venta[j];
      bits >>>= 1;
    }
    if (s >= sumaUsuario - TOLERANCIA) alcanzan++;
  }
  return alcanzan / repeticiones;
}

export function veredictoNivel2(decisiones: Operacion2[], repeticiones = REPETICIONES): Veredicto {
  const n = decisiones.length;
  const ops = decisiones.filter((d) => d.eleccion !== null);
  if (n < MIN_DECISIONES || ops.length < MIN_OPERACIONES) {
    return { estado: "datos_insuficientes", ventaja: null, p: null, n, operaciones: ops.length };
  }
  const sumaUsuario = suma(ops.map((o) => (o.eleccion === "compra" ? o.rCompra : o.rVenta)));
  const referencia = suma(ops.map((o) => (o.rCompra + o.rVenta) / 2));
  const ventaja = (sumaUsuario - referencia) / ops.length;
  const p = pNivel2(ops, sumaUsuario, repeticiones);
  return { estado: semaforo(ventaja, p), ventaja, p, n, operaciones: ops.length };
}
```

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w nucleo` y `npm run tipos -w nucleo`
Expected: 21 passed; `tsc` sin errores.

- [ ] **Step 5: Commit**

```bash
git add nucleo
git commit -m "feat(nucleo): veredicto de nivel 2 frente al azar por simulación" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: Esqueleto de la API (Worker, D1, R2, errores y CORS)

**Files:**
- Create: `api/package.json`, `api/tsconfig.json`, `api/wrangler.jsonc`, `api/vitest.config.ts`, `api/migraciones/0001_inicial.sql`, `api/src/env.ts`, `api/src/http.ts`, `api/src/limites.ts`, `api/src/registro.ts`, `api/src/almacen.ts`, `api/src/auth.ts`, `api/src/app.ts`, `api/src/indice.ts`, `api/test/env.d.ts`, `api/test/aplicar-migraciones.ts`, `api/test/ayudas.ts`
- Test: `api/test/esqueleto.test.ts`

**Interfaces:**
- Consumes: el paquete `@app/nucleo` (tipos).
- Produces:
  - `Env` (`{DB: D1Database; SETUPS: R2Bucket; LIMITE_IP: RateLimit; LIMITE_USUARIO: RateLimit; FIREBASE_PROYECTO: string; ORIGEN_APP: string}`).
  - `ErrorHttp(estado, mensaje, cabeceras?)`.
  - `json(datos, estado?, cabeceras?)`, `leerJson(request)`, `cabecerasCors(request, origen)`, `conCabeceras(respuesta, cabeceras)` e `ipDe(request)`.
  - `limitar(limitador: RateLimit, clave: string): Promise<void>` (429 con `Retry-After: 60`).
  - `registrarRechazo(request, estado, motivo): void`.
  - Los patrones `ID_SETUP` e `ID_SESION`.
  - `leerJsonGz<T>(bucket, clave)`.
  - `URL_CLAVES` y `clavesGoogle`.
  - `Dependencias = {claves: JWTVerifyGetKey}`.
  - `crearApp(dependencias): ExportedHandler<Env>`, con la función interna `enrutar`, que se amplía en las tareas 5–8.
  - En pruebas: `app`, `pedir(metodo, ruta, {token?, cuerpo?, origen?, cuerpoCrudo?, ip?, entorno?})`, `token(opciones?)`, `otraClavePrivada`, `clavesPrueba` y `limitadorLleno(claves?)`.

- [ ] **Step 1: Crear la configuración**

`api/package.json`:
```json
{
  "name": "@app/api",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "prueba:real": "vitest run --config vitest.real.config.ts",
    "tipos": "tsc --noEmit",
    "dev": "wrangler dev",
    "bd:local": "wrangler d1 migrations apply entrenamiento --local",
    "cargar:local": "node scripts/cargar-local.ts"
  },
  "dependencies": {
    "@app/nucleo": "*",
    "jose": "^6.2.0",
    "zod": "^4.6.0"
  },
  "devDependencies": {
    "@cloudflare/vitest-plugin": "^1.2.0",
    "@cloudflare/workers-types": "^5.20260922.1",
    "typescript": "^5.9.0",
    "vitest": "^4.1.0",
    "wrangler": "^4.136.0"
  }
}
```

`api/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "types": ["@cloudflare/workers-types"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "allowImportingTsExtensions": true
  },
  "include": ["src/**/*.ts"]
}
```

`api/wrangler.jsonc`:
```jsonc
{
  "name": "api-entrenamiento",
  "main": "src/indice.ts",
  "compatibility_date": "2026-09-01",
  "vars": {
    "FIREBASE_PROYECTO": "entrenamiento-trading-local",
    "ORIGEN_APP": "http://localhost:5173"
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "entrenamiento",
      "database_id": "00000000-0000-0000-0000-000000000000",
      "migrations_dir": "migraciones"
    }
  ],
  "r2_buckets": [
    { "binding": "SETUPS", "bucket_name": "setups-entrenamiento" }
  ],
  // Limitador de Cloudflare: gratuito, aproximado y sin coste de base de datos. El periodo solo puede ser 10 o 60 s.
  "ratelimits": [
    { "name": "LIMITE_IP", "namespace_id": "1001", "simple": { "limit": 600, "period": 60 } },
    { "name": "LIMITE_USUARIO", "namespace_id": "1002", "simple": { "limit": 120, "period": 60 } }
  ]
}
```

`api/vitest.config.ts`:
```ts
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migraciones"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migraciones } },
      }),
    ],
    test: {
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/aplicar-migraciones.ts"],
    },
  };
});
```

`api/migraciones/0001_inicial.sql`:
```sql
CREATE TABLE setups (
  id TEXT PRIMARY KEY,
  activo TEXT NOT NULL,
  estilo TEXT NOT NULL,
  estrategia TEXT NOT NULL,
  direccion TEXT NOT NULL,
  tendencia TEXT NOT NULL,
  volatilidad TEXT NOT NULL,
  sesion TEXT NOT NULL,
  dificultad TEXT NOT NULL,
  indicadores TEXT NOT NULL,
  reserva INTEGER NOT NULL DEFAULT 0,
  azar INTEGER NOT NULL
);
CREATE INDEX setups_azar ON setups (reserva, azar);

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  anonimo INTEGER NOT NULL,
  creado TEXT NOT NULL
);

CREATE TABLE sesiones (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo = 'entrenamiento'),
  nivel INTEGER NOT NULL CHECK (nivel IN (1, 2)),
  filtros TEXT NOT NULL,
  creada TEXT NOT NULL
);
CREATE INDEX sesiones_usuario_fecha ON sesiones (usuario, creada);

CREATE TABLE sesion_setups (
  sesion TEXT NOT NULL REFERENCES sesiones(id),
  setup TEXT NOT NULL REFERENCES setups(id),
  orden INTEGER NOT NULL,
  PRIMARY KEY (sesion, setup)
);

CREATE TABLE respuestas (
  id INTEGER PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  sesion TEXT NOT NULL,
  setup TEXT NOT NULL,
  nivel INTEGER NOT NULL,
  decision TEXT NOT NULL,
  r_compra REAL NOT NULL,
  r_venta REAL NOT NULL,
  creada TEXT NOT NULL,
  UNIQUE (sesion, setup)
);
CREATE INDEX respuestas_usuario_fecha ON respuestas (usuario, creada);
CREATE INDEX respuestas_usuario_setup ON respuestas (usuario, setup);
```

`api/src/env.ts`:
```ts
export interface Env {
  DB: D1Database;
  SETUPS: R2Bucket;
  LIMITE_IP: RateLimit;
  LIMITE_USUARIO: RateLimit;
  FIREBASE_PROYECTO: string;
  ORIGEN_APP: string;
}
```

`api/src/http.ts`:
```ts
/** Utilidades HTTP comunes: errores, JSON, CORS y validación de ids. */
export const ID_SETUP = /^[a-z2-9]{12}$/;
export const ID_SESION = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const MAX_CUERPO = 10_000;   // bytes

export class ErrorHttp extends Error {
  estado: number;
  cabeceras: Record<string, string>;
  constructor(estado: number, mensaje: string, cabeceras: Record<string, string> = {}) {
    super(mensaje);
    this.estado = estado;
    this.cabeceras = cabeceras;
  }
}

export function json(datos: unknown, estado = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cabeceras },
  });
}

export async function leerJson(request: Request): Promise<unknown> {
  const texto = await request.text();
  if (texto.length > MAX_CUERPO) throw new ErrorHttp(413, "Petición demasiado grande");
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorHttp(400, "Petición no válida");
  }
}

export function cabecerasCors(request: Request, origenPermitido: string): Record<string, string> {
  const origen = request.headers.get("Origin");
  if (origen !== origenPermitido) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function conCabeceras(respuesta: Response, cabeceras: Record<string, string>): Response {
  const nueva = new Response(respuesta.body, respuesta);
  const todas = { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", ...cabeceras };
  for (const [clave, valor] of Object.entries(todas)) nueva.headers.set(clave, valor);
  return nueva;
}

/** IP de quien llama; Cloudflare la pone en esta cabecera. */
export function ipDe(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "desconocida";
}
```

`api/src/limites.ts`:
```ts
import { ErrorHttp } from "./http";

/** Límite aproximado con el limitador de Cloudflare: gratis y sin tocar la base de datos. */
export async function limitar(limitador: RateLimit, clave: string): Promise<void> {
  const { success } = await limitador.limit({ key: clave });
  if (!success) throw new ErrorHttp(429, "Demasiadas peticiones; espera un minuto", { "Retry-After": "60" });
}
```

`api/src/registro.ts`:
```ts
import { ipDe } from "./http";

const USO_NORMAL = new Set([409, 422]);   // ya respondido y sin setups: no son intentos de ataque

/** Deja constancia de cada petición rechazada (nunca el token), para detectar ataques. */
export function registrarRechazo(request: Request, estado: number, motivo: string): void {
  if (estado < 400 || estado >= 500 || USO_NORMAL.has(estado)) return;
  console.warn(JSON.stringify({
    evento: "peticion_rechazada", estado, motivo, metodo: request.method,
    ruta: new URL(request.url).pathname.slice(0, 200), ip: ipDe(request),
  }));
}
```

`api/src/almacen.ts`:
```ts
import { ErrorHttp } from "./http";

/** Lee un JSON comprimido con gzip del almacén R2. */
export async function leerJsonGz<T>(bucket: R2Bucket, clave: string): Promise<T> {
  const objeto = await bucket.get(clave);
  if (!objeto) {
    console.error(`Falta ${clave} en el almacén`);
    throw new ErrorHttp(404, "No encontrado");
  }
  const texto = await new Response(objeto.body.pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(texto) as T;
}
```

`api/src/auth.ts`:
```ts
import { createRemoteJWKSet } from "jose";

/** Claves públicas con las que Google firma los tokens de Firebase Auth. */
export const URL_CLAVES = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
export const clavesGoogle = createRemoteJWKSet(new URL(URL_CLAVES));
```

`api/src/app.ts`:
```ts
import type { JWTVerifyGetKey } from "jose";
import type { Env } from "./env";
import { ErrorHttp, cabecerasCors, conCabeceras, ipDe, json } from "./http";
import { limitar } from "./limites";
import { registrarRechazo } from "./registro";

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

async function enrutar(request: Request, env: Env, dependencias: Dependencias): Promise<Response> {
  const { pathname } = new URL(request.url);
  switch (`${request.method} ${pathname}`) {
    default:
      throw new ErrorHttp(404, "No encontrado");
  }
}
```

`api/src/indice.ts`:
```ts
import { crearApp } from "./app";
import { clavesGoogle } from "./auth";

export default crearApp({ claves: clavesGoogle });
```

`api/test/env.d.ts`:
```ts
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    SETUPS: R2Bucket;
    LIMITE_IP: RateLimit;
    LIMITE_USUARIO: RateLimit;
    FIREBASE_PROYECTO: string;
    ORIGEN_APP: string;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
```

`api/test/aplicar-migraciones.ts`:
```ts
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Solo aplica las migraciones que falten, así que puede ejecutarse varias veces.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
```

`api/test/ayudas.ts`:
```ts
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { crearApp } from "../src/app";
import type { Env } from "../src/env";

const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "clave-prueba", alg: "RS256", use: "sig" };
export const clavesPrueba = createLocalJWKSet({ keys: [jwk] });
export const otraClavePrivada = (await generateKeyPair("RS256")).privateKey;
export const app = crearApp({ claves: clavesPrueba });

export interface OpcionesToken {
  sub?: string;
  proyecto?: string;
  caduca?: number;        // segundos desde 1970
  proveedor?: string;
  clave?: CryptoKey;
}

export async function token(opciones: OpcionesToken = {}): Promise<string> {
  const proyecto = opciones.proyecto ?? env.FIREBASE_PROYECTO;
  return new SignJWT({ firebase: { sign_in_provider: opciones.proveedor ?? "anonymous" } })
    .setProtectedHeader({ alg: "RS256", kid: "clave-prueba" })
    .setIssuer(`https://securetoken.google.com/${proyecto}`)
    .setAudience(proyecto)
    .setSubject(opciones.sub ?? crypto.randomUUID())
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
```

- [ ] **Step 2: Escribir la prueba que falla**

`api/test/esqueleto.test.ts`:
```ts
import { env } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import { limitadorLleno, pedir } from "./ayudas";

it("una ruta desconocida da 404 en JSON con cabeceras de seguridad", async () => {
  const r = await pedir("GET", "/no-existe");
  expect(r.status).toBe(404);
  expect(await r.json()).toEqual({ error: "No encontrado" });
  expect(r.headers.get("Content-Type")).toContain("application/json");
  expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(r.headers.get("Cache-Control")).toBe("no-store");
});

it("el navegador de la app recibe permiso CORS", async () => {
  const r = await pedir("OPTIONS", "/sesiones", { origen: env.ORIGEN_APP });
  expect(r.status).toBe(204);
  expect(r.headers.get("Access-Control-Allow-Origin")).toBe(env.ORIGEN_APP);
  expect(r.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
});

it("otras webs no reciben permiso CORS", async () => {
  const r = await pedir("OPTIONS", "/sesiones", { origen: "https://malvada.example" });
  expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
});

it("las migraciones crean todas las tablas", async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
  const nombres = results.map((r) => r.name);
  for (const tabla of ["setups", "usuarios", "sesiones", "sesion_setups", "respuestas"]) expect(nombres).toContain(tabla);
});

it("demasiadas peticiones desde una IP dan 429 antes de mirar el token", async () => {
  const claves: string[] = [];
  const r = await pedir("GET", "/yo", { ip: "198.51.100.9", entorno: { LIMITE_IP: limitadorLleno(claves) } });
  expect(r.status).toBe(429);
  expect(r.headers.get("Retry-After")).toBe("60");
  expect(await r.json()).toEqual({ error: "Demasiadas peticiones; espera un minuto" });
  expect(claves).toEqual(["ip:198.51.100.9"]);
});

it("una petición rechazada queda registrada", async () => {
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await pedir("GET", "/no-existe", { ip: "203.0.113.7" });
    expect(aviso).toHaveBeenCalledOnce();
    expect(JSON.parse(String(aviso.mock.calls[0][0]))).toEqual({
      evento: "peticion_rechazada", estado: 404, motivo: "No encontrado", metodo: "GET", ruta: "/no-existe", ip: "203.0.113.7",
    });
  } finally {
    aviso.mockRestore();
  }
});
```

- [ ] **Step 3: Instalar y comprobar que falla**

Primero, **temporalmente**, sustituir en `api/src/app.ts` el `default` del `switch` por `return json({}, 200);`, para ver fallar la prueba del 404. Después:

Run: `npm install` y `npm test -w api`
Expected: FALLAN `una ruta desconocida da 404…` (esperaba 404 y recibe 200) y `una petición rechazada queda registrada` (no hay rechazo); las otras 4 pasan. Si el simulador no reconociera `ratelimits` (el binding saldría `undefined`), parar y resolverlo antes de seguir.

Volver a poner el `default` con `throw new ErrorHttp(404, "No encontrado");`.

- [ ] **Step 4: Comprobar que pasa todo**

Run: `npm test -w api` y `npm run tipos -w api`
Expected: 6 passed; `tsc` sin errores.

- [ ] **Step 5: Commit**

```bash
git add package-lock.json api
git commit -m "feat(api): esqueleto del Worker con D1, R2, errores JSON, CORS, límite por IP y registro de rechazos" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: Autenticación con tokens de Firebase

**Files:**
- Modify: `api/src/auth.ts`, `api/src/app.ts`
- Test: `api/test/auth.test.ts`

**Interfaces:**
- Consumes: `ErrorHttp`, `json`, `Env` y `Dependencias` (tarea 4).
- Produces:
  - `Usuario = {id: string; anonimo: boolean}`.
  - `verificarToken(token, proyecto, claves): Promise<Usuario>`.
  - `autenticar(request, env, claves): Promise<Usuario>`, que da 401 o 503, aplica el límite por usuario (429) y crea el usuario si no existe.
  - `SQL_ALTA_USUARIO`, que no escribe nada si el usuario ya existe con el mismo `anonimo`.
  - La ruta `GET /yo`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`api/test/auth.test.ts`:
```ts
import { env } from "cloudflare:workers";
import { errors } from "jose";
import { describe, expect, it, vi } from "vitest";
import { crearApp } from "../src/app";
import { SQL_ALTA_USUARIO } from "../src/auth";
import { limitadorLleno, otraClavePrivada, pedir, token } from "./ayudas";

describe("autenticación", () => {
  it("sin token da 401", async () => {
    const r = await pedir("GET", "/yo");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Falta el token de sesión" });
  });

  it("con un token válido devuelve el usuario y lo guarda una sola vez", async () => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    const r = await pedir("GET", "/yo", { token: t });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ id: sub, anonimo: true });
    await pedir("GET", "/yo", { token: t });
    const fila = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first<{ n: number }>();
    expect(fila?.n).toBe(1);
  });

  it("una cuenta de Google no es anónima", async () => {
    const r = await pedir("GET", "/yo", { token: await token({ proveedor: "google.com" }) });
    expect((await r.json() as { anonimo: boolean }).anonimo).toBe(false);
  });

  it.each([
    ["caducado", { caduca: Math.floor(Date.now() / 1000) - 60 }],
    ["de otro proyecto", { proyecto: "otro-proyecto" }],
    ["firmado con otra clave", { clave: otraClavePrivada }],
  ])("un token %s da 401", async (_nombre, opciones) => {
    const r = await pedir("GET", "/yo", { token: await token(opciones) });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Token no válido" });
  });

  it("un token alterado da 401", async () => {
    const [cabecera, , firma] = (await token()).split(".");
    const falso = btoa(JSON.stringify({ sub: "intruso", aud: env.FIREBASE_PROYECTO })).replace(/=+$/, "");
    const r = await pedir("GET", "/yo", { token: `${cabecera}.${falso}.${firma}` });
    expect(r.status).toBe(401);
  });

  it("un token sin firma (alg none) da 401", async () => {
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    const sinFirma = `${b64({ alg: "none" })}.${b64({ sub: "x", aud: env.FIREBASE_PROYECTO })}.`;
    const r = await pedir("GET", "/yo", { token: sinFirma });
    expect(r.status).toBe(401);
  });

  it.each([
    ["un fallo de red", new TypeError("fetch failed")],
    ["un tiempo agotado", new errors.JWKSTimeout()],
  ])("si no se pueden obtener las claves por %s da 503", async (_nombre, fallo) => {
    const sinRed = crearApp({ claves: async () => { throw fallo; } });
    const r = await pedir("GET", "/yo", { token: await token() }, sinRed);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "El servicio de acceso no responde; inténtalo en un momento" });
  });

  it("demasiadas peticiones de un usuario dan 429 sin darlo de alta", async () => {
    const sub = crypto.randomUUID();
    const claves: string[] = [];
    const r = await pedir("GET", "/yo", { token: await token({ sub }), entorno: { LIMITE_USUARIO: limitadorLleno(claves) } });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("60");
    expect(claves).toEqual([`usuario:${sub}`]);
    const fila = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE id = ?").bind(sub).first<{ n: number }>();
    expect(fila?.n).toBe(0);
  });

  it("dar de alta a un usuario que ya existe no escribe en la base de datos", async () => {
    const sub = crypto.randomUUID();
    const alta = () => env.DB.prepare(SQL_ALTA_USUARIO).bind(sub, 1, new Date().toISOString()).run();
    expect((await alta()).meta.changes).toBe(1);
    expect((await alta()).meta.changes).toBe(0);
  });

  it("un token no válido queda registrado sin el token", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const t = await token({ proyecto: "otro-proyecto" });
      await pedir("GET", "/yo", { token: t });
      const lineas = aviso.mock.calls.map((c) => String(c[0])).join("\n");
      expect(lineas).toContain('"estado":401');
      expect(lineas).not.toContain(t.split(".")[1]);
    } finally {
      aviso.mockRestore();
    }
  });
});
```

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w api -- test/auth.test.ts`
Expected: FAIL; `GET /yo` da 404 en vez de 401 o 200.

- [ ] **Step 3: Implementar**

`api/src/auth.ts` (completo):
```ts
import { type JWTVerifyGetKey, createRemoteJWKSet, errors, jwtVerify } from "jose";
import type { Env } from "./env";
import { ErrorHttp } from "./http";
import { limitar } from "./limites";

/** Alta del usuario; si ya existe con el mismo `anonimo` no escribe nada (D1 cobra por fila escrita). */
export const SQL_ALTA_USUARIO = `INSERT INTO usuarios (id, anonimo, creado) VALUES (?, ?, ?)
  ON CONFLICT (id) DO UPDATE SET anonimo = excluded.anonimo WHERE usuarios.anonimo <> excluded.anonimo`;

/** Claves públicas con las que Google firma los tokens de Firebase Auth. */
export const URL_CLAVES = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
export const clavesGoogle = createRemoteJWKSet(new URL(URL_CLAVES));

export interface Usuario {
  id: string;
  anonimo: boolean;
}

export async function verificarToken(token: string, proyecto: string, claves: JWTVerifyGetKey): Promise<Usuario> {
  const { payload } = await jwtVerify(token, claves, {
    issuer: `https://securetoken.google.com/${proyecto}`,
    audience: proyecto,
    algorithms: ["RS256"],
  });
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new errors.JWTClaimValidationFailed("sub no válido", payload, "sub", "check_failed");
  }
  const firebase = payload.firebase as { sign_in_provider?: string } | undefined;
  return { id: payload.sub, anonimo: firebase?.sign_in_provider === "anonymous" };
}

/** Usuario del token de la petición, con su límite de ritmo; lo da de alta la primera vez. */
export async function autenticar(request: Request, env: Env, claves: JWTVerifyGetKey): Promise<Usuario> {
  const [tipo, token] = (request.headers.get("Authorization") ?? "").split(" ");
  if (tipo !== "Bearer" || !token) throw new ErrorHttp(401, "Falta el token de sesión");
  let usuario: Usuario;
  try {
    usuario = await verificarToken(token, env.FIREBASE_PROYECTO, claves);
  } catch (error) {
    // Sin claves de Google no es culpa del usuario: 503 para que la app no le cierre la sesión.
    if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError)) {
      console.error(error);
      throw new ErrorHttp(503, "El servicio de acceso no responde; inténtalo en un momento");
    }
    throw new ErrorHttp(401, "Token no válido");
  }
  await limitar(env.LIMITE_USUARIO, `usuario:${usuario.id}`);
  await env.DB.prepare(SQL_ALTA_USUARIO).bind(usuario.id, usuario.anonimo ? 1 : 0, new Date().toISOString()).run();
  return usuario;
}
```

En `api/src/app.ts`, añadir el import y sustituir `enrutar`:
```ts
import { autenticar } from "./auth";
```
```ts
async function enrutar(request: Request, env: Env, dependencias: Dependencias): Promise<Response> {
  const { pathname } = new URL(request.url);
  switch (`${request.method} ${pathname}`) {
    case "GET /yo":
      return json(await autenticar(request, env, dependencias.claves));
    default:
      throw new ErrorHttp(404, "No encontrado");
  }
}
```

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w api` y `npm run tipos -w api`
Expected: 19 passed (6 + 13); `tsc` sin errores.

- [ ] **Step 5: Commit**

```bash
git add api
git commit -m "feat(api): autenticación con tokens de Firebase y ruta /yo" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: Catálogo y creación de sesiones

**Files:**
- Create: `api/src/catalogo.ts`, `api/src/sesiones.ts`
- Modify: `api/src/app.ts`, `api/test/ayudas.ts`
- Test: `api/test/catalogo.test.ts`, `api/test/sesiones.test.ts`

**Interfaces:**
- Consumes: `EntradaCatalogo` (núcleo), `autenticar`, `Usuario`, `ErrorHttp`, `json` y `leerJson`.
- Produces:
  - `FilaSetup` (`{id, activo, estilo, estrategia, direccion, tendencia, volatilidad, sesion, dificultad, indicadores: string, reserva: 0 | 1, azar: number}`).
  - `azarDe(id): number` y `filaDeCatalogo(activo, estilo, entrada, reserva): FilaSetup`.
  - `SQL_INSERTAR_SETUP` y `valoresFila(f): (string | number)[]`.
  - `MAX_CANDIDATOS = 90`, `MAX_SESIONES_HORA = 20`, `MAX_SESIONES_DIA = 100` y `Filtros`.
  - `elegirSetups(db, usuarioId, filtros, tamano, inicio): Promise<{ids: string[]; filasLeidas: number}>`.
  - `crearSesion(request, env, usuario): Promise<Response>` y la ruta `POST /sesiones`.
  - En pruebas: `idPrueba(i)`, `fila(i, cambios?)` y `sembrarFilas(filas)`.
- Nota: `catalogo.ts` no importa nada en tiempo de ejecución (solo `import type`), porque también lo usa el cargador en Node.

- [ ] **Step 1: Ampliar las ayudas de prueba**

Añadir a `api/test/ayudas.ts`:
```ts
import { type FilaSetup, SQL_INSERTAR_SETUP, azarDe, valoresFila } from "../src/catalogo";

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
    indicadores: '["RSI"]', reserva: 0, azar: azarDe(id), ...cambios,
  };
}

export async function sembrarFilas(filas: FilaSetup[]): Promise<void> {
  for (let i = 0; i < filas.length; i += 100) {
    await env.DB.batch(filas.slice(i, i + 100).map((f) => env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(f))));
  }
}
```

- [ ] **Step 2: Escribir las pruebas que fallan**

`api/test/catalogo.test.ts`:
```ts
import { expect, it } from "vitest";
import { azarDe, filaDeCatalogo, valoresFila } from "../src/catalogo";

it("azarDe es fijo para cada id y cabe en 31 bits", () => {
  expect(azarDe("abcdefghijkm")).toBe(azarDe("abcdefghijkm"));
  expect(azarDe("abcdefghijkm")).not.toBe(azarDe("abcdefghijkn"));
  for (const id of ["aaaaaaaaaaaa", "zzzzzzzzzzzz", "234567892345"]) {
    expect(azarDe(id)).toBeGreaterThanOrEqual(0);
    expect(azarDe(id)).toBeLessThan(2 ** 31);
  }
});

it("azarDe reparte los ids de forma uniforme", () => {
  let suma = 0;
  for (let i = 0; i < 2000; i++) suma += azarDe(`id${i}`.padStart(12, "a"));
  const media = suma / 2000 / 2 ** 31;
  expect(media).toBeGreaterThan(0.45);
  expect(media).toBeLessThan(0.55);
});

it("filaDeCatalogo copia las etiquetas y marca la reserva", () => {
  const f = filaDeCatalogo("xauusd", "swing", {
    id: "abcdefghijkm", estrategia: "cruce_macd", direccion: "venta",
    etiquetas: { tendencia: "bajista", volatilidad: "alta", sesion: "asia", dificultad: "media",
                 puntos_dificultad: 1, indicadores: ["MACD"] },
  }, true);
  expect(f).toEqual({
    id: "abcdefghijkm", activo: "xauusd", estilo: "swing", estrategia: "cruce_macd", direccion: "venta",
    tendencia: "bajista", volatilidad: "alta", sesion: "asia", dificultad: "media",
    indicadores: '["MACD"]', reserva: 1, azar: azarDe("abcdefghijkm"),
  });
  expect(valoresFila(f)).toHaveLength(12);
});
```

`api/test/sesiones.test.ts`:
```ts
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { elegirSetups } from "../src/sesiones";
import { fila, pedir, sembrarFilas, token } from "./ayudas";

type Sesion = { id: string; setups: string[] };
const cuerpoBase = { tipo: "entrenamiento", nivel: 1 };

describe("POST /sesiones", () => {
  it.each([
    ["un tipo desconocido", { ...cuerpoBase, tipo: "examen" }],
    ["un nivel 3", { ...cuerpoBase, nivel: 3 }],
    ["tamaño 0", { ...cuerpoBase, tamano: 0 }],
    ["tamaño 51", { ...cuerpoBase, tamano: 51 }],
    ["un filtro inventado", { ...cuerpoBase, filtros: { colores: ["rojo"] } }],
    ["un campo de más", { ...cuerpoBase, trampa: true }],
  ])("rechaza %s con 400", async (_nombre, cuerpo) => {
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo });
    expect(r.status).toBe(400);
  });

  it("rechaza un cuerpo que no es JSON con 400 y uno enorme con 413", async () => {
    const t = await token();
    expect((await pedir("POST", "/sesiones", { token: t, cuerpoCrudo: "{no es json" })).status).toBe(400);
    expect((await pedir("POST", "/sesiones", { token: t, cuerpoCrudo: "x".repeat(20_000) })).status).toBe(413);
  });

  it("sin setups que cumplan los filtros da 422", async () => {
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: { ...cuerpoBase, filtros: { activos: ["nohay"] } } });
    expect(r.status).toBe(422);
  });

  it("nunca incluye setups de la reserva y devuelve los que haya si se piden más", async () => {
    await sembrarFilas([
      ...Array.from({ length: 30 }, (_, i) => fila(1000 + i, { activo: "reserva1", reserva: 1 })),
      ...Array.from({ length: 5 }, (_, i) => fila(1100 + i, { activo: "reserva1" })),
    ]);
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: { ...cuerpoBase, tamano: 20, filtros: { activos: ["reserva1"] } } });
    expect(r.status).toBe(201);
    const s = await r.json() as Sesion;
    expect(s.setups.sort()).toEqual(Array.from({ length: 5 }, (_, i) => fila(1100 + i).id).sort());
  });

  it("respeta los filtros", async () => {
    await sembrarFilas([
      ...Array.from({ length: 20 }, (_, i) => fila(2000 + i, { activo: "filtro1", dificultad: "facil" })),
      ...Array.from({ length: 20 }, (_, i) => fila(2100 + i, { activo: "filtro1", dificultad: "dificil", estilo: "swing" })),
    ]);
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: {
      ...cuerpoBase, tamano: 50, filtros: { activos: ["filtro1"], dificultades: ["dificil"], estilos: ["swing"] } } });
    const s = await r.json() as Sesion;
    expect(s.setups).toHaveLength(20);
    expect(s.setups.every((id) => Array.from({ length: 20 }, (_, i) => fila(2100 + i).id).includes(id))).toBe(true);
  });

  it("da prioridad a los setups que el usuario no ha respondido", async () => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    await pedir("GET", "/yo", { token: t });   // da de alta al usuario
    const filas = Array.from({ length: 100 }, (_, i) => fila(3000 + i, { activo: "vistos1" }));
    await sembrarFilas(filas);
    const vistos = filas.slice(0, 60).map((f) => f.id);
    await env.DB.batch(vistos.map((id) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, 'previa', ?, 1, 'dudo', 0, 0, '2020-01-01T00:00:00.000Z')",
    ).bind(sub, id)));
    const r = await pedir("POST", "/sesiones", { token: t, cuerpo: { ...cuerpoBase, tamano: 20, filtros: { activos: ["vistos1"] } } });
    const s = await r.json() as Sesion;
    expect(s.setups).toHaveLength(20);
    expect(s.setups.some((id) => vistos.includes(id))).toBe(false);
  });

  it("guarda la sesión, su nivel y el orden de los setups", async () => {
    await sembrarFilas(Array.from({ length: 5 }, (_, i) => fila(4000 + i, { activo: "guarda1" })));
    const r = await pedir("POST", "/sesiones", { token: await token(), cuerpo: { tipo: "entrenamiento", nivel: 2, filtros: { activos: ["guarda1"] } } });
    const s = await r.json() as Sesion;
    const sesion = await env.DB.prepare("SELECT nivel, tipo FROM sesiones WHERE id = ?").bind(s.id).first();
    expect(sesion).toEqual({ nivel: 2, tipo: "entrenamiento" });
    const { results } = await env.DB.prepare("SELECT setup FROM sesion_setups WHERE sesion = ? ORDER BY orden").bind(s.id).all<{ setup: string }>();
    expect(results.map((x) => x.setup)).toEqual(s.setups);
  });

  it.each([
    ["20 sesiones en la última hora", 20, 10 * 60 * 1000, "Has creado muchas sesiones seguidas; espera un rato"],
    ["100 sesiones en el último día", 100, 2 * 60 * 60 * 1000, "Has llegado al límite de 100 sesiones al día"],
  ])("con %s da 429", async (_nombre, cuantas, haceMs, mensaje) => {
    const sub = crypto.randomUUID();
    const t = await token({ sub });
    await pedir("GET", "/yo", { token: t });   // da de alta al usuario
    const creada = new Date(Date.now() - haceMs).toISOString();
    await env.DB.batch(Array.from({ length: cuantas }, () => env.DB.prepare(
      "INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'entrenamiento', 1, '{}', ?)",
    ).bind(crypto.randomUUID(), sub, creada)));
    const r = await pedir("POST", "/sesiones", { token: t, cuerpo: cuerpoBase });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("3600");
    expect(await r.json()).toEqual({ error: mensaje });
  });
});

describe("elegirSetups", () => {
  it("no recorre todo el catálogo para elegir", async () => {
    await sembrarFilas(Array.from({ length: 3000 }, (_, i) => fila(10_000 + i, { activo: "grande1" })));
    await env.DB.prepare("INSERT INTO usuarios (id, anonimo, creado) VALUES ('lector', 1, '2020-01-01') ON CONFLICT DO NOTHING").run();
    const { ids, filasLeidas } = await elegirSetups(env.DB, "lector", { activos: ["grande1"] }, 20, 123_456_789);
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(filasLeidas).toBeLessThan(1000);
  });
});
```

- [ ] **Step 3: Comprobar que fallan**

Run: `npm test -w api`
Expected: FAIL con `Failed to load url ../src/catalogo` (y `../src/sesiones`).

- [ ] **Step 4: Implementar**

`api/src/catalogo.ts`:
```ts
/** Filas de la tabla setups. Sin imports de ejecución: también lo usa el cargador en Node. */
import type { EntradaCatalogo } from "@app/nucleo";

export interface FilaSetup {
  id: string;
  activo: string;
  estilo: string;
  estrategia: string;
  direccion: string;
  tendencia: string;
  volatilidad: string;
  sesion: string;
  dificultad: string;
  indicadores: string;   // JSON
  reserva: 0 | 1;
  azar: number;
}

/** Número pseudoaleatorio fijo (FNV-1a de 31 bits) para elegir setups al azar sin recorrer la tabla. */
export function azarDe(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) >>> 1;
}

export function filaDeCatalogo(activo: string, estilo: string, entrada: EntradaCatalogo, reserva: boolean): FilaSetup {
  const e = entrada.etiquetas;
  return {
    id: entrada.id, activo, estilo, estrategia: entrada.estrategia, direccion: entrada.direccion,
    tendencia: e.tendencia, volatilidad: e.volatilidad, sesion: e.sesion, dificultad: e.dificultad,
    indicadores: JSON.stringify(e.indicadores), reserva: reserva ? 1 : 0, azar: azarDe(entrada.id),
  };
}

export const SQL_INSERTAR_SETUP = `INSERT INTO setups
  (id, activo, estilo, estrategia, direccion, tendencia, volatilidad, sesion, dificultad, indicadores, reserva, azar)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO UPDATE SET activo = excluded.activo, estilo = excluded.estilo, estrategia = excluded.estrategia,
    direccion = excluded.direccion, tendencia = excluded.tendencia, volatilidad = excluded.volatilidad,
    sesion = excluded.sesion, dificultad = excluded.dificultad, indicadores = excluded.indicadores,
    reserva = excluded.reserva, azar = excluded.azar`;

export function valoresFila(f: FilaSetup): (string | number)[] {
  return [f.id, f.activo, f.estilo, f.estrategia, f.direccion, f.tendencia, f.volatilidad, f.sesion,
          f.dificultad, f.indicadores, f.reserva, f.azar];
}
```

`api/src/sesiones.ts`:
```ts
import { z } from "zod";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, json, leerJson } from "./http";

export const MAX_CANDIDATOS = 90;   // D1 admite hasta 100 parámetros por consulta
export const MAX_SESIONES_HORA = 20;
export const MAX_SESIONES_DIA = 100;   // cada sesión gasta unas 20 escrituras

const lista = <T extends [string, ...string[]]>(valores: T) => z.array(z.enum(valores)).max(10).optional();
const FiltrosEsquema = z.strictObject({
  activos: z.array(z.string().regex(/^[a-z0-9]{3,12}$/)).max(30).optional(),
  estilos: lista(["intradia", "swing"]),
  estrategias: z.array(z.string().regex(/^[a-z_]{3,30}$/)).max(10).optional(),
  dificultades: lista(["facil", "media", "dificil"]),
  tendencias: lista(["alcista", "bajista", "rango"]),
  volatilidades: lista(["baja", "normal", "alta"]),
  sesiones: lista(["asia", "londres", "nueva_york", "cierre"]),
});
export type Filtros = z.infer<typeof FiltrosEsquema>;

const PeticionSesion = z.strictObject({
  tipo: z.literal("entrenamiento"),
  nivel: z.union([z.literal(1), z.literal(2)]),
  tamano: z.number().int().min(1).max(50).default(20),
  filtros: FiltrosEsquema.default({}),
});

const COLUMNAS: Record<keyof Filtros, string> = {
  activos: "activo", estilos: "estilo", estrategias: "estrategia", dificultades: "dificultad",
  tendencias: "tendencia", volatilidades: "volatilidad", sesiones: "sesion",
};

/**
 * Hasta `tamano` setups que cumplan los filtros, nunca de la reserva, empezando en un punto al azar del
 * índice (reserva, azar) y dando prioridad a los que el usuario no ha respondido. Lee pocas filas.
 */
export async function elegirSetups(db: D1Database, usuarioId: string, filtros: Filtros, tamano: number,
                                   inicio: number): Promise<{ ids: string[]; filasLeidas: number }> {
  const condiciones: string[] = [];
  const valores: string[] = [];
  for (const [clave, columna] of Object.entries(COLUMNAS) as [keyof Filtros, string][]) {
    const elegidos = filtros[clave];
    if (elegidos?.length) {
      condiciones.push(` AND ${columna} IN (${elegidos.map(() => "?").join(", ")})`);
      valores.push(...elegidos);
    }
  }
  const limite = Math.min(tamano * 4, MAX_CANDIDATOS);
  const tramo = (operador: ">=" | "<", cuantos: number) => db.prepare(
    `SELECT id FROM setups INDEXED BY setups_azar WHERE reserva = 0${condiciones.join("")}
     AND azar ${operador} ? ORDER BY azar LIMIT ?`,
  ).bind(...valores, inicio, cuantos).all<{ id: string }>();

  const primero = await tramo(">=", limite);
  let filas = primero.results;
  let filasLeidas = primero.meta.rows_read ?? 0;
  if (filas.length < limite) {   // se acabó el índice: se da la vuelta desde el principio
    const segundo = await tramo("<", limite - filas.length);
    filas = filas.concat(segundo.results);
    filasLeidas += segundo.meta.rows_read ?? 0;
  }
  if (filas.length === 0) return { ids: [], filasLeidas };

  const candidatos = filas.map((f) => f.id);
  const vistos = await db.prepare(
    `SELECT setup FROM respuestas WHERE usuario = ? AND setup IN (${candidatos.map(() => "?").join(", ")})`,
  ).bind(usuarioId, ...candidatos).all<{ setup: string }>();
  filasLeidas += vistos.meta.rows_read ?? 0;
  const yaVistos = new Set(vistos.results.map((v) => v.setup));
  const ordenados = [...candidatos.filter((id) => !yaVistos.has(id)), ...candidatos.filter((id) => yaVistos.has(id))];
  return { ids: ordenados.slice(0, tamano), filasLeidas };
}

async function comprobarLimiteSesiones(db: D1Database, usuarioId: string): Promise<void> {
  const ahora = Date.now();
  const contar = (desdeMs: number) => db.prepare("SELECT COUNT(*) AS n FROM sesiones WHERE usuario = ? AND creada > ?")
    .bind(usuarioId, new Date(desdeMs).toISOString()).first<{ n: number }>();
  const [hora, dia] = await Promise.all([contar(ahora - 3_600_000), contar(ahora - 86_400_000)]);
  if ((hora?.n ?? 0) >= MAX_SESIONES_HORA) {
    throw new ErrorHttp(429, "Has creado muchas sesiones seguidas; espera un rato", { "Retry-After": "3600" });
  }
  if ((dia?.n ?? 0) >= MAX_SESIONES_DIA) {
    throw new ErrorHttp(429, "Has llegado al límite de 100 sesiones al día", { "Retry-After": "3600" });
  }
}

export async function crearSesion(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionSesion.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "Petición no válida");
  await comprobarLimiteSesiones(env.DB, usuario.id);
  const { nivel, tamano, filtros } = datos.data;
  const inicio = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const { ids } = await elegirSetups(env.DB, usuario.id, filtros, tamano, inicio);
  if (ids.length === 0) throw new ErrorHttp(422, "Ningún setup cumple esos filtros");
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesiones (id, usuario, tipo, nivel, filtros, creada) VALUES (?, ?, 'entrenamiento', ?, ?, ?)")
      .bind(id, usuario.id, nivel, JSON.stringify(filtros), new Date().toISOString()),
    ...ids.map((setup, orden) => env.DB.prepare("INSERT INTO sesion_setups (sesion, setup, orden) VALUES (?, ?, ?)")
      .bind(id, setup, orden)),
  ]);
  return json({ id, setups: ids }, 201);
}
```

En `api/src/app.ts`, añadir el import y la ruta:
```ts
import { crearSesion } from "./sesiones";
```
```ts
async function enrutar(request: Request, env: Env, dependencias: Dependencias): Promise<Response> {
  const { pathname } = new URL(request.url);
  switch (`${request.method} ${pathname}`) {
    case "GET /yo":
      return json(await autenticar(request, env, dependencias.claves));
    case "POST /sesiones":
      return crearSesion(request, env, await autenticar(request, env, dependencias.claves));
    default:
      throw new ErrorHttp(404, "No encontrado");
  }
}
```

- [ ] **Step 5: Comprobar que pasan**

Run: `npm test -w api` y `npm run tipos -w api`
Expected: 37 passed (19 + 3 + 15); `tsc` sin errores. Si D1 local rechazara `INDEXED BY` o `meta.rows_read` viniera vacío, parar y resolverlo antes de seguir (es la garantía de coste de la sección 5 del spec).

- [ ] **Step 6: Commit**

```bash
git add api
git commit -m "feat(api): creación de sesiones de entrenamiento sin recorrer el catálogo y con tope diario" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: Entregar el «antes» de un setup

**Files:**
- Create: `api/src/setups.ts`
- Modify: `api/src/app.ts`, `api/test/ayudas.ts`
- Test: `api/test/antes.test.ts`

**Interfaces:**
- Consumes: `SetupAntes` y `SetupDespues` (núcleo), `leerJsonGz`, `ID_SETUP`, `ID_SESION`, `autenticar` y `FilaSetup`.
- Produces:
  - `entregarAntes(env, usuario, sesion, setup): Promise<Response>`.
  - La ruta `GET /sesiones/:sesion/setups/:setup/antes`.
  - En pruebas: `gz(datos)`, `antesDe(f)`, `despuesDe(f, rCompra?, rVenta?)`, `sembrarCompletos(filas)` y `nuevaSesion(token, cuerpo?)`.

- [ ] **Step 1: Ampliar las ayudas de prueba**

Añadir a `api/test/ayudas.ts`:
```ts
import type { SetupAntes, SetupDespues } from "@app/nucleo";

export async function gz(datos: unknown): Promise<ArrayBuffer> {
  const flujo = new Blob([JSON.stringify(datos)]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(flujo).arrayBuffer();
}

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

export async function nuevaSesion(t: string, cuerpo: Record<string, unknown> = {}): Promise<{ id: string; setups: string[] }> {
  const r = await pedir("POST", "/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, ...cuerpo } });
  if (r.status !== 201) throw new Error(`No se pudo crear la sesión: ${r.status}`);
  return r.json();
}
```

- [ ] **Step 2: Escribir las pruebas que fallan**

`api/test/antes.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { antesDe, fila, nuevaSesion, pedir, sembrarCompletos, token } from "./ayudas";

describe("GET /sesiones/:sesion/setups/:setup/antes", () => {
  it("entrega el «antes» de un setup de la sesión propia, sin resultados", async () => {
    const filas = [fila(5000, { activo: "antes1" })];
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["antes1"] } });
    const r = await pedir("GET", `/sesiones/${s.id}/setups/${filas[0].id}/antes`, { token: t });
    expect(r.status).toBe(200);
    const doc = await r.json();
    expect(doc).toEqual(antesDe(filas[0]));
    expect(doc).not.toHaveProperty("compra");
    expect(doc).not.toHaveProperty("venta");
  });

  it("en el nivel 2 quita la dirección", async () => {
    const filas = [fila(5100, { activo: "antes2" })];
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { nivel: 2, filtros: { activos: ["antes2"] } });
    const doc = await (await pedir("GET", `/sesiones/${s.id}/setups/${filas[0].id}/antes`, { token: t })).json();
    expect(doc).not.toHaveProperty("direccion");
    expect(doc).toHaveProperty("stop");
  });

  it("otro usuario no puede leer la sesión ajena", async () => {
    const filas = [fila(5200, { activo: "antes3" })];
    await sembrarCompletos(filas);
    const s = await nuevaSesion(await token(), { filtros: { activos: ["antes3"] } });
    const r = await pedir("GET", `/sesiones/${s.id}/setups/${filas[0].id}/antes`, { token: await token() });
    expect(r.status).toBe(404);
  });

  it("un setup que no está en la sesión da 404", async () => {
    const filas = [fila(5300, { activo: "antes4" }), fila(5301, { activo: "antes5" })];
    await sembrarCompletos(filas);
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["antes4"] } });
    const r = await pedir("GET", `/sesiones/${s.id}/setups/${filas[1].id}/antes`, { token: t });
    expect(r.status).toBe(404);
  });

  it("ids mal formados dan 404 sin consultar nada", async () => {
    const t = await token();
    expect((await pedir("GET", "/sesiones/no-es-uuid/setups/aaaaaaaaaaaa/antes", { token: t })).status).toBe(404);
    expect((await pedir("GET", `/sesiones/${crypto.randomUUID()}/setups/MAYUSCULAS1/antes`, { token: t })).status).toBe(404);
  });

  it("sin token da 401", async () => {
    expect((await pedir("GET", `/sesiones/${crypto.randomUUID()}/setups/aaaaaaaaaaaa/antes`)).status).toBe(401);
  });
});
```

- [ ] **Step 3: Comprobar que fallan**

Run: `npm test -w api -- test/antes.test.ts`
Expected: FAIL; la ruta todavía da 404 en el primer caso.

- [ ] **Step 4: Implementar**

`api/src/setups.ts`:
```ts
import type { SetupAntes } from "@app/nucleo";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SESION, ID_SETUP, json } from "./http";

/** Nivel de la sesión si es del usuario y contiene el setup; si no, 404 (sin revelar cuál de las dos falla). */
export async function nivelDeSesion(db: D1Database, usuario: Usuario, sesion: string, setup: string): Promise<1 | 2> {
  if (!ID_SESION.test(sesion) || !ID_SETUP.test(setup)) throw new ErrorHttp(404, "No encontrado");
  const fila = await db.prepare(
    "SELECT s.nivel AS nivel FROM sesiones s JOIN sesion_setups ss ON ss.sesion = s.id WHERE s.id = ? AND s.usuario = ? AND ss.setup = ?",
  ).bind(sesion, usuario.id, setup).first<{ nivel: 1 | 2 }>();
  if (!fila) throw new ErrorHttp(404, "No encontrado");
  return fila.nivel;
}

export async function entregarAntes(env: Env, usuario: Usuario, sesion: string, setup: string): Promise<Response> {
  const nivel = await nivelDeSesion(env.DB, usuario, sesion, setup);
  const doc = await leerJsonGz<SetupAntes>(env.SETUPS, `antes/${setup}.json.gz`);
  if (nivel === 2) delete doc.direccion;   // en «Dirección» el usuario elige el lado sin pista
  return json(doc);
}
```

En `api/src/app.ts`, añadir el import y sustituir `enrutar`:
```ts
import { entregarAntes } from "./setups";
```
```ts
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
    default:
      throw new ErrorHttp(404, "No encontrado");
  }
}
```

- [ ] **Step 5: Comprobar que pasan**

Run: `npm test -w api` y `npm run tipos -w api`
Expected: 43 passed; `tsc` sin errores.

- [ ] **Step 6: Commit**

```bash
git add api
git commit -m "feat(api): entrega del «antes» solo para setups de la sesión propia" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 8: Responder y revelar el resultado

**Files:**
- Create: `api/src/respuestas.ts`
- Modify: `api/src/app.ts`
- Test: `api/test/respuestas.test.ts`

**Interfaces:**
- Consumes: `nivelDeSesion` (tarea 7), `leerJsonGz`, `SetupDespues`, `ErrorHttp`, `json`, `leerJson`, `ID_SETUP` y `autenticar`.
- Produces:
  - `DECISIONES`, `MAX_POR_MINUTO = 30` y `MAX_POR_DIA = 500`.
  - `responder(request, env, usuario): Promise<Response>`.
  - La ruta `POST /respuestas`.

- [ ] **Step 1: Escribir las pruebas que fallan**

`api/test/respuestas.test.ts`:
```ts
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { despuesDe, fila, nuevaSesion, pedir, sembrarCompletos, sembrarFilas, token } from "./ayudas";

async function preparar(i: number, activo: string, nivel: 1 | 2 = 1) {
  const f = fila(i, { activo });
  await sembrarCompletos([f]);
  const sub = crypto.randomUUID();
  const t = await token({ sub });
  const s = await nuevaSesion(t, { nivel, filtros: { activos: [activo] } });
  return { f, sub, t, s };
}

async function rellenar(sub: string, cuantas: number, haceMs: number) {
  const creada = new Date(Date.now() - haceMs).toISOString();
  for (let i = 0; i < cuantas; i += 100) {
    await env.DB.batch(Array.from({ length: Math.min(100, cuantas - i) }, (_, j) => env.DB.prepare(
      "INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada) VALUES (?, ?, 'relleno', 1, 'dudo', 0, 0, ?)",
    ).bind(sub, `relleno-${i + j}`, creada)));
  }
}

describe("POST /respuestas", () => {
  it("guarda la respuesta y solo entonces revela el resultado", async () => {
    const { f, t, s } = await preparar(6000, "resp1");
    const r = await pedir("POST", "/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "entraria" } });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual(despuesDe(f));
    const guardada = await env.DB.prepare("SELECT decision, nivel, r_compra, r_venta FROM respuestas WHERE sesion = ? AND setup = ?")
      .bind(s.id, f.id).first();
    expect(guardada).toEqual({ decision: "entraria", nivel: 1, r_compra: 1.17, r_venta: -1.03 });
  });

  it("no se puede responder dos veces el mismo setup", async () => {
    const { f, t, s } = await preparar(6100, "resp2");
    const cuerpo = { sesion: s.id, setup: f.id, decision: "no_entraria" };
    expect((await pedir("POST", "/respuestas", { token: t, cuerpo })).status).toBe(201);
    const otra = await pedir("POST", "/respuestas", { token: t, cuerpo: { ...cuerpo, decision: "entraria" } });
    expect(otra.status).toBe(409);
  });

  it("con dos respuestas a la vez (doble clic) solo se guarda una", async () => {
    const { f, t, s } = await preparar(6150, "resp9");
    const cuerpo = { sesion: s.id, setup: f.id, decision: "entraria" };
    const estados = (await Promise.all([pedir("POST", "/respuestas", { token: t, cuerpo }),
                                        pedir("POST", "/respuestas", { token: t, cuerpo })])).map((r) => r.status).sort();
    expect(estados).toEqual([201, 409]);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it("una decisión de otro nivel da 400", async () => {
    const { f, t, s } = await preparar(6200, "resp3", 1);
    const r = await pedir("POST", "/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "compra" } });
    expect(r.status).toBe(400);
    const nivel2 = await preparar(6250, "resp8", 2);
    const ok = await pedir("POST", "/respuestas", { token: nivel2.t, cuerpo: { sesion: nivel2.s.id, setup: nivel2.f.id, decision: "venta" } });
    expect(ok.status).toBe(201);
  });

  it.each([
    ["sin sesión", { setup: "aaaaaaaaaaaa", decision: "dudo" }],
    ["con un id de setup inválido", { sesion: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", setup: "X", decision: "dudo" }],
    ["con campos de más", { sesion: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", setup: "aaaaaaaaaaaa", decision: "dudo", r: 5 }],
  ])("una petición %s da 400", async (_nombre, cuerpo) => {
    expect((await pedir("POST", "/respuestas", { token: await token(), cuerpo })).status).toBe(400);
  });

  it("otro usuario no puede responder en una sesión ajena", async () => {
    const { f, s } = await preparar(6300, "resp4");
    const r = await pedir("POST", "/respuestas", { token: await token(), cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(404);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it("si falta el fichero del resultado da 404 y no guarda nada", async () => {
    const f = fila(6400, { activo: "resp5" });
    await sembrarFilas([f]);   // en la base de datos, pero sin ficheros en R2
    const t = await token();
    const s = await nuevaSesion(t, { filtros: { activos: ["resp5"] } });
    const r = await pedir("POST", "/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(404);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(s.id).first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it("más de 30 respuestas en un minuto da 429", async () => {
    const { f, sub, t, s } = await preparar(6500, "resp6");
    await rellenar(sub, 30, 10_000);
    const r = await pedir("POST", "/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("60");
  });

  it("más de 500 respuestas en un día da 429", async () => {
    const { f, sub, t, s } = await preparar(6600, "resp7");
    await rellenar(sub, 500, 2 * 60 * 60 * 1000);
    const r = await pedir("POST", "/respuestas", { token: t, cuerpo: { sesion: s.id, setup: f.id, decision: "dudo" } });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("3600");
  });
});
```

- [ ] **Step 2: Comprobar que fallan**

Run: `npm test -w api -- test/respuestas.test.ts`
Expected: FAIL; `POST /respuestas` da 404 en el primer caso.

- [ ] **Step 3: Implementar**

`api/src/respuestas.ts`:
```ts
import type { SetupDespues } from "@app/nucleo";
import { z } from "zod";
import { leerJsonGz } from "./almacen";
import type { Usuario } from "./auth";
import type { Env } from "./env";
import { ErrorHttp, ID_SETUP, json, leerJson } from "./http";
import { nivelDeSesion } from "./setups";

export const DECISIONES: Record<1 | 2, readonly string[]> = {
  1: ["entraria", "no_entraria", "dudo"],
  2: ["compra", "venta", "no_operar"],
};
export const MAX_POR_MINUTO = 30;
export const MAX_POR_DIA = 500;

const PeticionRespuesta = z.strictObject({
  sesion: z.uuid(),
  setup: z.string().regex(ID_SETUP),
  decision: z.string().max(20),
});

async function comprobarLimites(db: D1Database, usuarioId: string): Promise<void> {
  const ahora = Date.now();
  const contar = (desdeMs: number) => db.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE usuario = ? AND creada > ?")
    .bind(usuarioId, new Date(desdeMs).toISOString()).first<{ n: number }>();
  const [minuto, dia] = await Promise.all([contar(ahora - 60_000), contar(ahora - 86_400_000)]);
  if ((minuto?.n ?? 0) >= MAX_POR_MINUTO) {
    throw new ErrorHttp(429, "Demasiadas respuestas seguidas; espera un minuto", { "Retry-After": "60" });
  }
  if ((dia?.n ?? 0) >= MAX_POR_DIA) {
    throw new ErrorHttp(429, "Has llegado al límite de 500 respuestas al día", { "Retry-After": "3600" });
  }
}

/** Guarda la respuesta (definitiva) y solo entonces devuelve el «después» con los resultados. */
export async function responder(request: Request, env: Env, usuario: Usuario): Promise<Response> {
  const datos = PeticionRespuesta.safeParse(await leerJson(request));
  if (!datos.success) throw new ErrorHttp(400, "Petición no válida");
  const { sesion, setup, decision } = datos.data;
  const nivel = await nivelDeSesion(env.DB, usuario, sesion, setup);
  if (!DECISIONES[nivel].includes(decision)) throw new ErrorHttp(400, "Decisión no válida para este nivel");
  await comprobarLimites(env.DB, usuario.id);
  const despues = await leerJsonGz<SetupDespues>(env.SETUPS, `despues/${setup}.json.gz`);
  const resultado = await env.DB.prepare(
    `INSERT INTO respuestas (usuario, sesion, setup, nivel, decision, r_compra, r_venta, creada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (sesion, setup) DO NOTHING`,
  ).bind(usuario.id, sesion, setup, nivel, decision, despues.compra.r, despues.venta.r, new Date().toISOString()).run();
  if (resultado.meta.changes === 0) throw new ErrorHttp(409, "Este setup ya está respondido");
  return json(despues, 201);
}
```

En `api/src/app.ts`, añadir el import y la ruta:
```ts
import { responder } from "./respuestas";
```
Añadir este `case` antes del `default` del `switch` de `enrutar`:
```ts
    case "POST /respuestas":
      return responder(request, env, await autenticar(request, env, dependencias.claves));
```

- [ ] **Step 4: Comprobar que pasan**

Run: `npm test -w api` y `npm run tipos -w api`
Expected: 54 passed (43 + 11); `tsc` sin errores.

- [ ] **Step 5: Commit**

```bash
git add api
git commit -m "feat(api): respuestas definitivas con límites de ritmo y revelado del resultado" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 9: Cargador local y README de la API

**Files:**
- Create: `api/scripts/cargar-local.ts`, `api/README.md`

**Interfaces:**
- Consumes: `filaDeCatalogo`, `SQL_INSERTAR_SETUP` y `valoresFila` (tarea 6), y la salida de la fábrica (`fabrica/salida`).
- Produces: `npm run cargar:local -w api`, que llena el D1 y el R2 locales que usa `wrangler dev`.

- [ ] **Step 1: Escribir el cargador**

`api/scripts/cargar-local.ts`:
```ts
/** Mete la salida de la fábrica en el D1 y el R2 locales (los mismos que usa `wrangler dev`). */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";
import { type FilaSetup, SQL_INSERTAR_SETUP, filaDeCatalogo, valoresFila } from "../src/catalogo.ts";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SALIDA = path.resolve(RAIZ, "../fabrica/salida");
const leerGz = async (ruta: string) => JSON.parse(gunzipSync(await readFile(ruta)).toString("utf8"));

const filas: FilaSetup[] = [];
for (const nombre of await readdir(path.join(SALIDA, "publico", "catalogo"))) {
  const catalogo = await leerGz(path.join(SALIDA, "publico", "catalogo", nombre));
  for (const entrada of catalogo.setups) filas.push(filaDeCatalogo(catalogo.activo, catalogo.estilo, entrada, false));
}
const reserva: { ids: string[] } = JSON.parse(await readFile(path.join(SALIDA, "privado", "reserva.json"), "utf8"));
for (const id of reserva.ids) {
  const doc = await leerGz(path.join(SALIDA, "privado", "reserva", "antes", `${id}.json.gz`));
  filas.push(filaDeCatalogo(doc.activo, doc.estilo, { id, estrategia: doc.estrategia, direccion: doc.direccion,
                                                      etiquetas: doc.etiquetas }, true));
}

const { env, dispose } = await getPlatformProxy<{ DB: D1Database; SETUPS: R2Bucket }>({
  configPath: path.join(RAIZ, "wrangler.jsonc"),
});
try {
  for (let i = 0; i < filas.length; i += 100) {
    await env.DB.batch(filas.slice(i, i + 100).map((f) => env.DB.prepare(SQL_INSERTAR_SETUP).bind(...valoresFila(f))));
  }
  const ficheros: [string, string][] = filas.flatMap((f) => [
    [`antes/${f.id}.json.gz`, path.join(SALIDA, f.reserva ? "privado/reserva/antes" : "publico/antes", `${f.id}.json.gz`)],
    [`despues/${f.id}.json.gz`, path.join(SALIDA, "privado", "despues", `${f.id}.json.gz`)],
  ] as [string, string][]);
  let hechos = 0;
  for (const [clave, ruta] of ficheros) {
    await env.SETUPS.put(clave, new Uint8Array(await readFile(ruta)));
    if (++hechos % 2000 === 0) console.log(`${hechos}/${ficheros.length} ficheros`);
  }
  console.log(`Cargados ${filas.length} setups (${reserva.ids.length} de reserva) y ${ficheros.length} ficheros.`);
} finally {
  await dispose();
}
```

`api/README.md`:
```markdown
# API de entrenamiento

Cloudflare Worker con D1 (base de datos) y R2 (ficheros de setups). Verifica tokens de Firebase Auth.

## Pruebas (sin cuentas ni internet)

    npm test -w api              # todas las pruebas en el simulador de Cloudflare
    npm run prueba:real -w api   # recorrido completo con setups reales de fabrica/salida
    npm run tipos -w api         # comprobación de tipos

## Datos locales para `wrangler dev`

    npm run bd:local -w api       # crea las tablas en el D1 local
    npm run cargar:local -w api   # mete fabrica/salida en el D1 y el R2 locales
    npm run dev -w api            # arranca la API en http://localhost:8787

El estado local vive en `api/.wrangler/` (ignorado por git).

## Rutas

| Ruta | Qué hace |
|---|---|
| `GET /yo` | Usuario del token (`{id, anonimo}`) |
| `POST /sesiones` | Crea una sesión de entrenamiento con filtros |
| `GET /sesiones/:sesion/setups/:setup/antes` | Gráficos del setup (solo de la sesión propia) |
| `POST /respuestas` | Guarda la respuesta y devuelve el resultado |
```

- [ ] **Step 2: Cargar los datos reales de Bitcoin**

Run: `npm run bd:local -w api`
Expected: aplica `0001_inicial.sql` en local.

Run: `npm run cargar:local -w api`
Expected: `Cargados N setups (M de reserva) y 2N ficheros.`, con N y M iguales al `total_setups` y a la reserva de `fabrica/salida/informe.json`.

Run: `npm exec -w api -- wrangler d1 execute entrenamiento --local --command "SELECT reserva, COUNT(*) AS n FROM setups GROUP BY reserva"`
Expected: dos filas, `reserva 0` y `reserva 1`, que suman N.

- [ ] **Step 3: Commit**

```bash
git add api/scripts api/README.md
git commit -m "feat(api): cargador de la salida de la fábrica en el D1 y el R2 locales" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 10: Prueba completa con setups reales

**Files:**
- Create: `api/vitest.real.config.ts`, `api/test-real/completa.test.ts`
- Modify: `api/test/env.d.ts`

**Interfaces:**
- Consumes: `filaDeCatalogo` (tarea 6), `gz`, `pedir`, `token` y `sembrarFilas` (ayudas), y `fabrica/salida`.
- Produces: `npm run prueba:real -w api`.

- [ ] **Step 1: Configuración con muestra real**

`api/vitest.real.config.ts`:
```ts
/** Prueba completa con setups reales: lee 5 setups de cada catálogo de fabrica/salida. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { EntradaCatalogo } from "@app/nucleo";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { filaDeCatalogo } from "./src/catalogo";

const SALIDA = path.resolve(import.meta.dirname, "../fabrica/salida");
const leerGz = (ruta: string) => JSON.parse(gunzipSync(readFileSync(ruta)).toString("utf8"));

function muestraReal(porCatalogo: number) {
  const carpeta = path.join(SALIDA, "publico", "catalogo");
  if (!existsSync(carpeta)) throw new Error("No hay salida de la fábrica: ejecuta antes «fabrica generar»");
  const filas = readdirSync(carpeta).flatMap((nombre) => {
    const catalogo = leerGz(path.join(carpeta, nombre));
    return catalogo.setups.slice(0, porCatalogo)
      .map((e: EntradaCatalogo) => filaDeCatalogo(catalogo.activo, catalogo.estilo, e, false));
  });
  const antes = Object.fromEntries(filas.map((f) => [f.id, leerGz(path.join(SALIDA, "publico", "antes", `${f.id}.json.gz`))]));
  const despues = Object.fromEntries(filas.map((f) => [f.id, leerGz(path.join(SALIDA, "privado", "despues", `${f.id}.json.gz`))]));
  return { filas, antes, despues };
}

export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migraciones"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migraciones, MUESTRA_REAL: muestraReal(5) } },
      }),
    ],
    test: {
      include: ["test-real/**/*.test.ts"],
      setupFiles: ["./test/aplicar-migraciones.ts"],
    },
  };
});
```

Añadir a la interfaz de `api/test/env.d.ts`:
```ts
    MUESTRA_REAL: {
      filas: import("../src/catalogo").FilaSetup[];
      antes: Record<string, import("@app/nucleo").SetupAntes>;
      despues: Record<string, import("@app/nucleo").SetupDespues>;
    };
```

- [ ] **Step 2: Escribir la prueba**

`api/test-real/completa.test.ts`:
```ts
import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { gz, pedir, sembrarFilas, token } from "../test/ayudas";

const { filas, antes, despues } = env.MUESTRA_REAL;
const TEMPORALIDADES = ["D1", "H1", "H4", "M1", "M15", "M30", "M5"];

beforeAll(async () => {
  await sembrarFilas(filas);
  for (const f of filas) {
    await env.SETUPS.put(`antes/${f.id}.json.gz`, await gz(antes[f.id]));
    await env.SETUPS.put(`despues/${f.id}.json.gz`, await gz(despues[f.id]));
  }
});

it("hay una muestra real de al menos 10 setups", () => {
  expect(filas.length).toBeGreaterThanOrEqual(10);
});

it("recorrido completo de nivel 1 con setups reales", async () => {
  const t = await token();
  const r = await pedir("POST", "/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 1, tamano: filas.length } });
  expect(r.status).toBe(201);
  const sesion = await r.json() as { id: string; setups: string[] };
  expect(new Set(sesion.setups)).toEqual(new Set(filas.map((f) => f.id)));

  for (const id of sesion.setups) {
    const ra = await pedir("GET", `/sesiones/${sesion.id}/setups/${id}/antes`, { token: t });
    expect(ra.status).toBe(200);
    const doc = await ra.json() as { estilo: string; velas: Record<string, number[][]> };
    expect(Object.keys(doc.velas).sort()).toEqual(TEMPORALIDADES);
    const entrada = doc.estilo === "intradia" ? "M5" : "H1";
    expect(doc.velas[entrada].at(-1)![4]).toBeCloseTo(0, 6);      // precios relativos: la vela de señal cierra en 0
    expect(JSON.stringify(doc)).not.toMatch(/\d{4}-\d{2}-\d{2}/);  // sin fechas reales
    expect(doc).not.toHaveProperty("compra");

    const rr = await pedir("POST", "/respuestas", { token: t, cuerpo: { sesion: sesion.id, setup: id, decision: "entraria" } });
    expect(rr.status).toBe(201);
    const resultado = await rr.json() as { compra: { r: number }; venta: { r: number } };
    expect(resultado.compra.r).toBe(despues[id].compra.r);
    expect(resultado.venta.r).toBe(despues[id].venta.r);
  }
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM respuestas WHERE sesion = ?").bind(sesion.id).all<{ n: number }>();
  expect(results[0].n).toBe(filas.length);
});

it("en el nivel 2 los setups reales llegan sin dirección", async () => {
  const t = await token();
  const r = await pedir("POST", "/sesiones", { token: t, cuerpo: { tipo: "entrenamiento", nivel: 2, tamano: 3 } });
  const sesion = await r.json() as { id: string; setups: string[] };
  for (const id of sesion.setups) {
    const doc = await (await pedir("GET", `/sesiones/${sesion.id}/setups/${id}/antes`, { token: t })).json();
    expect(doc).not.toHaveProperty("direccion");
  }
});
```

- [ ] **Step 3: Ejecutar**

Run: `npm run prueba:real -w api`
Expected: 3 passed, con los setups reales de Bitcoin y, si ya están generados, también los de oro y EUR/USD.

- [ ] **Step 4: Batería completa y tipos**

Run: `npm test` (raíz), `npm run tipos -w nucleo` y `npm run tipos -w api`
Expected: núcleo 21 passed, API 54 passed; `tsc` sin errores en los dos paquetes.

- [ ] **Step 5: Commit**

```bash
git add api/vitest.real.config.ts api/test-real api/test/env.d.ts
git commit -m "test(api): recorrido completo con setups reales de la fábrica" -m "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```
