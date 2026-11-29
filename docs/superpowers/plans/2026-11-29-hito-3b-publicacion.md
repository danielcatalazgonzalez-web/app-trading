# Hito 3b · Cuentas y publicación (plan)

- **Fecha:** 2026-11-29 · **Rama:** `hito-3b` (desde main 7733c6d)
- **Spec:** `docs/superpowers/specs/2026-09-24-hito-3-app-design.md` (§11.4, §13, §15 y la fila del 2026-10-12 sobre borrar
  la cuenta). Pendientes: auditoría del 2026-11-04 §3.6 (fuera del repo) y diagnóstico del 2026-11-11, hallazgo 3.
- **Forma de trabajo:** tareas en la sesión principal, pruebas primero, un solo revisor al final. Nada se sube ni se
  publica sin un sí aparte del autor: hasta entonces todo se prueba en local, sin cuentas.

## 1. Decisiones del autor (2026-11-29)

| Decisión | Detalle |
|---|---|
| Plan gratuito de Workers | Ya decidido. D1 escribe 100.000 filas al día y cada setup cuesta 5 (la fila, su clave primaria y sus 3 índices; medido en el simulador tras la revisión final): los 131.937 setups son ~660.000 escrituras, **unos 8 días**. La subida es reanudable y se para sola al llegar al presupuesto del día; se publica con el catálogo entero. |
| R2 por su API compatible con S3 | Un token de R2 solo para el bucket (lectura y escritura), con sus dos claves en `api/.env.publicar`. Una o dos horas para ~264.000 ficheros, sin gastar peticiones del Worker. |
| Borrar la cuenta | Google: se vuelve a entrar con la ventana de Google **siempre** y después se escribe BORRAR. Email: la app manda un enlace nuevo; al abrirlo se vuelve a estar identificado y se escribe BORRAR (el enlace es a la vez la nueva identificación y la confirmación por email). Sin correo aparte para Google (necesitaría un servicio de envío y dominio propio). El invitado no cambia: no borra desde la app (empezaría otra cuenta con 20 setups de prueba) y se borra solo a los 90 días sin actividad. |
| Datos en la UE | D1 (`--jurisdiction eu`) y R2 (`--jurisdiction eu`). El hueco `ubicacionDatos` se rellena al crearlos, cuando esté comprobado. |
| Registros del Worker | Workers Logs activados (`observability`), 3 días en el plan gratuito. |
| Riesgo aceptado | Sin dominio propio no hay WAF: una IP puede gastar las 100.000 peticiones del día. Se acepta para el 3b y se revisa en la beta (hito 12). |

Ya resuelto antes (no se toca): §3.2.1 y §3.2.2 (d95652c), §6.2 y §6.3 (4390258), caché de rankings en D1 (c623d97); el
hallazgo 3 del diagnóstico es la fuga 2, cerrada por el colchón (2026-11-20). Fugas 1, 3, 4 y 5: aceptadas.

## 2. Tareas

### T1 · Configuración de producción y comprobaciones
- `api/wrangler.produccion.jsonc` (en git; solo valores públicos): Worker `app`, `src/indice.ts`, D1 y R2 (R2 con
  `jurisdiction: "eu"`), `assets` con `../app/dist`, `single-page-application` y `run_worker_first: ["/api/*", "/__/auth/*"]`,
  `observability`, `workers_dev: true`, `preview_urls: false`, la misma tarea programada y los mismos limitadores que
  `wrangler.jsonc`. Los valores que aún no se saben, vacíos.
- `app/.env.production` (en git; públicos): `VITE_FIREBASE_*`, `VITE_TURNSTILE_CLAVE`, `VITE_CF_ANALYTICS` (opcional).
- `api/scripts/publicar/comprobar.ts` (sin Node, se prueba en la API): `quitarComentarios` (JSONC), `problemasConfiguracion`
  (vacíos, `ORIGEN_APP` = `https://app.<sub>.workers.dev` y sin barra final, proyecto de Firebase igual en los dos ficheros,
  `authDomain` = el host de la app, fecha del reto diario, `mailto:`, mismos limitadores y tarea que `wrangler.jsonc`,
  `run_worker_first`, R2 en la UE) y `problemasSecretos` (solo nombres, nunca valores).
- Pruebas primero: `api/test/publicar.test.ts` (el fichero real con sus vacíos da los problemas esperados; uno relleno, ninguno;
  cada regla con su caso).

### T2 · `npm run publicar -w @app/api`
- Orden: secretos completos → huecos legales a cero → configuración sin problemas → catálogo entero en la nube (apunte de la
  subida) → compilar la app en producción y comprobar que no lleva el acceso local → migraciones remotas → `wrangler deploy`
  → secretos con `wrangler secret bulk` por la entrada estándar (Turnstile y VAPID; nunca en disco ni en pantalla) →
  comprobaciones desde fuera.
- Claves VAPID de producción: si faltan en `api/.env.publicar`, se generan y se añaden allí (como `claves-push`).
- `--comprobar`: todo menos lo que toca la nube, más `wrangler deploy --dry-run`.
- Comprobaciones desde fuera (`api/scripts/publicar/desde-fuera.ts`, sin Node, con `fetch` inyectado): la app responde 200 con
  las cabeceras de `_headers`; `POST /api/dev/token` → 404; `/api/yo` sin pase → 401; `robots.txt`; un objeto de R2 sin firma
  → no se entrega. Pruebas primero con respuestas simuladas.

### T3 · `npm run subir -w @app/api` (reanudable)
- `api/scripts/subida/r2.ts`: `PUT` firmado (aws4fetch) a `https://<cuenta>.eu.r2.cloudflarestorage.com/<bucket>/<clave>`,
  32 a la vez, reintentos; apunte de claves subidas en `api/.subida/` (ignorada por git). `--verificar`: lista el bucket y
  dice lo que falta.
- `api/scripts/subida/d1-remota.ts`: lo mínimo de `D1Database` (`prepare/bind/all/first/run/batch`) sobre la API REST de
  D1 (`/query`), sumando `rows_written`. Así sirven sin cambios `marcarReservaDiario` e `idsReservados`.
- `api/scripts/subida/presupuesto.ts`: escrituras del día (UTC), coste estimado de cada sentencia (filas × 5), parar antes de
  pasarse (90.000 por defecto, `--presupuesto`), sentencias de menos de 90 KB (D1 admite 100 KB).
- Orden: migraciones remotas → R2 completo → D1 por activos → reserva del reto y del torneo (solo con 60.000 libres en el día)
  → resumen del catálogo comparado con `app/public/catalogo-resumen.json` → apunte «completa».
- Pruebas primero: firma (cabeceras y URL), adaptador D1 con `fetch` simulado (errores incluidos), presupuesto (cambio de día,
  parar antes de pasarse, reanudar), troceado por tamaño.

### T4 · Borrar la cuenta con nueva identificación
- `Acceso`: `proveedor` en `datos()`, `reidentificar()` → `"listo"` (Google, ventana) o `"enlace_enviado"` (email, enlace a
  `/acceso/email?borrar=1`), `completarReidentificacion(url)`. El acceso local lo imita (el «enlace» queda en
  `localStorage` para que las pruebas lo abran).
- `BorrarCuenta`: paso 1 «Confirmar con Google» o «Enviarme el enlace»; paso 2, BORRAR. `AccesoEmail` con `borrar=1`
  completa la identificación y abre el paso 2 en Perfil. Si pasan más de 5 minutos, Firebase lo pide otra vez y se dice.
- Pruebas primero: `firebase.test.ts`, `local.test.ts`, `BorrarCuenta.test.tsx`, `AccesoEmail` y e2e `cuenta.spec.ts`
  (Google y email).

### T5 · Guía, spec y textos
- Guía: token de R2 (1.8), permisos del token de API (+ Workers Tail Read), jurisdicción UE, valores públicos que van en git.
- Spec del hito 3: decisiones del 2026-11-29 y resultado (§13 y §14 con las cifras de 131.937 setups).
- Textos legales: el borrado con nueva identificación; `ubicacionDatos` y `transferencias` al crear la cuenta.

### T6 · Batería y revisión
- `npm test --workspaces --if-present -- --testTimeout=30000`, `npm run e2e -w @app/app` completo, un revisor final.

## 3. Lo que queda para cuando haya cuentas (con un sí aparte)
Crear D1 en la UE (el bucket de R2 lo crea el autor en el panel, guía 1.4), rellenar los vacíos, `npm run subir` cada día hasta completar, `npm run publicar`, medir la CPU con
`wrangler tail`, probar en el móvil del autor (instalada, Google, enlace por email, borrar, avisos).

## 4. Revisión final (2026-11-30) y lo que cambió

Un solo revisor sobre toda la rama encontró 18 cosas; todas arregladas, con su prueba:
- **Crítico:** la sentencia que quema la cola del reto diario leía ~25 millones de filas con el catálogo entero (una
  subconsulta por fila); ahora calcula el tope una vez por activo (`UPDATE … FROM`). Prueba: 814.535 → < 60.000 filas con 4.000 setups.
- **Subida:** el apunte guarda base, bucket y lotes y se niega si cambian; R2 se repasa siempre (también con la subida
  completa, para `--verificar`); `publicar` mira el catálogo en la base de producción, no en el apunte; 5 escrituras por
  setup (la clave primaria tiene su índice), medido en el simulador; `--presupuesto` de 1 a 95.000; el día nuevo empieza
  a las 00:10 UTC; el apunte se escribe sin quedar roto si se corta; la reserva se prueba por la API REST de mentira.
- **Borrado:** el servidor exige `auth_time` reciente; la app mide con el reloj del dispositivo; en otro navegador del
  mismo dispositivo (iPhone) el enlace pide el email; recargar ya no reabre BORRAR; error propio si falla la ventana.
- **Publicar:** se niega con `app/.env.local`, `.env.production.local` o `VITE_*` en el entorno y comprueba que la app
  compilada lleva los valores de Firebase y Turnstile; comprueba que los secretos llegaron (`/api/push/clave`); R2 sin
  firma tiene que dar 400/401/403 (un 404 no prueba nada); VAPID de ejemplo no vale; sin registro de cada petición
  (`invocation_logs: false`: la del enlace del email lleva un código de acceso).
- **Para la beta (hito 12):** Firebase Spark manda solo 5 correos con enlace al día en todo el proyecto.
