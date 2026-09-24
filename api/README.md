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
