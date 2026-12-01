# Hito 3b: guía para crear las cuentas

Tiempo: 30–45 minutos. Necesitas una cuenta de Google y una tarjeta (Cloudflare la pide para activar el almacenamiento de archivos, R2; con este uso no cobra).

**Regla de oro: nunca pegues en el chat** contraseñas, códigos de recuperación, la clave de API de Cloudflare, las dos claves de R2 ni la clave secreta de Turnstile. Esas claves van en el fichero `api/.env.publicar`, que ya está creado con valores de ejemplo y que git nunca sube. Ábrelo con:

```powershell
notepad api\.env.publicar
```

Lo que sí es público, y me lo puedes pegar en el chat, está marcado con **📋 Para Claude**.

Los menús de Cloudflare y Firebase cambian a veces de nombre. Si algo no aparece como aquí, mándame una captura.

---

## 1. Cloudflare

### 1.1 Crear la cuenta
1. Entra en https://dash.cloudflare.com/sign-up y regístrate con tu email y una contraseña larga y única.
2. Confirma el email que te llega.

### 1.2 Verificación en dos pasos
1. Arriba a la derecha, icono de tu perfil → **My Profile** → **Authentication**.
2. **Two-Factor Authentication** → activa la **app de autenticación** (Google Authenticator, Microsoft Authenticator o similar) y escanea el código.
3. Guarda los **códigos de recuperación** fuera del ordenador (papel o gestor de contraseñas).

### 1.3 Subdominio gratuito y «Account ID»
1. En el menú de la izquierda, **Workers & Pages** (puede aparecer dentro de **Compute**).
2. Te pedirá elegir tu subdominio: `<algo>.workers.dev`. Como el nombre de la app aún no está decidido, elige algo neutro y corto (por ejemplo, tu nombre o tus iniciales). La app quedará en **`https://app.<algo>.workers.dev`**.
3. En esa misma página, en la columna derecha, copia el **Account ID** y pégalo en `api/.env.publicar` (línea `CLOUDFLARE_ACCOUNT_ID`).

**📋 Para Claude:** el subdominio que has elegido.

### 1.4 Activar R2 (almacén de los setups)
1. Menú izquierdo → **R2 Object Storage** → **Purchase R2 Plan** (o «Activate R2»).
2. Pon la tarjeta. El plan es de pago por uso con **10 GB gratis al mes**; la app usa unos 4,6 GB.
3. **Create bucket** (crear bucket):
   - **Bucket name:** `setups-entrenamiento` (exacto, la app lo busca con ese nombre).
   - **Location:** **Specify jurisdiction** → **European Union (EU)**. Así los ficheros se quedan en la UE (decisión del 2026-11-29).
   - Lo demás, como venga (clase *Standard*). **Create bucket**.
4. Dentro del bucket, pestaña **Settings**: comprueba que **Public access** (o «R2.dev subdomain») está **desactivado**. Viene así; no lo actives nunca.

### 1.5 Avisos de gasto
1. Menú izquierdo → **Manage Account** → **Billing** (o **Notifications**).
2. Crea una notificación de **Usage Based Billing** (facturación por uso) con el umbral más bajo que permita (1 $ o similar), para que te avise por email si algo empezara a costar.

### 1.6 Turnstile (la comprobación antirrobots)
1. Menú izquierdo → **Turnstile** → **Add widget**.
2. **Widget name:** `app`.
3. **Hostname:** `app.<algo>.workers.dev` (con tu subdominio del paso 1.3).
4. **Widget Mode:** **Managed**. Lo demás, como venga.
5. Al crearlo verás dos claves:
   - **Site Key** (pública) → **📋 Para Claude.**
   - **Secret Key** (secreta) → pégala en `api/.env.publicar` (línea `TURNSTILE_SECRETO`). **Nunca en el chat.**

### 1.7 Clave de API con permisos mínimos
1. Perfil → **My Profile** → **API Tokens** → **Create Token** → **Create Custom Token** (abajo del todo).
2. **Token name:** `publicar-app`.
3. **Permissions** (añade una fila por permiso, todas de tipo **Account**):
   - **Workers Scripts** → **Edit**
   - **D1** → **Edit**
   - **Workers R2 Storage** → **Edit**
   - **Workers Tail** → **Read** (para medir el tiempo de CPU de cada petición tras publicar)
   - **Account Settings** → **Read**
4. **Account Resources:** **Include** → tu cuenta.
5. Lo demás, vacío. **Continue to summary** → **Create Token**.
6. El token solo se enseña una vez: cópialo y pégalo en `api/.env.publicar` (línea `CLOUDFLARE_API_TOKEN`). Guarda el fichero.

### 1.8 Token de R2 solo para el bucket (para subir los setups)
Los ~264.000 ficheros de los setups se suben por la entrada de R2 compatible con S3, que es mucho más rápida que
`wrangler` y no gasta peticiones del Worker. Necesita su propio token, limitado al bucket del paso 1.4.
1. Menú izquierdo → **R2 Object Storage** → **Manage API tokens** (a la derecha, «Administrar tokens de API») →
   **Create Account API token** (o «Create API token»).
2. **Token name:** `subir-setups`.
3. **Permissions:** **Object Read & Write**.
4. **Specify bucket(s):** **Apply to specific buckets only** → `setups-entrenamiento`. Si te pide jurisdicción, **EU**.
5. **TTL:** puedes dejarlo sin caducidad o ponerle un mes (la subida dura una semana). **Create API Token**.
6. Verás varias claves; solo se enseñan una vez. Copia estas dos en `api/.env.publicar`:
   - **Access Key ID** → línea `R2_CLAVE_ID`;
   - **Secret Access Key** → línea `R2_CLAVE_SECRETA`.

   Las demás (el token y las direcciones) no hacen falta. **Nunca en el chat.**

---

## 2. Google y Firebase

### 2.1 Verificación en dos pasos en Google
Si no la tienes ya: https://myaccount.google.com/security → **Verificación en dos pasos** → actívala.

### 2.2 Crear el proyecto
1. Entra en https://console.firebase.google.com → **Crear un proyecto**.
2. Nombre: por ejemplo `entrenamiento-trading`. Debajo verás el **ID del proyecto**.
3. **Google Analytics: desactívalo** (no hace falta y así no se recogen datos).
4. El plan es **Spark** (gratuito, sin tarjeta): no cambies nada.

### 2.3 Métodos de acceso: anónimo, Google y enlace por email
1. Menú izquierdo → **Compilación** (Build) → **Authentication** → **Comenzar**.
2. Pestaña **Método de acceso**. Activa estos tres y ninguno más:
   - **Anónimo** → **Habilitar** → **Guardar** (el invitado).
   - **Google** → **Habilitar**, elige tu email de asistencia → **Guardar** (registro con Google).
   - **Correo electrónico/contraseña** → activa «**Vínculo de correo electrónico (acceso sin contraseña)**» → **Guardar** (registro con un enlace por email; la app nunca usa contraseñas). Firebase no deja activar el enlace sin dejar activada también la contraseña (comprobado el 2026-12-01). Por eso el servidor trata como invitada cualquier cuenta sin Google y sin el email verificado (`api/src/auth.ts`).
3. Pestaña **Plantillas** → arriba, el idioma de las plantillas: **Español**. Así el correo con el enlace llega en español.

> **Ojo con el plan gratuito (Spark):** Firebase solo manda **5 correos con enlace al día** en todo el proyecto (registros
> y borrados por email, de todos los usuarios juntos); con tarjeta (plan Blaze), 25.000. Para probar tú en el 3b basta.
> Antes de la beta (hito 12) hay que decidir: poner tarjeta en Firebase o dejar solo Google.
> ([límites de Firebase Authentication](https://firebase.google.com/docs/auth/limits))

### 2.4 Protección y dominio autorizado
1. En **Authentication** → pestaña **Configuración**:
   - **Protección contra la enumeración de correos electrónicos**: comprueba que está **habilitada** (en los proyectos nuevos suele venir así).
   - **Dominios autorizados** → **Añadir dominio** → `app.<algo>.workers.dev`.

### 2.5 Registrar la app web
1. Engranaje ⚙️ (arriba a la izquierda) → **Configuración del proyecto** → **General** → **Tus apps** → icono **`</>`** (Web).
2. Apodo: `app`. **No** marques Firebase Hosting. **Registrar app**.
3. Verás un bloque `firebaseConfig`. Estos cuatro valores son públicos (van dentro de la app que descarga cualquiera):
   - `apiKey`, `authDomain`, `projectId`, `appId` → **📋 Para Claude.**

### 2.6 Limitar la clave web a tu dirección
1. Abre https://console.cloud.google.com/apis/credentials y, arriba, elige tu proyecto.
2. En **Claves de API**, abre la que se llama **Browser key (auto created by Firebase)**.
3. **Restricciones de aplicaciones** → **Sitios web** → **Añadir** → `https://app.<algo>.workers.dev/*`.
4. **Guardar**. (Las restricciones de API que ya trae, déjalas como están.)

### 2.7 Deja apagada la limpieza de invitados de Firebase
Firebase puede borrar solo las cuentas anónimas, y por lo que se sabe lo hace a los 30 días de crearlas aunque se sigan usando. La app ya borra a los invitados tras 90 días sin actividad, así que la de Firebase tiene que quedarse apagada.
1. En **Authentication** → pestaña **Configuración**, busca la limpieza automática de cuentas anónimas («Automatic clean-up»), si aparece.
2. Comprueba que está **desactivada**. → **📋 Para Claude:** dime si lo estaba.

---

## 3. Analítica y textos legales (del hito 11)

La app ya lo tiene todo construido y apagado. Para publicar la primera versión basta con los textos legales.

### 3.1 Cloudflare Web Analytics (sin cookies)
1. Cloudflare → **Analytics & Logs** → **Web Analytics** → **Add a site** → tu dirección `app.<algo>.workers.dev`.
2. Elige la instalación manual con el fragmento de JavaScript y copia solo el **token** del fragmento (es público: va dentro de la app) → **📋 Para Claude.** Yo lo pongo en `VITE_CF_ANALYTICS`.

### 3.2 Sin píxeles de Meta ni TikTok
La app ya no tiene píxeles (auditoría del 2026-11-04, §3.1.1; decisión tuya): corrían en el mismo origen que la app y, si su
CDN se veía comprometido, podían leer la sesión de Firebase. Sin ellos no hay aviso de cookies. Si un día quieres medir
anuncios, lo seguro es la API de conversiones de cada uno desde el servidor, no sus scripts en la app.

Una cosa más: el servidor apunta la IP de las peticiones que rechaza y parecen un ataque (no la de la primera visita ni la
de las reglas del juego). Si activamos los registros de Cloudflare (Workers Logs), quedan unos días; la página de
privacidad ya lo dice.

### 3.3 Los huecos de los textos legales
Están todos en `app/src/legal/huecos.ts`: titular, NIF, domicilio, email de contacto, nombre de la app, dominio, fecha de la última actualización, dónde guarda Cloudflare la base de datos, las transferencias fuera de la UE, los días de las copias de seguridad (según el plan) y el tribunal. Estos datos salen publicados en el aviso legal, así que me los puedes pegar en el chat.

Cuando estén, `npm run huecos-legales -w @app/app` tiene que decir que no queda ninguno. `npm run publicar` se niega a publicar mientras quede alguno. El nombre de la app lo eliges tú; dónde guarda Cloudflare los datos (la UE) y las transferencias los relleno yo al crear la base de datos.

---

## 4. Al terminar, pégame en el chat

- el subdominio (`<algo>.workers.dev`);
- la **Site Key** de Turnstile;
- `apiKey`, `authDomain`, `projectId` y `appId` de Firebase;
- si la limpieza de invitados de Firebase estaba apagada (2.7);
- los datos de los textos legales (3.3) y, si ya lo tienes, el token de Web Analytics;
- y dime que `api/.env.publicar` ya tiene los cinco valores rellenos (token de API, Account ID, Turnstile y las dos claves de R2), sin pegarlos.

Haz tú también una copia de `fabrica/datos/secreto-ids.txt` fuera del ordenador (un USB o tu gestor de contraseñas): es la clave con la que la fábrica hace los ids de los setups, y sin ella no se puede regenerar el catálogo con los mismos ids.

---

## 5. Lo que hago yo después (cada paso, con tu sí)

1. Crear la base de datos en la UE (`wrangler d1 create entrenamiento --jurisdiction eu`) y rellenar los vacíos de
   `api/wrangler.produccion.jsonc` y `app/.env.production` (todo público; van en git).
2. **`npm run subir -w @app/api`, una vez al día durante unos 8 días.** El plan gratuito de D1 deja escribir 100.000
   filas al día y el catálogo son unas 660.000 (131.937 setups, cada uno con su fila, su clave y 3 índices). El primer día sube
   además los ficheros a R2 (una o dos horas). El comando se para solo antes de pasarse y dice a qué hora seguir; si se
   corta, se vuelve a lanzar y sigue donde iba.
3. **`npm run publicar -w @app/api`**: se niega si falta algo (claves, huecos legales, valores o el catálogo entero),
   compila la app, migra la base, publica, manda los secretos (Turnstile y las claves de los avisos, que genera y guarda
   en `api/.env.publicar`) y hace las comprobaciones desde fuera (cabeceras, R2 cerrado, sin `/api/dev/token`).
   `npm run publicar -w @app/api -- --comprobar` hace lo mismo sin tocar la nube.
4. Medir la CPU con `wrangler tail` (10 ms por petición en el plan gratuito).
5. **Tú, en el móvil:** abrir `https://app.<algo>.workers.dev`, instalarla en la pantalla de inicio, registrarte con
   Google y con un enlace por email, activar un aviso y borrar una cuenta de prueba (con Google pide la ventana otra vez;
   con email, un enlace nuevo que abres en el mismo móvil). En iPhone, con la app instalada, el correo abre el enlace en
   Safari, que guarda sus datos aparte: allí te pide el email y terminas de borrar en Safari.
