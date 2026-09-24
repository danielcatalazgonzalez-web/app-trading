# Hito 2 — Núcleo, base de datos y API: documento de diseño

- **Fecha:** 2026-09-22
- **Estado:** diseño aprobado en conversación; pendiente de revisión este documento
- **Parte de:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (hito 2 de la sección 16). Donde este documento y el spec de fase 1 difieran, manda este.

## 1. Objetivo

Construir y probar **en local** la base sobre la que la app del hito 3 funcionará:
- el núcleo compartido (formato de setups y estadística frente al azar);
- la base de datos;
- la API que entrega los setups y revela los resultados de forma segura.

Sin crear cuentas ni publicar nada. Las cuentas y la subida a la nube llegan en el hito 3.

## 2. Decisiones

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-09-21 | Ningún fichero de setups es público. La API entrega cada «antes» solo para setups de una sesión del usuario, y cada «después» solo tras su respuesta. | Los «antes» contienen el futuro de setups anteriores; publicarlos permitiría deducir resultados (revisión del hito 1). |
| 2026-09-22 | **Cloudflare D1** (base de datos) y **Firebase Auth** (cuentas) sustituyen a Supabase. | Supabase necesita Docker para probarse en local y el ordenador del autor no lo tiene. Además, su plan gratuito pausa el proyecto tras una semana sin uso. Con esto quedan 2 proveedores en vez de 3, las pruebas funcionan sin conexión y D1 trae copias automáticas. |
| 2026-09-22 | La seguridad por filas de la base de datos se sustituye por **aislamiento en la API**, con pruebas específicas. | Con la decisión anterior, la app nunca habla con la base de datos: todo pasa por la API. |
| 2026-09-23 | **Límites en todas las rutas** (por IP y por usuario), tope de sesiones nuevas y **registro de peticiones rechazadas**. Dar de alta a un usuario que ya existe no escribe en la base de datos. | Lista de comprobación de seguridad del autor: frenar robots y ataques antes de que gasten el plan gratuito, y poder detectarlos. |

## 3. Alcance

**Incluye:**
1. **`nucleo/`:** paquete TypeScript sin dependencias, con:
   - los tipos del formato de la fábrica («antes», «después» y resultado);
   - la estadística frente al azar de los niveles 1 y 2 y el veredicto (spec §4.10).
2. **`api/`:** Cloudflare Worker con las migraciones de D1, la verificación de tokens de Firebase y los endpoints de la sección 6.
3. **Cargador local:** mete la salida de la fábrica en el R2 y el D1 del simulador local.
4. **Pruebas** (sección 8), incluida una prueba completa con setups reales de Bitcoin.

**No incluye:**
- la app (hito 3);
- el examen, la revisión y el mapa de tu ojo (hito 5; el núcleo ya trae el veredicto);
- el reto diario y las notificaciones (hito 6);
- el reto de fondeo (hito 7);
- la lista de espera, los reportes y los eventos (hitos 9–10);
- cuentas, subida a la nube, Turnstile y publicación (hito 3).

## 4. Estructura

```
package.json          espacio de trabajo npm (workspaces: nucleo, api)
nucleo/
  src/tipos.ts        formato de los ficheros de la fábrica
  src/estadistica.ts  veredictos de nivel 1 y 2
  test/
api/
  wrangler.toml       Worker, D1 (DB) y R2 (SETUPS), en local
  migraciones/        SQL de D1, numerado
  src/indice.ts       enrutado y errores
  src/auth.ts         verificación del token de Firebase
  src/sesiones.ts     crear sesión y elegir setups
  src/setups.ts       entregar el «antes»
  src/respuestas.ts   guardar respuesta, límites y revelado
  scripts/cargar-local.ts
  test/
```

- **Tecnología:** TypeScript, Vitest y `@cloudflare/vitest-pool-workers`, el simulador oficial que ejecuta la API y D1/R2 en local.
- **Librerías:** `jose` para verificar tokens y `zod` para validar lo que llega a la API.
- **Gestor de paquetes:** npm, que ya está instalado.

## 5. Base de datos (D1)

```sql
CREATE TABLE setups (
  id TEXT PRIMARY KEY, activo TEXT NOT NULL, estilo TEXT NOT NULL, estrategia TEXT NOT NULL,
  direccion TEXT NOT NULL, tendencia TEXT NOT NULL, volatilidad TEXT NOT NULL, sesion TEXT NOT NULL,
  dificultad TEXT NOT NULL, indicadores TEXT NOT NULL,   -- JSON, p. ej. ["RSI"]
  reserva INTEGER NOT NULL DEFAULT 0,
  azar INTEGER NOT NULL   -- número pseudoaleatorio fijo (hash del id) para elegir al azar sin recorrer la tabla
);
CREATE INDEX setups_azar ON setups (reserva, azar);

CREATE TABLE usuarios (id TEXT PRIMARY KEY, anonimo INTEGER NOT NULL, creado TEXT NOT NULL);

CREATE TABLE sesiones (
  id TEXT PRIMARY KEY, usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo = 'entrenamiento'), nivel INTEGER NOT NULL CHECK (nivel IN (1, 2)),
  filtros TEXT NOT NULL, creada TEXT NOT NULL
);
CREATE TABLE sesion_setups (
  sesion TEXT NOT NULL REFERENCES sesiones(id), setup TEXT NOT NULL REFERENCES setups(id),
  orden INTEGER NOT NULL, PRIMARY KEY (sesion, setup)
) WITHOUT ROWID;   -- una fila escrita por setup en vez de dos
CREATE INDEX sesiones_usuario_fecha ON sesiones (usuario, creada);

CREATE TABLE respuestas (
  id INTEGER PRIMARY KEY, usuario TEXT NOT NULL REFERENCES usuarios(id),
  sesion TEXT NOT NULL, setup TEXT NOT NULL, nivel INTEGER NOT NULL, decision TEXT NOT NULL,
  r_compra REAL NOT NULL, r_venta REAL NOT NULL, creada TEXT NOT NULL,
  UNIQUE (sesion, setup)
);
CREATE INDEX respuestas_usuario_fecha ON respuestas (usuario, creada);
CREATE INDEX respuestas_usuario_setup ON respuestas (usuario, setup);
```

**Elegir setups sin recorrer el catálogo.** D1 cobra por fila leída, con 5 millones gratis al día. Un `ORDER BY RANDOM()` sobre 100.000 setups las agotaría con unas 50 sesiones diarias. Por eso:
1. Se arranca en un punto al azar del índice `(reserva, azar)`: `azar >= inicio ORDER BY azar`, dando la vuelta al principio si hace falta.
2. Se leen como mucho 90 candidatos que cumplan los filtros, mirando **como mucho 1.000 filas del índice por tramo** (2.000 en total), pidan lo que pidan los filtros.
3. Se quitan los ya respondidos por el usuario, usando el índice `(usuario, setup)`.
4. Se completa con setups ya vistos solo si no hay bastantes nuevos.

Con filtros amplios, una sesión lee del orden de un centenar de filas; con filtros muy estrechos o imposibles, como mucho unas 2.000. **Precio de ese tope** (revisión final, 24-09-2026): con filtros muy estrechos la sesión puede salir más corta que lo pedido, o vacía (422), aunque haya más setups en otra parte del catálogo; como cada sesión empieza en un punto al azar, las siguientes sacan otros. Sin el tope, un filtro imposible leía el catálogo entero y una sola cuenta podía agotar las lecturas gratuitas del día en minutos.

- **Resultados de las dos direcciones:** cada respuesta guarda los de compra y venta, así toda la estadística se calcula solo con la base de datos.
- **Decisiones válidas:**
  - nivel 1: `entraria`, `no_entraria` o `dudo`;
  - nivel 2: `compra`, `venta` o `no_operar`.
- **La reserva se carga** con `reserva = 1` y ninguna consulta de la fase 1 la selecciona nunca.

## 6. API

Todas las peticiones llevan `Authorization: Bearer <token de Firebase>`. Las respuestas son JSON y los errores tienen la forma `{"error": "mensaje en español"}`, sin detalles internos.

**Autenticación** (`auth.ts`):
- El token se verifica con las claves públicas de Google (JWKS de `securetoken@system.gserviceaccount.com`, firma RS256).
- Emisor: `https://securetoken.google.com/` seguido del valor de la variable `FIREBASE_PROYECTO`. Audiencia: ese mismo valor. No puede estar caducado y `sub` no puede estar vacío.
- `firebase.sign_in_provider = "anonymous"` marca al usuario como anónimo.
- La primera petición de un usuario crea su fila en `usuarios`. Las siguientes no escriben nada salvo que cambie `anonimo` (D1 cobra por fila escrita).
- Si falta el token o no es válido, la respuesta es 401. Si no se pueden obtener las claves de Google (fallo de red), la respuesta es **503**, para que la app no cierre la sesión del usuario por un problema pasajero.
- **Cuerpo de las peticiones:** si no es JSON válido, la respuesta es 400; si pasa de 10.000 bytes, 413. El cuerpo se lee a trozos y se corta en cuanto pasa el límite: nunca se carga entero.

| Petición | Qué hace | Errores |
|---|---|---|
| `GET /yo` | Devuelve `{id, anonimo}` del usuario del token, para que la app sepa con qué cuenta está. | 401 o 503, como arriba. |
| `POST /sesiones` `{tipo: "entrenamiento", nivel: 1\|2, tamano?: 1–50 (20), filtros?: {activos, estilos, estrategias, dificultades, tendencias, volatilidades, sesiones}}` | Elige hasta `tamano` setups con `reserva = 0` que cumplan los filtros, primero los que el usuario no ha respondido nunca y al azar dentro de cada grupo. Guarda la sesión y el orden. Responde 201 con `{id, setups: [ids]}`. | 400 si la petición no es válida; 422 si ningún setup cumple los filtros. |
| `GET /sesiones/:sesion/setups/:setup/antes` | Comprueba que la sesión es del usuario y que contiene el setup. Lee `antes/<id>.json.gz` de R2 y lo descomprime. **En nivel 2 quita `direccion`.** Responde 200 con el documento. | 404 si la sesión no existe o no es suya, o si el setup no está en ella (así no se revela nada). |
| `POST /respuestas` `{sesion, setup, decision}` | Valida la decisión según el nivel de la sesión y aplica los límites. Lee `despues/<id>.json.gz` y guarda la respuesta con `r_compra` y `r_venta`. Responde 201 con el documento «después» completo. | 400 si la decisión no es válida; 404 como en la fila anterior; 409 si ya estaba respondida, con la decisión guardada y el documento «después» (así, si la app perdió el 201 y reintenta, puede mostrar el resultado; en el examen del hito 5 habrá que decidirlo de nuevo); 429 si se supera un límite, con `Retry-After`. |

- **Límites de ritmo** (todos responden 429 con `Retry-After`):
  - **Por IP:** 600 peticiones por minuto, antes de verificar el token. Frena a los robots sin cuenta antes de que gasten nada.
  - **Por usuario:** 120 peticiones por minuto en cualquier ruta.
  - **Sesiones nuevas:** 20 por hora y 100 al día por usuario (una sesión de 20 setups gasta unas 23 filas escritas; los intentos que no encuentran setups también cuentan, para que no salgan gratis). Se cuentan con el índice `(usuario, creada)` de `sesiones`.
  - **Respuestas:** 30 en 60 segundos y 500 en 24 horas por usuario. Se cuentan en `respuestas` con el índice `(usuario, creada)`.
  - Los límites por IP y por usuario usan el limitador de Cloudflare (gratuito, sin coste de base de datos). Es aproximado, lo que basta para frenar abusos.
- **Registro de peticiones rechazadas:** cada 4xx (salvo 409 y 422, que son uso normal) deja una línea en el registro de Cloudflare con el estado, el motivo, el método, la ruta y la IP. **Nunca el token.** Servirá para los avisos de actividad sospechosa del hito 10.
- **CORS:** solo se aceptan peticiones del origen de la variable `ORIGEN_APP` (en local, `http://localhost:5173`).
- **Variables:** `FIREBASE_PROYECTO` y `ORIGEN_APP`. No hay claves secretas: verificar tokens solo necesita las claves públicas de Google.

## 7. Núcleo: estadística (spec §4.10)

- `veredictoNivel1(decisiones: {entro: boolean, r: number}[])`:
  - «Dudo» cuenta como no entrar (`entro = false`).
  - `r` es el resultado en la dirección de la estrategia.
- `veredictoNivel2(decisiones: {eleccion: "compra" | "venta" | null, rCompra: number, rVenta: number}[])`.
- **Qué devuelven:** `{estado, ventaja, p, n, operaciones}`.
- **`estado`** toma uno de estos valores:
  - `datos_insuficientes`: menos de 30 decisiones o menos de 10 operaciones;
  - `sin_filtrar`: en nivel 1, entró en todos los setups o en ninguno;
  - `verde`: ventaja > 0 y p < 0,05;
  - `amarillo`: ventaja > 0 y p < 0,20;
  - `rojo`: el resto.
- **Nivel 1:**
  - La referencia es elegir al azar, sin reemplazo, los mismos setups entre los que vio.
  - Media exacta: la media de todos. Varianza con corrección de población finita: σ²/k · (n − k)/(n − 1).
- **Nivel 2:**
  - La referencia es la dirección al azar en cada operación.
  - Media por operación: (rCompra + rVenta)/2. Varianza: ((rCompra − rVenta)/2)².
- **Cálculo de p: siempre por simulación.** Son 10.000 repeticiones con un generador de semilla fija, así que el mismo examen da siempre el mismo p. p es la proporción de repeticiones que igualan o superan al usuario.
  - *Por qué no la aproximación normal:* los resultados solo toman unos pocos valores (+1,5 R, −1 R…), así que la aproximación subestima p y daría más verdes de la cuenta.
- **Límite de CPU:** para caber en los 10 ms por petición del plan gratuito de Workers:
  - en nivel 1 se sortean solo los min(k, n − k) elementos más cortos del reparto;
  - en nivel 2 se usa un bit aleatorio por operación.

## 8. Pruebas (todas locales)

- **Núcleo:**
  - Casos preparados a mano.
  - Jugador al azar: 🟢 como mucho en el 6 % de 1.000 exámenes de 60 setups.
  - Jugador que conoce el resultado: 🟢 en el 99 % o más.
  - La simulación coincide con el cálculo exacto, enumerando todas las combinaciones en casos pequeños, con una diferencia de p menor que 0,015.
  - Crear una sesión con 3.000 setups en la base de datos lee menos de 1.000 filas.
  - Los casos límite dan `datos_insuficientes` y `sin_filtrar`.
- **Autenticación:** con claves RS256 generadas en la prueba, se aceptan los tokens válidos y se rechazan los caducados, los de otro proyecto, los de otra clave, los que no traen token y los alterados.
- **API:**
  - la sesión nunca incluye setups de la reserva y respeta los filtros;
  - da prioridad a los setups no vistos;
  - el «antes» solo se entrega para setups de la sesión propia, y en nivel 2 sin `direccion`;
  - nada del «después» sale antes de responder;
  - respuestas repetidas → 409;
  - decisiones de otro nivel → 400;
  - **el usuario B no puede leer ni responder nada de las sesiones de A**;
  - los límites de 30 por minuto y 500 al día → 429;
  - los límites por IP y por usuario → 429, el de IP antes de mirar el token;
  - más de 20 sesiones en una hora o 100 en un día → 429;
  - una petición rechazada queda registrada, sin el token.
- **Prueba completa:** la prueba carga 30 setups reales (5 de cada catálogo: oro, EUR/USD y Bitcoin, intradía y swing) de `fabrica/salida` en el simulador y recorre crear sesión → «antes» → responder → «después», comprobando formatos y resultados.

## 9. Costes (planes gratuitos)

| Servicio | Límite gratuito relevante |
|---|---|
| D1 | 5 GB, 5 millones de lecturas y 100.000 escrituras al día |
| Workers | 100.000 peticiones al día y 10 ms de CPU por petición |
| R2 | 10 GB, 1 millón de escrituras y 10 millones de lecturas al mes |
| Firebase Auth | Anónimo, Google y enlace por email, gratis hasta 50.000 usuarios activos al mes |

## 10. Criterios de éxito

- Todas las pruebas de `nucleo/` y `api/` pasan en local, sin conexión y sin cuentas.
- La prueba completa con setups reales de Bitcoin funciona de principio a fin.
- Ninguna prueba consigue ver un «después» sin haber respondido ni datos de otro usuario.
