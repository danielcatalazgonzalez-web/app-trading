# Hito 3b: guía para crear las cuentas

Tiempo: 30–45 minutos. Necesitas una cuenta de Google y una tarjeta (Cloudflare la pide para activar el almacenamiento de archivos, R2; con este uso no cobra).

**Regla de oro: nunca pegues en el chat** contraseñas, códigos de recuperación, la clave de API de Cloudflare ni la clave secreta de Turnstile. Esas tres claves van en el fichero `api/.env.publicar`, que ya está creado con valores de ejemplo y que git nunca sube. Ábrelo con:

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
2. Pon la tarjeta. El plan es de pago por uso con **10 GB gratis al mes**; la app usa unos 2 GB.
3. No crees ningún bucket: lo creo yo desde el ordenador.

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
   - **Account Settings** → **Read**
4. **Account Resources:** **Include** → tu cuenta.
5. Lo demás, vacío. **Continue to summary** → **Create Token**.
6. El token solo se enseña una vez: cópialo y pégalo en `api/.env.publicar` (línea `CLOUDFLARE_API_TOKEN`). Guarda el fichero.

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
   - **Correo electrónico/contraseña** → activa **solo** «**Vínculo de correo electrónico (acceso sin contraseña)**» y deja desactivado «Correo electrónico/contraseña» → **Guardar** (registro con un enlace por email; la app nunca usa contraseñas).
3. Pestaña **Plantillas** → arriba, el idioma de las plantillas: **Español**. Así el correo con el enlace llega en español.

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

---

## 3. Al terminar, pégame en el chat

- el subdominio (`<algo>.workers.dev`);
- la **Site Key** de Turnstile;
- `apiKey`, `authDomain`, `projectId` y `appId` de Firebase;
- y dime que `api/.env.publicar` ya tiene los tres valores rellenos (sin pegarlos).

Con eso escribo el plan del 3b, preparo la configuración de producción, subo los setups y publico. La clave secreta de Turnstile la mando yo a Cloudflare directamente desde el fichero, sin que aparezca en ningún sitio.
