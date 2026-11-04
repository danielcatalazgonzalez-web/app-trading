# Hito 11: cookies, píxeles, medición y textos legales

- **Fecha:** 2026-11-03
- **Estado:** aprobado por el autor el 2026-11-03 (rama `hito-11`)
- **Parte de:** `2026-09-21-fase-1-app-entrenamiento-design.md` (§4.15, §4.16, §4.17, §9, §13 y el hito 11 de §16). Donde choquen, manda este documento.

## 1. Para qué

Dejar la app gratuita lista para abrirla al público, pero sin abrirla. Este hito construye lo que pide la ley y lo necesario para medir y, más adelante, anunciarse. Todo se prueba en local. En el 3b (publicación) se activa con los identificadores reales y los datos del titular.

En palabras del autor: «dejarla perfecta ya para abrirla», «pero no abrirla todavía».

## 2. Objetivos, no objetivos y lo que lo estropearía

**Objetivos**

- Un aviso de cookies con «Aceptar» y «Rechazar» al mismo nivel. Los píxeles de Meta y TikTok se cargan solo si se acepta, y la elección se puede cambiar cuando se quiera.
- Cloudflare Web Analytics, que no usa cookies, preparado para activarse.
- Medición propia de primera apertura, primer ejercicio, reto diario completado y registro, con la retención a 1 y a 7 días. Las cifras de días ya cerrados no cambian después. Se consultan con un comando.
- Textos legales completos en forma de plantilla: aviso legal, privacidad, cookies, condiciones de uso y bases de las competiciones. Lo que falta va en huecos visibles.
- Los invitados se borran tras 90 días sin actividad (hasta ahora, 30).
- Al crear la cuenta se enlazan las condiciones de uso y la privacidad.

**No objetivos**

- Publicar la app (hito 3b).
- La lista de espera Pro y la pantalla Pro: el autor quiere terminar antes la app gratuita (§3).
- Cambiar la bienvenida: para usar la app hay que elegir entre cuenta e invitado (decisión del autor).
- Una pantalla de métricas dentro de la app (decisión del autor).
- La revisión de los textos por un abogado o una gestoría: antes de empezar a cobrar (fase 2).
- Anuncios.

**Lo que lo estropearía**

- Un píxel que se cargue sin consentimiento, o que siga cargado después de rechazar.
- Que rechazar cueste más que aceptar, o un aviso que tape la barra de decisión de un ejercicio.
- Una retención que mejora sola con el tiempo. Pasaría si las cifras se calculan con datos que se borran: los invitados que se borran son justo los que no volvieron (§5).
- Un texto legal que prometa algo que la app no hace, o que la app se publique con huecos sin rellenar.
- Pedir permiso para cookies cuando no se va a cargar nada.

## 3. Decisiones

| Fecha | Decisión | Quién | Por qué |
|---|---|---|---|
| 2026-11-03 | **Se deja listo para abrir, pero no se publica.** Todo se prueba en local; se activa en el 3b. | Autor | La app se termina entera antes de publicar (orden de §16 de la fase 1). |
| 2026-11-03 | **La bienvenida se queda como está:** para usar la app hay que crear la cuenta o entrar como invitado. Desaparece «el reto de hoy como demo» de §4.17 de la fase 1. | Autor | «Así quiero que sea». El invitado ya juega el reto diario desde Inicio, y ese reto no gasta sus 20 setups de prueba. |
| 2026-11-03 | **Cookies y píxeles se construyen enteros**, apagados mientras no haya identificadores: sin identificadores no se carga nada ni sale el aviso. | Autor (construirlo); Claude (apagado sin identificadores) | «Construir para que todo vaya bien». Hoy la app no usa nada que necesite permiso (§4), así que el aviso solo tiene sentido con los píxeles. |
| 2026-11-03 | **Textos legales ahora, como plantilla** con lo que ya se sabe; los huecos se rellenan al terminar la app al 100 %. | Autor | «Escribe como la plantilla con lo que ya tengamos». |
| 2026-11-03 | **Invitados: 90 días sin actividad** antes de borrarse, en lugar de 30. | Autor | «30 días es muy poco». |
| 2026-11-03 | **La lista de espera Pro sale del hito 11.** Vuelve cuando esté terminada la app gratuita. | Autor | «Primero vamos a terminar la app sin la versión Pro». |
| 2026-11-03 | **Las cifras de medición se ven con un comando** que ejecuta Claude, sin pantalla en la app. | Autor (a propuesta de Claude) | No añade una pantalla que haya que proteger. |
| 2026-11-03 | **Medición con eventos y cierre diario** (opción C de §5). | Autor | Es la única en la que la retención no se infla sola. |
| 2026-11-03 | **El aviso de cookies lo hacemos nosotros**, con el diseño de la app. | Claude | Los gestores de cookies de otras empresas cuestan dinero o cargan su propio script, que también necesita permiso. |
| 2026-11-03 | **Los identificadores (Meta, TikTok, Web Analytics) van en la configuración de la build.** | Claude | Activarlos en el 3b es solo cuestión de configuración. |
| 2026-11-03 | **Los días de la medición son días UTC.** | Claude | Es lo que ya usa la base de datos. Para un público español, el día cambia a la 1:00 o las 2:00, lo que no altera las cifras. |

## 4. Restricciones

- **Lo que la app guarda hoy en el navegador es técnico y no necesita consentimiento** (art. 22.2 de la LSSI): la sesión de Firebase (IndexedDB), las preferencias, la bienvenida vista y la cuenta preparada (`localStorage`), la caché del service worker y la verificación anti-bots (Turnstile). Lo único que necesita permiso son los píxeles.
- **La política de seguridad (CSP) es fija**, en `app/public/_headers`. Hay que añadir los dominios de Meta, TikTok y Cloudflare Web Analytics. Que estén permitidos no los carga: solo los carga la app, y solo tras aceptar (Web Analytics, sin permiso, porque no usa cookies).
- **D1 admite unas 50 consultas por ejecución**, y cada sentencia de un lote cuenta como una. El cierre diario es un paso más del mantenimiento de la tarea programada, que en cada pasada hace solo el primer paso con trabajo (`api/src/avisos.ts`).
- **El email no está en D1:** lo guarda Firebase. **La IP no se guarda:** solo se usa para Turnstile y para los límites de ritmo de Cloudflare.
- **La cuenta de invitado se crea al abrir la app por primera vez,** antes de la bienvenida: la primera llamada a `GET /api/yo` provoca el alta (`app/src/cuenta/Cuenta.tsx`, `api/src/alta.ts`). Al registrarse, la misma cuenta pasa de invitado a registrada (`api/src/auth.ts`, cuando `anonimo` cambia de 1 a 0). Si se entra en una cuenta que ya existía, el invitado se fusiona con ella y se borra (`fusionar`, `api/src/cuenta.ts`).
- **Borrar una cuenta o un invitado** pasa por `sentenciasBorrarUsuarios` (`api/src/cuenta.ts`). Todo lo nuevo que lleve usuario tiene que borrarse ahí.

## 5. Enfoques

**Medición** (decidido por el autor):

1. **Sacar las cifras de lo que ya hay en la base de datos.** No sirve. No se apunta cuándo se registra alguien, y los invitados que se borran son justo los que no volvieron: al desaparecer, la retención sale mejor de lo que es.
2. **Una tabla de eventos que se consulta con el comando.** Tiene el mismo sesgo: los eventos de una cuenta tienen que borrarse con ella, y las semanas antiguas mejoran solas.
3. **Eventos más un cierre diario. Elegido.** Cuando ha pasado la semana de un día, la tarea programada guarda las cifras de ese día solo como números, sin usuario. Esas cifras ya no cambian. Los eventos con usuario se borran a los 30 días.

**Aviso de cookies** (decisión de Claude): un componente propio, frente a un gestor de cookies de otra empresa. El gestor externo costaría dinero o cargaría su propio script.

## 6. Cookies y píxeles

### 6.1 Qué se carga y cuándo

- **Configuración** (variables de la build de Vite; los nombres los fija el plan): el identificador del píxel de Meta, el del píxel de TikTok y el token de Cloudflare Web Analytics. En local se prueba con valores falsos.
- **Sin ningún píxel configurado** (como ahora) no hay aviso, y la página de cookies dice que la app no usa ninguna cookie que necesite permiso.
- **Con al menos un píxel configurado,** el aviso sale en la primera visita y en cualquier pantalla (la bienvenida, un enlace de duelo…) hasta que se elige. No bloquea la app: mientras no se elija, no se carga nada.
- **Aceptar** carga los píxeles configurados. Se envía una visita de página al cargar y en cada cambio de pantalla, y «registro completado» (`CompleteRegistration`) al crear la cuenta. No se envía el email ni ningún dato de la cuenta: nada de «coincidencia avanzada».
- **Rechazar** no carga nada.
- **Cambiar la elección:** en Ajustes hay una fila «Cookies» que abre el mismo aviso con la elección actual. Lo mismo se puede hacer desde la página de cookies. Si se pasa de aceptar a rechazar, la app borra las cookies de los píxeles que pueda borrar (las suyas, como `_fbp` o `_ttp`) y recarga la página, porque los scripts ya cargados no se pueden quitar de otra forma.
- **Dónde se guarda la elección:** en el navegador (`localStorage`), con la decisión, la fecha y una versión. Se vuelve a preguntar si cambia la lista de píxeles o si pasan 12 meses (decisión de Claude; la AEPD acepta hasta 24). Si el navegador no deja guardar, se pregunta en cada visita y, mientras tanto, cuenta como rechazo.
- **Web Analytics** se carga siempre que haya token, sin preguntar, porque no usa cookies. Las páginas de privacidad y de cookies lo explican.

### 6.2 El aviso

- Una tarjeta abajo, con el diseño de la app (claro y oscuro), un texto de dos líneas, «Aceptar» y «Rechazar» con el mismo tamaño y el mismo estilo, y un enlace «Más información» a la página de cookies.
- No tapa la barra de decisión de un ejercicio ni la barra de navegación. En las pantallas con barra propia abajo, se coloca encima de ella. Se comprueba con capturas a 393×852 y en ordenador.
- Es accesible: es una región con nombre, no roba el foco y se usa con el teclado.

### 6.3 La política de seguridad (CSP)

Se añaden a `app/public/_headers` los dominios mínimos que piden Meta, TikTok y Cloudflare Web Analytics para su script y sus envíos (`script-src`, `connect-src` e `img-src`). La lista exacta se saca de su documentación y se comprueba con las pruebas de §11.

## 7. Medición

### 7.1 Eventos

Una tabla `eventos`: usuario, tipo, día (UTC) y momento. Cada evento se apunta en la misma petición en que ocurre, junto con lo que ya se escribe cuando se pueda. Si apuntarlo falla, la petición del usuario no falla.

| Tipo | Cuándo | Cuántos |
|---|---|---|
| `apertura` | Alta de la cuenta (`darDeAlta`, respuesta 201): la primera vez que se abre la app en ese navegador | Uno por usuario |
| `visita` | Cada `GET /api/yo`, que la app hace siempre al abrirse | Uno por usuario y día |
| `primer_ejercicio` | La primera respuesta, en cualquier modo (entrenar, examen, reto diario, fondeo, torneo, duelo) | Uno por usuario |
| `reto_diario` | La 5.ª respuesta de un reto diario | Uno por usuario y día |
| `registro` | Cuando una cuenta deja de ser invitado (o se da de alta ya registrada) | Uno por usuario |

- **Fusión:** quien entra en una cuenta que ya tenía es una persona que ya existía, así que la `apertura` de su invitado se descarta. Sus visitas pasan a la cuenta, sin repetir día. Nadie cuenta dos veces. Ojo: `fusionar` borra al invitado con su propia sentencia y no pasa por `sentenciasBorrarUsuarios`, así que sus eventos se tratan ahí.
- **Borrado:** los eventos de una cuenta o de un invitado se borran con ella (`sentenciasBorrarUsuarios`).
- **Dónde apuntarlos** lo decide el plan. Las respuestas entran por varios caminos (entrenar, examen, reto diario, fondeo, torneo, duelo), así que para `primer_ejercicio` y `reto_diario` conviene un único punto. Por ejemplo, un disparador (trigger) de SQLite sobre `respuestas` y `diarios_jugados`, que D1 admite y que no gasta una consulta más por petición.
- **Píxeles:** sus eventos van aparte (§6.1) y solo existen si se ha aceptado.

### 7.2 Cierre diario

Una tabla `metricas_dia` sin usuario, con una fila por día:

- **nuevos:** aperturas de ese día;
- **jugaron:** de esos nuevos, cuántos hicieron su primer ejercicio en sus primeros 7 días;
- **se registraron:** de esos nuevos, cuántos se registraron en sus primeros 7 días;
- **registros, retos completados y activos:** totales de ese día (los activos son las visitas);
- **vuelven el día 1 y el día 7:** de los nuevos de ese día, cuántos tienen una visita al día siguiente y cuántos el séptimo día. Es la retención clásica «día N».

La fila de un día se escribe cuando empieza su octavo día, con toda su semana ya cerrada, y después no se toca. En el mismo paso se borran los eventos de más de 30 días.

Es un paso más del mantenimiento. Tiene trabajo si hay un día cerrado sin fila o eventos de más de 30 días, y en cada pasada cierra como mucho un día. Si se acumulan varios días (por ejemplo, en el primer despliegue), se ponen al día a razón de uno cada 15 minutos. Tiene que caber en el límite de consultas de §4.

Sesgo que queda: alguien que borra su cuenta en los 8 días anteriores al cierre no cuenta. Es un caso raro y no infla la retención de forma sistemática. Los invitados no se borran hasta los 90 días.

### 7.3 El comando

`npm run metricas -w @app/api` lee la base local, y con una opción, la de producción (tras el 3b). Muestra:

- los últimos 30 días cerrados, uno por fila, con nuevos, % que jugaron, % que se registraron, retos, activos y retención a 1 y 7 días;
- las medias de 7 y de 30 días;
- los últimos 8 días, todavía abiertos, calculados con los eventos y marcados como provisionales;
- la señal de §15 de la fase 1 (retención a 7 días del 20 % o más), resaltada.

Para probarlo en local hace falta una semilla con eventos de varias semanas (un script nuevo o una ampliación de los de `api/scripts`).

## 8. Textos legales

### 8.1 Páginas

`/legal` pasa a ser un índice con cinco páginas nuevas y lo que ya tiene (descargo, gráficos, fuentes y librerías):

- Aviso legal;
- Privacidad;
- Cookies;
- Condiciones de uso;
- Bases de las competiciones.

Cada una tiene su ruta (los nombres los fija el plan). Se pueden leer sin haber elegido entre cuenta e invitado, desde la bienvenida y desde el panel de registro.

### 8.2 Huecos

- Todos los huecos se definen en un único sitio: titular, NIF, domicilio, email de contacto, nombre de la app, dominio, fecha de la última actualización y cualquier dato que haya que comprobar antes de publicar (por ejemplo, dónde guarda Cloudflare la base de datos). Rellenarlos es tocar solo ese sitio.
- En la página se ven resaltados, como `[NIF]`, para que nadie los pase por alto.
- Este hito incluye un comprobante (un script o una prueba; lo decide el plan) que lista los huecos que quedan. Conectarlo a la publicación, para que se niegue a publicar si queda alguno, es tarea del 3b y se anota en su guía.

### 8.3 Contenido

Las fuentes son la app real y los documentos de diseño. Donde un documento y el código no coincidan, manda el código, y se avisa.

- **Aviso legal (art. 10 de la LSSI):** titular, NIF, domicilio, email, nombre y dominio; para qué sirve la app (formación con datos históricos); propiedad intelectual y atribuciones; ley española.
- **Privacidad (RGPD):**
  - quién es el responsable (huecos);
  - qué datos se guardan: id de la cuenta; email, solo en Firebase y solo si te registras; apodo; preferencias; actividad (sesiones, respuestas, retos, puntuación, medallas, duelos); suscripción a las notificaciones; eventos de uso, 30 días con usuario y después solo como cifras sin nombre. La IP no se guarda;
  - para qué y con qué base legal: dar el servicio (condiciones de uso); seguridad y límites contra robots (interés legítimo); medición propia (interés legítimo); píxeles (consentimiento); notificaciones (permiso del navegador);
  - **apodos públicos y clasificaciones:** qué ven los demás (apodo, rango, medallas y, con cuenta pública, la gráfica, los aciertos del mes, los retos de fondeo y el reto diario; nunca el email ni las sesiones), «Ocultarme de los rankings», «Cuenta borrada» en las clasificaciones ya cerradas, y el apodo de una cuenta borrada, que queda reservado 30 días;
  - cuánto tiempo: la cuenta, hasta que la borras; **el invitado, hasta 90 días sin actividad**, y antes si lo pide por email (no puede borrarse desde la app); los eventos con usuario, 30 días; las copias de seguridad, 30 días (llegan en el hito 12);
  - quién más trata datos: Cloudflare (alojamiento, base de datos, Turnstile y Web Analytics), Google Firebase (cuentas y notificaciones), Meta y TikTok (solo si se acepta) y Sentry (desde el hito 12). Las transferencias fuera de la UE y sus garantías van con huecos para comprobar;
  - derechos: acceso, rectificación, supresión («Borrar mi cuenta» lo borra todo al momento), oposición, limitación y portabilidad; cómo pedirlos y reclamar ante la AEPD;
  - solo para mayores de 18 años.
- **Cookies:** qué se guarda en el navegador sin pedir permiso y para qué (la lista de §4); Web Analytics, que no usa cookies; los píxeles de Meta y TikTok, sus cookies y su duración (con huecos para comprobar); cómo cambiar la elección.
- **Condiciones de uso:**
  - la app es formación y no asesoramiento, con el descargo;
  - solo mayores de 18 años;
  - invitado y cuenta, y qué incluye cada uno;
  - uso aceptable: nada de robots ni de copiar resultados, ni varias cuentas para competir, ni apodos ofensivos o que suplanten a la app;
  - la revisión de cuentas con señales raras y la exclusión de rankings y competiciones;
  - la propiedad de los setups y los contenidos;
  - la app no garantiza estar siempre disponible, y su responsabilidad es limitada;
  - las condiciones pueden cambiar;
  - cómo darse de baja;
  - ley española; el tribunal se deja en hueco, porque con consumidores es el de su domicilio.
- **Bases de las competiciones:**
  - quién organiza (hueco);
  - participar es gratis: sin premios y sin pagos, solo medallas, rangos y puestos;
  - quién puede participar (cuenta registrada, apodo y no estar oculto, según cada competición);
  - las reglas resumidas de cada una: temporadas de rango, ranking de puntuación (solo cuenta el examen), aciertos del mes, torneo semanal, Competitivo, duelos y medallas;
  - juego limpio y revisión de cuentas;
  - las cuentas borradas en las clasificaciones;
  - las bases pueden cambiar.

  Las reglas se toman de los diseños de los hitos 8 y 9 y del de rankings solo del examen, comprobadas con el código.

### 8.4 Enlaces

- **Bienvenida:** un pie con «Privacidad · Cookies · Legal».
- **Panel de registro:** «Al crear la cuenta aceptas las condiciones de uso y has leído la privacidad», con sus enlaces, junto a la casilla de los 18 años. Es un texto, no una casilla más (decisión de Claude): el servicio no se basa en el consentimiento, y la casilla de edad ya existe.
- **Ajustes:** la fila «Cookies» (§6.1) y el enlace a Legal.
- **Competir:** un enlace a las bases. **Elegir apodo:** un enlace a la parte de la privacidad sobre los apodos.

### 8.5 Redacción

Español claro, frases cortas y tuteo, como el resto de la app. Las plantillas siguen los modelos habituales (guías de la AEPD). Todo texto que vea el usuario pasa por humanizer antes de darlo por bueno. Al principio de cada página va la fecha de la última actualización.

## 9. Invitados: 90 días

- `DIAS_INVITADO` pasa de 30 a 90 (`api/src/limpieza.ts`), con sus comentarios y sus pruebas.
- **Para el 3b:** Firebase tiene su propia limpieza de cuentas anónimas. Por lo que se sabe, borra a los 30 días de crear la cuenta, aunque se esté usando. Si se activara, los 90 días no servirían de nada, así que se deja apagada. Se comprueba en el 3b y se anota en `docs/guias/hito-3b-cuentas.md`.

## 10. Cambios en otros documentos

- **Fase 1:** §4.15 (90 días); §4.16 (la lista de espera Pro, después de la app gratuita); §4.17 (sin demo en la bienvenida; medición según este documento); §9 y §13 (las páginas legales como plantilla); el hito 11 de §16; y en §15, una nota de que la señal de las 100 altas en la lista de espera queda pendiente hasta tener Pro.
- **Hito 5:** en la decisión del 2026-10-13, 90 días en lugar de 30.
- **Guía del 3b:** dónde poner los identificadores de los píxeles y el token de Web Analytics; rellenar los huecos legales y conectar su comprobante a la publicación; dejar apagada la limpieza anónima de Firebase.

## 11. Pruebas

- **API:**
  - cada evento se apunta las veces que dice §7.1, en cada modo de juego;
  - un fallo al apuntar un evento no rompe la petición;
  - la fusión no cuenta dos veces a nadie;
  - borrar una cuenta o un invitado borra sus eventos;
  - el cierre diario da las cifras esperadas en casos preparados (incluidas las retenciones a 1 y 7 días) y no cambia después de borrar cuentas;
  - los eventos de más de 30 días se borran;
  - el paso cabe en el límite de consultas;
  - un invitado inactivo se borra a los 91 días y no a los 89.
- **App (Vitest):**
  - sin identificadores, no hay aviso ni scripts;
  - con identificadores, sale el aviso; «Rechazar» no carga nada y «Aceptar» carga los píxeles;
  - la elección se cambia desde Ajustes, y una versión distinta o la caducidad vuelven a preguntar;
  - el registro muestra sus enlaces;
  - las páginas legales enseñan sus huecos.
- **De extremo a extremo (Playwright), en móvil y en ordenador:**
  - con identificadores falsos y las peticiones a Meta y TikTok interceptadas: al rechazar no sale ninguna petición y al aceptar sí, sin violaciones de la CSP;
  - el aviso no tapa la barra de decisión;
  - las páginas legales se abren desde la bienvenida sin elegir;
  - accesibilidad de las páginas nuevas;
  - capturas a 393×852 y en ordenador.
- **Comando:** con la semilla de eventos, sus cifras coinciden con las calculadas a mano.

## 12. Lo que queda para quien lo construye

Los nombres de las variables, las columnas, las rutas y el script de huecos; el número de la migración (la siguiente es la 0014); el formato de salida del comando; los dominios exactos de la CSP; dónde se coloca el aviso en cada pantalla con barra propia; y el orden de las tareas.

## 13. Fuera de este hito

- La lista de espera Pro y la pantalla Pro, al terminar la app gratuita.
- La revisión de los textos por un profesional, antes de cobrar (fase 2).
- Rellenar los huecos y activar los identificadores, en el 3b.
- Sentry y las copias de seguridad, en el hito 12.
- Anuncios, cuando se cumplan las señales de §15 de la fase 1.

## 14. Resultado (2026-11-04)

- **Hecho en la rama `hito-11`:** las 10 tareas del plan, en la sesión principal y sin un agente por tarea (petición del autor), con un solo revisor al final.
- **Servidor:**
  - los invitados se borran tras 90 días sin actividad;
  - migración 0014: la tabla `eventos` (índices únicos para «uno por usuario» y «uno por usuario y día») y `metricas_dia`. `primer_ejercicio` y `reto_diario` los apuntan dos disparadores de SQLite sobre `respuestas` y `diarios_jugados`, así que valen para todos los modos sin tocar cada camino. `apertura` sale del alta, `visita` de `GET /api/yo` y `registro` del alta ya registrada o del paso de invitado a cuenta;
  - la fusión descarta la apertura del invitado y pasa lo demás sin repetir. Borrar una cuenta o un invitado borra sus eventos;
  - el cierre diario es un paso del mantenimiento: cierra el día más antiguo pendiente (busca solo después del último cerrado, así lee pocas filas) o, sin días pendientes, borra los eventos de más de 30 días. Dos consultas como mucho;
  - `npm run metricas -w @app/api` (con `-- --remoto` para producción) y `npm run sembrar-metricas -w @app/api` para probarlo en local. Los días sin cerrar se calculan en una sola consulta y salen con «*». Comprobado a mano: las 8 cifras de un día coinciden con un recuento por SQL, y tras una pasada de la tarea programada el día más antiguo pierde el «*» con las mismas cifras.
- **App:**
  - variables de la build `VITE_PIXEL_META`, `VITE_PIXEL_TIKTOK` y `VITE_CF_ANALYTICS`. En modo local, `localStorage["pruebas-pixeles"]` las sustituye (no llega a la build de producción: lo comprueba `produccion.spec.ts`);
  - el aviso de cookies («Aviso de cookies», región con nombre) con «Aceptar» y «Rechazar» iguales, la sección «Cookies» de Ajustes, la CSP ampliada y `registroCompletado()` al crear la cuenta. En el móvil, mientras el aviso está abierto, la página se alarga para que no tape su final;
  - las cinco páginas en `/legal/aviso-legal`, `/legal/privacidad`, `/legal/cookies`, `/legal/condiciones` y `/legal/competiciones`, con un índice en `/legal`. Los 11 huecos están en `app/src/legal/huecos.ts` y `npm run huecos-legales -w @app/app` los lista (sale con 1 mientras quede alguno);
  - enlaces en la bienvenida, el registro, Ajustes, Competir, el diálogo del apodo y «Rankings y privacidad».
- **Documento y código:** las cifras de las bases salen de las constantes del núcleo; las que viven en la API o la app van como constantes locales con su origen al lado. No apareció ninguna que no coincidiera. Las condiciones dicen que el invitado puede aceptar un duelo (hito 9, §8).
- **CSP:** además de lo que fijaba el plan, `connect-src` lleva `connect.facebook.net` y `analytics-ipv6.tiktokw.us`, e `img-src` lleva `analytics.tiktok.com`. No hay documentación oficial de CSP de Meta ni de TikTok a mano, y las pruebas usan scripts falsos: la lista se comprueba en el 3b con los identificadores reales (está en la guía).
- **Capturas:** `docs/capturas/hito-11/`, en móvil y ordenador, claro y oscuro: el aviso en la bienvenida, el registro con sus enlaces, `/legal`, la privacidad, las cookies y Ajustes con el aviso abierto.
- **Lo aplazado:**
  - comprobar la CSP con los scripts reales de los píxeles (3b);
  - rellenar los huecos y conectar `huecos-legales` a la publicación (3b);
  - las visitas no cuentan como actividad para el borrado de invitados (la regla de «sin actividad» es la de antes: sesiones y respuestas). Un invitado que solo abre la app sin jugar se borra a los 90 días y sus visitas recientes sin cerrar desaparecen con él.
- **Revisión final** (un revisor, Opus 5.5, de toda la rama): ningún fallo crítico. Se arreglaron cinco, cada uno con su prueba en rojo y luego en verde (408d638):
  - los índices de `eventos` por usuario eran parciales y SQLite no los usaba: borrar o mover los eventos de un usuario y calcular las cifras de un día recorrían la tabla entera. La migración 0015 deja un índice único `(usuario, tipo, dia)` para todos los tipos;
  - con los píxeles aceptados, la URL de `/acceso/email` (que lleva el código de acceso del enlace) llegaba a Meta y TikTok. Ahí ya no se cargan; se cargan al salir, con la URL limpia;
  - quien dejaba la app abierta y volvía otro día sin recargar no contaba como visita. Ahora, al volver a primer plano con otra fecha UTC, la app pide `yo` otra vez;
  - la privacidad decía que Firebase manda los avisos (los entrega el servicio de cada navegador), que «Ocultarme» deja las clasificaciones cerradas como estaban (también te saca de ellas) y que la IP no se guarda en ningún sitio (queda unos días en el registro de peticiones rechazadas);
  - el aviso tapaba la barra de «tu fila» de Rankings. Ahora esa barra publica su alto y el aviso se coloca encima.
- **Menores aplazados** (decide el autor):
  - la página de cookies habla de Web Analytics aunque no haya token;
  - al rechazar no se borran `_tt_enable_cookie`, `ttcsid` ni `ttcsid_<id>` de TikTok, y cerrar sesión no borra las cookies de los píxeles;
  - `primer_ejercicio` cuenta un examen cerrado sin ninguna respuesta;
  - algunas cifras de las bases están escritas a mano en vez de salir de constantes;
  - faltan pruebas de cada evento por cada modo, del aviso con el almacenamiento bloqueado y de aceptar, rechazar y recargar de extremo a extremo;
  - `T.legal.leer` sin usar y un comentario que dice «tres consultas» donde son dos;
  - los textos legales no pasaron por la skill humanizer (se aplicaron sus reglas a mano);
  - `autoConfig` de Meta apagado por código;
  - `/duelo/:codigo` y `/jugador/:apodo` mandan el código y el apodo a los píxeles (solo con consentimiento).
