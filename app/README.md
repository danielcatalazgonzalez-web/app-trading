# App «¿Le ganas al azar?»

PWA en React. En producción se sirve desde el mismo Worker que la API (`/` la app, `/api/…` la API).

## Probarla en tu ordenador (sin cuentas)

    npm run build:local -w @app/app    # compila en modo simulado (con el «Google de mentira»)
    npm run dev:local -w @app/api      # sirve app + API en http://localhost:8787

Abre http://localhost:8787. Para desarrollar con recarga al instante: `npm run dev -w @app/app` (http://localhost:5173) con `dev:local` arrancado aparte.

**En el móvil, por la wifi de casa:** con `dev:local` arrancado, abre `http://<ip-del-ordenador>:8787` (la IP sale con `ipconfig`). Todo funciona salvo instalarla como app, que necesita la dirección segura de la publicación (3b). Si Windows pregunta por el cortafuegos, permite redes privadas.

## Invitado, registro y fusión en local

Con el «Google de mentira» todo se prueba sin cuentas reales:
- **Invitado:** la primera vez sale la bienvenida; «Entrar sin cuenta →» da 15 setups de prueba.
- **Registrarse:** «Crea tu cuenta gratis» → casilla de edad → «Continuar con Google» (usa `google@prueba.local`, o el email que pongas en `localStorage["acceso-local-google"]`) o «Continuar con email» (se completa al instante, sin correo).
- **Fusión:** regístrate con un email en un navegador; en otro (o en una ventana privada) juega como invitado y después entra con el mismo email: lo jugado se suma a la cuenta.
- **Borrar la cuenta:** Perfil → «Borrar mi cuenta» → escribe BORRAR.

## Pruebas

    npm test -w @app/app          # lógica y componentes
    npm run e2e -w @app/app       # navegador real, móvil y ordenador (arranca solo el Worker local)
    npm run capturas -w @app/app  # capturas de cada pantalla en docs/capturas/hito-3/ y hito-5/

## Comparar un setup con TradingView

El id del setup aparece en el pie del ejercicio. En la fábrica:

    uv run fabrica auditar --id <id>

## Modos

- `simulado` (`.env.simulado`): «Google de mentira» y Turnstile falso. Solo local.
- producción (`vite build`): Firebase Auth y Turnstile reales (se configuran en la publicación, 3b).
- **Nunca crear `.env.local`:** Vite lo carga en todos los modos, también en producción.
