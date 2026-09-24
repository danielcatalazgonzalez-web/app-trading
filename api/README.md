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

La app y la API comparten dirección: todo lo de la API va bajo `/api/`. Los errores responden `{"error": "mensaje", "codigo": "…"}`; la app decide por el código (`peticion`, `token`, `sin_alta`, `turnstile`, `limite_descargas`, `no_encontrado`, `respondido`, `sin_setups`, `limite_ritmo`, `limite_sesiones`, `limite_minuto`, `limite_dia`, `interno`, `acceso_caido`).

| Ruta | Qué hace |
|---|---|
| `POST /api/alta` `{turnstile}` | Da de alta la cuenta tras pasar Turnstile (una vez por cuenta). Sin alta, el resto de rutas responde 403 `sin_alta` |
| `GET /api/yo` | Usuario del token (`{id, anonimo}`) |
| `POST /api/sesiones` | Crea una sesión de entrenamiento con filtros |
| `GET /api/sesiones/:sesion/setups/:setup/antes` | Gráficos del setup (solo de la sesión propia) |
| `POST /api/respuestas` | Guarda la respuesta y devuelve el resultado |

**Secretos:** en producción, `TURNSTILE_SECRETO` (se guarda con `wrangler secret put TURNSTILE_SECRETO`, nunca en el código).

## Arranque local con la app (sin cuentas)

    npm run dev:local -w @app/api   # API + app compilada (app/dist-local) en http://localhost:8787

Usa `wrangler.local.jsonc`, cuya entrada `src/indice-local.ts` añade un «Google de mentira» (`POST /api/dev/token`) y un Turnstile que acepta el token `local`. **Solo existe en local:** producción usa `wrangler.jsonc` y `src/indice.ts`, y una prueba comprueba que ahí `/api/dev/token` no existe. Escucha también en la red de casa (`--ip 0.0.0.0`) para probar desde el móvil en `http://<ip-del-pc>:8787`.

## Resumen del catálogo

    npm run resumen -w @app/api   # escribe app/public/catalogo-resumen.json desde fabrica/salida

Hay que repetirlo cada vez que cambie la salida de la fábrica.
