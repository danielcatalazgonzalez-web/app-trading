# Hito 5 — Examen, revisión, progreso y cuentas (documento de diseño)

- **Fecha:** 2026-09-26
- **Estado:** aprobado por el autor (26-09-2026) y ejecutado en la rama `hito-5` (decisiones de la ejecución en la sección 17)
- **Parte de:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (hito 5 de §16; es el primero del nuevo orden 5 → 7 → 6 → 8 → 9 → 4 → 10 → 11). Se apoya en los hitos 2 y 3 (`2026-09-22-hito-2-nucleo-bd-api-design.md` y `2026-09-24-hito-3-app-design.md`). Donde este documento y los anteriores difieran, manda este.

## 1. Objetivo

Que la app dé lo que promete su lema: **un veredicto honesto de si tu criterio le gana al azar**.

Con el hito 5 la app tiene:
- **Examen:** 30, 60 o 100 setups nunca vistos, sin resultados hasta el final.
- **Revisión:** veredicto, posición frente a otros exámenes, puntos fuertes y débiles, y repaso de cada setup.
- **Progreso:** el mapa de tu ojo y el historial de exámenes.
- **Dos tipos de usuario, como en una tienda:** el invitado, que prueba gratis con límites, y el registrado, gratis y con todo. Pro, de pago, llegará en la fase 2.
- **Una barra de navegación:** Inicio · Entrenar · Perfil.

Todo se construye y se prueba en local, sin cuentas reales. El registro real con Google o por email se comprueba al publicar (3b).

## 2. Decisiones

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-09-26 | **Bienvenida con dos caminos,** «Crea tu cuenta gratis» o «Probar como invitado», la primera vez que se abre la app. | Petición del autor: «como si estuviésemos vendiendo». El registro es el paso que se vende. |
| 2026-09-26 | **El invitado tiene 15 setups en total,** solo nivel 1, una opción por filtro básico (activo, estilo y dificultad, sin «Difícil»), sin filtros avanzados, sin «+ Indicador», sin examen ni veredicto, y sin rankings. | Petición del autor (primero propuso 30 y luego lo bajó a 15). Así se prueba la app y se ve lo que da el registro. |
| 2026-09-26 | **Lo bloqueado se ve con un candado** y «Regístrate gratis para desbloquear». | Enseñar lo que falta vende más que esconderlo. |
| 2026-09-26 | **Los límites los impone el servidor,** leyendo el tipo de acceso del propio pase de Firebase (`sign_in_provider`). | La app se puede manipular; el pase firmado, no. No cuesta ninguna consulta. |
| 2026-09-26 | **El registro conserva lo jugado:** la cuenta anónima pasa a tener Google o email sin cambiar de identificador. | El spec de fase 1 ya lo pedía (§4.15). |
| 2026-09-26 | **Fusión:** si entras con tu cuenta en un dispositivo donde jugaste como invitado, lo jugado allí se suma a tu cuenta. Si un setup está en los dos sitios, cuenta la primera respuesta. | Decisión del autor frente a «se pierde con aviso». |
| 2026-09-26 | **Un examen no se puede borrar.** «Terminar ahora» lo cierra con lo respondido; con menos de 30 decisiones sale «Aún no hay datos suficientes» y en el historial aparece como «Incompleto». | Nadie esconde sus malos exámenes. Así la posición frente a otros y los rankings futuros son honestos. |
| 2026-09-26 | **El mapa de tu ojo lo calcula la app, con el núcleo,** a partir de tus decisiones ya reveladas. El veredicto del examen lo calcula el servidor. | El plan gratuito de Workers da 10 ms de CPU por petición. Un examen de hasta 100 setups cabe; el mapa, con miles de decisiones y unas 20 categorías, no. El mapa es personal y no cuenta para nada público; el veredicto del examen sí queda guardado. |
| 2026-09-26 | **El acceso con Google usa la propia dirección de la app:** el Worker reenvía `/__/auth/*` al dominio de acceso de Firebase, y `authDomain` es la dirección de la app. | Es lo que recomienda Firebase para que funcione en Safari e iPhone, que bloquean el almacenamiento de terceros. Además, la política de seguridad apenas se relaja. |
| 2026-09-26 | **Barra de navegación:** Inicio · Entrenar · Perfil. Ajustes y Legal pasan a Perfil. | Petición del autor: más menús. El diseño de rangos ya la preveía (§8 de aquel documento). |
| 2026-10-12 | **El invitado pasa a 20 setups de prueba, en sesiones de 10 como mucho** (dos tandas). En Entrenar, más de 10 por sesión lleva candado y el servidor también lo limita. Para los registrados, «Setups por sesión» ofrece 10, 15, 20, 30 o 50. Sustituye al límite de 15 que aparece en el resto de este documento. | Petición del autor: más claro y simétrico. Antes el invitado veía 10, 20 y 50, y la sesión se recortaba sin explicar por qué. |
| 2026-10-13 | **El invitado puede añadir un indicador a su elección** con «+ Indicador», además de los de la estrategia (que son parte del setup). Si elige otro, sustituye al anterior. El menú lo explica y ofrece crear la cuenta. Solo lo cuida la app: los indicadores se dibujan en el dispositivo. | Petición del autor: probar los indicadores sin registrarse, pero solo uno. |
| 2026-10-13 | **El invitado ve 1 indicador en total** (sustituye a la fila anterior): viene puesto el de la estrategia (las 3 medias cuentan como uno y, desde el 2026-10-13, van en un solo chip, «EMA 21 · 50 · 200»: ver la spec del hito 3). Si elige otro, ve solo ese, también en los setups siguientes; si lo quita, vuelve el de la estrategia. | Petición del autor al probarlo: con «estrategia + 1» veía dos y le parecía un fallo. El invitado es lo que más se va a tocar antes de crear la cuenta y tiene que ser perfecto. |
| 2026-10-13 | **Cada setup del invitado empieza limpio** (sustituye a «también en los setups siguientes» de la fila anterior): trae solo el indicador de su estrategia (las medias, en un chip). Lo que elige vale solo para ese setup: sustituye al de la estrategia y no se guarda, así que el siguiente vuelve a empezar con el de la suya; quitarlo devuelve el de la estrategia. Lo que hubiera guardado de antes no cuenta. Con cuenta, nada cambia: los de la estrategia y los suyos, que se recuerdan. El menú lo dice: «Como invitado ves 1 indicador en cada setup: el de su estrategia o el que elijas para ese setup. Regístrate gratis para combinar varios y que se queden.» | Petición del autor al probarlo: lo elegido seguía en los setups siguientes y tapaba el de su estrategia (en un retroceso salía el RSI que había elegido antes y no las EMAs), y parecía que los indicadores se ponían solos. Eligió esto frente a «estrategia + los que elija» y «estrategia + 1 que se queda». |
| 2026-10-13 | **Con los 20 setups de prueba gastados, Entrenar enseña solo el aviso, arriba** («Has usado tus 20 setups de prueba», con candado y «Crea tu cuenta gratis»), sin modo, nivel, tamaño ni filtros, que ya no puede usar. **El historial de exámenes del invitado enseña el candado** con «Crea tu cuenta gratis», como «Retos de fondeo», en vez de pedirlo al servidor. | Visto al recorrer la app como invitado: en el móvil el aviso quedaba debajo de la barra de navegación, tras todos los filtros, y el historial decía «No se pudo cargar el historial» (el servidor responde 403 al invitado). |
| 2026-10-13 | **El invitado ya no puede borrar sus datos** (sustituye a lo que dicen 4.2 y 8.4): «Borrar mis datos» desaparece de Perfil y `DELETE /api/cuenta` responde 403 `solo_registrados` a un invitado. Borrar la cuenta queda para quien tiene cuenta. | Petición del autor: al borrar, el invitado empezaba otra cuenta con 20 setups de prueba nuevos y podía abusar. Decidido después por el autor: (1) **supresión del invitado (RGPD):** las cuentas de invitado sin actividad en 30 días (**90 desde el 03-11-2026**, decisión del autor en el hito 11) se borran solas con la tarea programada del hito 6, y el texto de privacidad del hito 11 lo explica junto con un email para pedirlo antes; (2) **no se limitan las cuentas de invitado nuevas** (una ventana privada da otra), porque registrarse es gratis y da más, y un límite por red bloquearía a gente que comparte conexión. |
| 2026-10-14 | **Las sesiones a medias se pueden borrar desde Inicio:** cada una lleva una papelera junto a «Continuar» que pide confirmación («¿Borrar la sesión 2?»). Es como abandonarla: lo respondido sigue contando en el progreso y los setups que faltan se descartan; también para el invitado, que no pierde setups de prueba (se cuentan por respuestas). Con 5 a medias, Entrenar dice «borra alguna desde Inicio para empezar otra». | Petición del autor: para quitar una había que entrar en ella y abandonarla. Elegido «siguen contando» frente a borrar también sus respuestas, que el invitado no podría usar (no puede borrar datos). |
| 2026-10-14 | **Progreso bloqueado, con la misma tarjeta que el historial de exámenes y los retos** («Regístrate gratis para desbloquear», qué es y «Crea tu cuenta gratis», que abre el registro con «Regístrate gratis para ver tu progreso»). Antes tenía otra (candado grande centrado). | Consistencia: lo bloqueado para el invitado se ve igual en todas las pantallas. |
| 2026-10-15 | **Pulido tras recorrer la app con cuenta:** los textos con número van en singular con 1 («1 decisión», «Falta 1 decisión», «1 operación», «1 habría ganado», «1 elegido», «1 setup cumple estos filtros»); los historiales de exámenes y de retos usan la misma fecha («15 oct 2026, 21:55»); «Nivel 1» con mayúscula también en el historial y en la bienvenida. | Consistencia (vuelta completa con cuenta en el móvil y el ordenador). |
| 2026-10-16 | **El repaso de un setup tiene la misma cara que al jugarlo:** arriba «Setup 3 · Entraría» (en el reto, con el riesgo: «· 1 %»), la tarjeta del setup (dirección, activo, estilo · estrategia · hora, stop, objetivo y ratio), los gráficos y el resultado; el del examen en euros con 1 lote y el spread, como el ejercicio, y el del reto en R, como al jugarlo. Debajo, «← Anterior» y «Siguiente →» llevan a los setups de al lado sin volver a la lista. | Antes solo decía «Ethereum · Bollinger · Dudo»: sin stop ni objetivo, y en R aunque se jugó en euros; con 30 a 100 setups, ir y volver de la lista para cada uno cansa. |
| 2026-10-16 | **Volver del repaso a la lista no pierde el sitio:** con la flecha o con «atrás», la revisión del examen (y el final del reto) se abre con el setup del que vienes a la vista, no arriba del todo (`useVolverAlSetup`, con la ruta anterior que pasa el marco). La flecha del reto, como la del examen: el repaso de un setup vuelve a su final, el final a «Retos de fondeo» y esta a la pantalla anterior o a Perfil. | Antes había que bajar otra vez hasta el setup 25; y en el reto, la flecha del repaso llevaba a Inicio. |

## 3. Alcance

**Incluye:**
1. **`nucleo/`:** categorías de un setup, mapa de tu ojo, puntos fuertes y débiles, y percentil (sección 10).
2. **`api/`:** tipos de acceso y límites del invitado, examen, revisión, repaso, posición, decisiones para el progreso, preferencias en la cuenta, fusión y borrado (sección 11).
3. **`app/`:** bienvenida, candados, modo Examen, revisión, repaso, Perfil con progreso e historial, registro y entrada, borrar la cuenta y barra de navegación (secciones 4 a 9).
4. **En local:** el «Google de mentira» simula el registro con Google y por email, la entrada en otra cuenta y la fusión (sección 12).
5. **Pruebas** de todo lo anterior, capturas nuevas y la guía de 3b al día (secciones 14 y 15).

**No incluye:**
- la racha (hito 6);
- el fondeo (hito 7);
- la puntuación, los rangos y los rankings (hito 8);
- la lista de espera Pro (hito 11).

## 4. Bienvenida, invitado y registrado

### 4.1 Bienvenida

Aparece solo la primera vez que se abre la app, o después de cerrar sesión. Tiene:
- el titular y el subtítulo;
- la tarjeta **«Crea tu cuenta gratis»**, con lo que incluye (todos los setups, filtros y niveles; examen y veredicto frente al azar; rankings, rangos y competiciones; tu progreso en todos tus dispositivos) y los botones «Continuar con Google» y «Continuar con email»;
- la tarjeta **«Probar como invitado»**: «15 setups de prueba · nivel 1 · filtros básicos», con «Entrar sin cuenta →»;
- el enlace **«¿Ya tienes cuenta? Entrar»**.

### 4.2 Qué puede hacer cada uno

| | Invitado | Registrado |
|---|---|---|
| Setups | 15 en total (solo cuentan los respondidos) | Sin límite de uso (siguen los límites anti-robots del hito 3) |
| Niveles | 1 | 1 y 2 |
| Filtros | Activo, estilo y dificultad, **una opción en cada uno**; sin «Difícil» | Todos, con varias opciones |
| Filtros avanzados (tendencia, volatilidad, sesión e indicadores) | 🔒 | Sí |
| «+ Indicador» | 1 en total: el de la estrategia o el que elija (desde el 2026-10-13) | Sí |
| Examen, veredicto y revisión | 🔒 | Sí |
| Progreso (mapa de tu ojo e historial) | 🔒 | Sí |
| Rankings y competiciones (hitos 8 y 9) | 🔒 | Sí |
| Preferencias | En el dispositivo | En la cuenta |
| Borrar sus datos | No (desde el 2026-10-13) | Sí |
| Borrar una sesión a medias (lo respondido sigue contando) | Sí (desde el 2026-10-14) | Sí |

### 4.3 En la app

- **Contador,** en Entrenar y en la cabecera: «Te quedan 9 de 15 setups de prueba».
- **Al llegar a 15:** pantalla «Has usado tus 15 setups de prueba», con «Crea tu cuenta gratis». Lo jugado se conserva al registrarse.
- **Candados:** el control bloqueado se ve, con un 🔒. Al tocarlo se abre un panel con «Regístrate gratis para desbloquear» y los botones de registro.
- **El tamaño de sesión del invitado** se recorta a lo que le queda (con 9 restantes, una sesión de 20 trae 9).

### 4.4 En el servidor

- **Tipo de acceso:** `anonimo` si `firebase.sign_in_provider` es `anonymous`; si no, registrado. `auth.ts` ya lo lee y lo guarda en `usuarios.anonimo`.
- **`POST /api/sesiones` de un invitado:**
  - 403 `solo_registrados` si pide examen, nivel 2, filtros avanzados, más de una opción en un filtro o la dificultad «Difícil»;
  - 403 `limite_invitado` si ya ha respondido 15;
  - si no, recorta el tamaño a lo que le queda.
- **`POST /api/respuestas` de un invitado:** 403 `limite_invitado` si ya tiene 15, por si abrió varias sesiones antes de llegar al límite.
- **Rutas solo para registrados:** 403 `solo_registrados` para el progreso, las preferencias y la fusión (esta última, para quien entra).

## 5. Examen

- **Empezar:** Entrenar tiene un selector de modo, «Entrenamiento» o «Examen». En Examen:
  - tamaños 30, 60 o 100;
  - nivel 1 o 2 y los filtros de siempre;
  - solo setups que el usuario no ha respondido nunca, como ya hace el Entrenamiento;
  - si no hay suficientes, 422 `sin_setups` con cuántos hay, y la app propone ampliar los filtros.
- **Durante el examen:**
  - la misma pantalla de ejercicio, con «Examen · 12 / 30» en la cabecera;
  - al responder pasa directamente al siguiente, sin resultado ni explicación;
  - las respuestas son definitivas;
  - la precarga de 5 y el funcionamiento sin conexión son los del hito 3.
- **`POST /api/respuestas` en un examen** responde solo `{ ok: true }`: ni resultado, ni velas, ni la dirección de la estrategia.
- **Pausar y seguir:** el estado vive en el servidor. En Inicio aparece «Continuar examen (12 / 30)», también desde otro dispositivo con la misma cuenta.
- **Un examen abierto a la vez.** Para empezar otro, hay que terminar el actual.
- **«Terminar ahora»** pide confirmación y cierra el examen con lo respondido. Los setups sin responder no cuentan.
- **Al responder el último setup** el examen se cierra solo.

## 6. Revisión

`POST /api/sesiones/{id}/terminar` cierra el examen, calcula la revisión con el núcleo, la guarda en la sesión y la devuelve. `GET /api/sesiones/{id}/revision` la devuelve después, para el historial.

1. **Veredicto** (spec de fase 1, §4.10), con su semáforo y su frase: «+0,21 R por operación frente al azar · probabilidad de que sea suerte: 8 %». También los estados «Aún no hay datos suficientes» y «No has filtrado: prueba a descartar setups».
2. **Tus números:** decisiones, operaciones y R media. En el nivel 1, además, cómo salieron los setups en los que dudaste.
3. **Posición:** «Mejor que el 64 % de los exámenes de 30 setups de nivel 1».
   - Cuenta los exámenes **completos** con el mismo tamaño y nivel, de cualquier usuario.
   - Solo se muestra con al menos 50; si no, pone «Aparecerá cuando haya 50 exámenes comparables».
   - Se calcula con la ventaja guardada en cada examen, en una consulta con índice.
4. **Puntos fuertes y débiles:** la categoría con más ventaja y la de menos, con al menos 8 decisiones cada una. Solo se usa la ventaja, sin valor p, y se presentan como indicios.
   - **«Practicar esto»** abre Entrenamiento con el filtro de esa categoría:
     - activo, dificultad, tendencia, volatilidad o sesión: su filtro directo;
     - estrategia: su combinación de indicadores (con «Solo precio» para la Ruptura de rango).
5. **Repaso:** la lista de setups con tu decisión, su resultado en R y si acertaste.
   - Al tocar uno se abre en modo lectura: sus gráficos con el «después» animado, la tarjeta de resultado y la explicación.
   - Usa `GET /api/sesiones/{id}/setups/{setup}/resultado`, que solo responde si el examen está cerrado, o si el setup ya se respondió en un Entrenamiento.
6. **Descargo legal,** siempre visible. Frases prohibidas: «eres rentable», porcentajes de traders rentables y cualquier promesa de ganancias.

## 7. Progreso

Está en Perfil y es solo para registrados.

- **Datos:** `GET /api/progreso/decisiones?desde=<id>` devuelve, por páginas de 1.000, las decisiones reveladas del usuario:
  - **reveladas** significa de Entrenamiento o de exámenes cerrados;
  - cada decisión trae id, setup, nivel, decisión, `r_compra`, `r_venta`, las categorías del setup y la fecha;
  - **solo la primera respuesta a cada setup.**
- **La app las guarda en el dispositivo** (IndexedDB) y solo pide las nuevas.
- **Mapa de tu ojo:** el núcleo calcula el veredicto por categoría (activo, estrategia, tendencia, volatilidad, sesión y dificultad), en el nivel 1 y en el nivel 2 por separado.
  - Una categoría necesita al menos 20 decisiones. Si no las tiene, pone «Faltan 7 decisiones».
  - El verde exige un valor p menor que 0,01 (spec de fase 1, §4.10).
- **Resumen global:** decisiones totales y el veredicto con todas ellas.
- **Historial de exámenes:** `GET /api/examenes?antes=<fecha>`, de 20 en 20. Cada fila tiene fecha, tamaño, nivel, veredicto e «Incompleto» si procede; al tocarla se abre su revisión.

## 8. Cuenta

### 8.1 Registro
- **Con Google o con un enlace por email** (sin contraseña). Antes de empezar, una casilla obligatoria: «Tengo 18 años o más».
- **La cuenta anónima pasa a tener Google o email** con el mismo identificador (`linkWithPopup` o `linkWithCredential` de Firebase). Todo lo jugado se conserva.
- **La confirmación de edad** se guarda con `PUT /api/yo { mayorEdad: true }`, que anota la fecha.
- **El invitado también la confirma** (cambio del 2026-11-29, antes de 3b): la misma casilla, en la tarjeta «Probar como invitado» de la bienvenida, antes de «Entrar sin cuenta →». `PUT /api/yo` vale ya para invitados y guarda la fecha igual. Un invitado sin ella que abre otra pantalla (un enlace de duelo, por ejemplo) pasa antes por la bienvenida y vuelve a donde iba; las páginas legales se leen sin confirmar. Sin conexión entra igual y la confirmación queda pendiente hasta la próxima vez que abra. Al fusionar, la fecha del invitado pasa a la cuenta si esta no tenía.
- **Enlace por email:** la app pide el email y Firebase manda el enlace. Al abrirlo en el mismo dispositivo, la app completa el registro. Si se abre en otro dispositivo, pide el email otra vez, que es la protección estándar de Firebase.
- **Textos del email:** en español, desde la consola de Firebase (se anota en la guía de 3b).

### 8.2 Entrar en una cuenta existente y fusión
1. En un dispositivo con un invitado que ha jugado, si el Google o el email ya tienen cuenta, Firebase rechaza la vinculación (`credential-already-in-use`).
2. La app guarda el pase del invitado, que vale 1 hora, y entra en la cuenta existente.
3. Llama a `POST /api/cuenta/fusionar { paseInvitado }` con el pase de la cuenta.
4. El servidor comprueba los dos pases (el del invitado tiene que ser anónimo) y, en una sola transacción:
   - pasa las respuestas del invitado a la cuenta, salvo las de setups que la cuenta ya tenía (cuenta la primera);
   - pasa sus sesiones y sus exámenes (si la cuenta ya tiene un examen abierto, el del invitado se cierra como «Incompleto»);
   - borra al invitado.
5. La cuenta anónima de Firebase del invitado queda huérfana, sin ningún dato en el servidor.

### 8.3 Preferencias en la cuenta
- **`GET` y `PUT /api/yo/preferencias`:** un JSON de hasta 8 KB, que el servidor guarda tal cual. La app lo valida al leerlo con `leerPreferencias`, como ya hace con `localStorage`.
- **Al entrar:** si la cuenta tiene preferencias, sustituyen a las del dispositivo; si no, se suben las del dispositivo.
- **Cada cambio** se guarda en el dispositivo al momento y en la cuenta al cabo de 2 segundos. Si hay cambios en dos sitios, gana el último.

### 8.4 Cerrar sesión y borrar
- **Cerrar sesión,** en Perfil: vuelve a la bienvenida. Si después se entra como invitado, es una cuenta anónima nueva, con sus 15 setups.
- **«Borrar mi cuenta»** (o «Borrar mis datos» para el invitado; *desde el 2026-10-13, solo con cuenta: ver decisiones*):
  1. Pide confirmación escribiendo BORRAR.
  2. `DELETE /api/cuenta` borra en una transacción las respuestas, las sesiones, sus setups y la fila de usuario.
  3. La app borra después la cuenta de Firebase (`user.delete()`). Si Firebase pide un acceso reciente, vuelve a pedir Google o el enlace por email y lo repite.
  4. La app borra los datos del dispositivo (IndexedDB y `localStorage`) y vuelve a la bienvenida.

## 9. Navegación y pantallas

- **Barra fija:** Inicio · Entrenar · Perfil. En el móvil va abajo, con iconos y texto, respetando la zona segura del iPhone; en el ordenador, arriba, junto a la marca.
  - La flecha «Volver» del hito 3 sigue en las pantallas interiores (ejercicio, revisión, repaso, ajustes y legal).
- **Inicio:**
  - «Continuar examen» o «Continuar sesión» si hay algo a medias;
  - «Entrenar»;
  - la tarjeta de Examen deja «Próximamente» y abre Entrenar en modo Examen (con candado para el invitado);
  - las demás tarjetas siguen igual.
- **Entrenar:**
  - selector de modo;
  - candados del invitado;
  - contador del invitado;
  - tamaños según el modo.
- **Ejercicio en modo examen:** sin resultado entre setups; «Terminar ahora» en la cabecera.
- **Revisión** y **repaso** (secciones 6 y 7).
- **Perfil:**
  - arriba, la cuenta (email o nombre de Google), o el aviso de invitado con «Crea tu cuenta gratis» y su contador;
  - Progreso (mapa de tu ojo y resumen);
  - Historial de exámenes;
  - Ajustes;
  - Cerrar sesión;
  - Borrar mi cuenta;
  - Legal.
- **Rutas nuevas:** `/bienvenida`, `/perfil`, `/progreso`, `/examenes`, `/examenes/:id` (revisión), `/examenes/:id/:setup` (repaso) y `/acceso/email` (completa el enlace por email).
- **Estados de cargando, vacío y error** en cada pantalla nueva, como en el hito 3. Ejemplo de vacío: «Aún no has hecho ningún examen», con «Hacer un examen».

## 10. Núcleo

Funciones nuevas, puras y con pruebas:
- **`categoriasSetup(etiquetas, estrategia, activo)`:** activo, estrategia, tendencia, volatilidad, sesión y dificultad.
- **`mapaDelOjo(decisiones, nivel)`:** veredicto por categoría con los umbrales del mapa (20 decisiones y verde con p < 0,01), más el resumen global.
- **`puntosFuertesYDebiles(decisiones, nivel)`:** la mejor y la peor categoría por ventaja, con al menos 8 decisiones.
- **`percentil(ventaja, ventajasComparables)`:** porcentaje de exámenes que quedan por debajo; los empates cuentan la mitad.
- **Reutiliza** `veredictoNivel1`, `veredictoNivel2` y el resumen del catálogo.

## 11. API y datos

### 11.1 Migración `0002` (D1)

- **`sesiones`:** SQLite no permite cambiar un `CHECK`, así que la tabla se reconstruye (crear, copiar, borrar y renombrar) con:
  - `tipo` ∈ (`entrenamiento`, `examen`);
  - `tamano`;
  - `estado` ∈ (`en_curso`, `terminada`);
  - `completa` (0/1);
  - `terminada` (fecha);
  - `revision` (JSON);
  - `ventaja` (número, para la posición).
  - **Índices:**
    - `(usuario, tipo, estado)`;
    - `(tipo, nivel, tamano, completa, ventaja)`.
- **`usuarios`:** nuevas columnas `mayor_edad` (fecha) y `preferencias` (JSON).

### 11.2 Rutas

| Petición | Qué hace |
|---|---|
| `POST /api/sesiones` | Nuevo campo `tipo` (`entrenamiento` o `examen`), con los límites del invitado (4.4) y un examen abierto a la vez (409 `examen_abierto`). |
| `POST /api/respuestas` | En examen solo confirma; el invitado no pasa de 15. |
| `POST /api/sesiones/{id}/terminar` | Cierra el examen y devuelve la revisión. Si se repite, devuelve la misma. |
| `GET /api/sesiones/{id}/revision` | La revisión guardada. |
| `GET /api/sesiones/{id}/setups/{setup}/resultado` | El «después» y el resultado, solo con el examen cerrado o el setup ya respondido en un Entrenamiento. |
| `GET /api/sesiones/actual` | El examen o la sesión a medias, para «Continuar». |
| `GET /api/examenes?antes=` | El historial, de 20 en 20. |
| `GET /api/progreso/decisiones?desde=` | Las decisiones reveladas, de 1.000 en 1.000. |
| `GET /api/yo` | Añade `anonimo`, `respondidos` (para el contador) y `mayorEdad`. |
| `PUT /api/yo` | `{ mayorEdad: true }`. |
| `GET` y `PUT /api/yo/preferencias` | Preferencias en la cuenta (hasta 8 KB). |
| `POST /api/cuenta/fusionar` | Fusión (8.2). |
| `DELETE /api/cuenta` | Borrado (8.4). |
| `/__/auth/*` | Reenvío al dominio de acceso de Firebase (sección 13). |

**Errores nuevos:**
- 403: `solo_registrados` y `limite_invitado`;
- 409: `examen_abierto` y `examen_cerrado` (responder a un examen ya cerrado);
- 400: `pase_invitado` (el pase para fusionar no es de un invitado o no es válido).

**Coste:** en un examen de 100, `terminar` lee unas 100 respuestas y escribe 1 fila. La CPU del veredicto con n ≤ 100 cabe en los 10 ms (hito 2).

## 12. En local (el «Google de mentira» ampliado)

- **`POST /api/dev/token`** acepta, además de `sub`, `proveedor` (`anonymous`, `google.com` o `password`) y `email`.
- **El acceso local de la app** (`acceso/local.ts`) imita a Firebase:
  - **Registro:** mismo `sub` y proveedor nuevo.
  - **Entrar con un email que ya tiene cuenta:** un `sub` fijo por email, guardado en el propio servidor local. Con esto se prueba la fusión de verdad.
  - **Enlace por email:** se completa al instante, sin mandar correos.
  - **Borrar la cuenta:** olvida ese email.
- **Nada de esto entra en la compilación de producción.** La prueba del hito 3 que lo comprueba se amplía.

## 13. Seguridad y privacidad

- **Reenvío de `/__/auth/*`:**
  - el Worker lo sirve antes que los ficheros estáticos y lo reenvía a `https://<proyecto>.firebaseapp.com/__/auth/*`;
  - no copia cookies ni cabeceras del usuario, salvo las que Firebase necesita;
  - la política de seguridad solo añade `'self'` a `frame-src`, y se comprueba en 3b con el acceso real.
- **Pases:** siguen sin ir nunca en la dirección web ni en los registros, y el pase del invitado para fusionar va en el cuerpo de la petición.
- **Aislamiento:** cada ruta nueva comprueba que la sesión o el examen es del usuario. Las pruebas lo cubren con dos usuarios.
- **Privacidad:** el servidor no guarda el email ni el nombre; los tiene Firebase. En Perfil se leen del propio SDK.
- **Borrar:** el borrado es inmediato y total (derecho de supresión del RGPD). Los textos legales del hito 11 lo explicarán.
- **Nada de resultados antes de tiempo:** la prueba antichivatos se amplía al examen y al repaso. Ninguna respuesta de red trae resultados de un examen abierto.

## 14. Pruebas

- **Núcleo:**
  - categorías;
  - mapa de tu ojo con los dos umbrales;
  - puntos fuertes y débiles con el mínimo de 8;
  - percentil con empates;
  - un jugador al azar apenas saca verdes en el mapa (con p < 0,01, como mucho el 2 % de las categorías en 1.000 simulaciones).
- **API:**
  - límites del invitado: cada 403, el recorte del tamaño y el límite de 15 en respuestas;
  - examen: sin resultados al responder, cierre automático y «Terminar ahora», un solo examen abierto, y la revisión idempotente;
  - posición con 50 exámenes o más;
  - repaso solo con el examen cerrado;
  - decisiones: solo las reveladas y solo la primera por setup;
  - preferencias hasta 8 KB;
  - fusión: la primera respuesta gana, las sesiones se mueven y el invitado desaparece; el pase inválido o no anónimo da 400;
  - borrado total y aislado (no toca a otro usuario);
  - el Worker de producción no tiene `/api/dev/token` y sí el reenvío de `/__/auth/*`.
- **App** (Vitest y Testing Library):
  - bienvenida;
  - candados y contador;
  - selector de modo;
  - examen sin resultados;
  - revisión con sus estados;
  - repaso;
  - Perfil;
  - mapa con «Faltan N decisiones»;
  - preferencias al entrar;
  - borrar con BORRAR;
  - barra de navegación.
- **De extremo a extremo** (Playwright, móvil y ordenador, contra el Worker local):
  - invitado hasta sus 15 setups y la pantalla de registro;
  - registro con el Google de mentira, conservando lo jugado;
  - un examen de 30 completo con revisión y repaso;
  - un examen pausado que se sigue tras recargar;
  - la fusión entre dos navegadores;
  - borrar la cuenta;
  - axe en claro y en oscuro en las pantallas nuevas;
  - la antichivatos ampliada;
  - ningún bloqueo de CSP.
- **Capturas** de las pantallas nuevas en `docs/capturas/hito-5/`.

## 15. Cambios en otros documentos

- **Guía de 3b** (`docs/guias/hito-3b-cuentas.md`):
  - en Firebase, activar además **Google** y **Correo electrónico → Vínculo de correo electrónico (acceso sin contraseña)**;
  - poner los textos del email en español;
  - el dominio autorizado ya estaba.
- **Spec del hito 3:**
  - Inicio, Ajustes y Legal cambian de sitio con la barra de navegación;
  - el Examen deja de ser «Próximamente».
- **Spec de rangos y competiciones:** el invitado no llega a terminar la calibración de 20 setups (tiene 15), lo que encaja con que solo los registrados salgan en los rankings.
- **Spec de fase 1:** §4.15 gana el invitado limitado y la fusión.

## 16. Criterios de éxito

- Todas las pruebas de `nucleo/`, `api/` y `app/` pasan en local, incluidas las de extremo a extremo en móvil y ordenador, con axe en claro y en oscuro.
- Ninguna prueba ve un resultado de un examen abierto, datos de otro usuario ni un bloqueo de CSP.
- El autor completa en local, en el ordenador y en el móvil:
  - el recorrido de invitado hasta el límite;
  - el registro;
  - un examen con su revisión;
  - el borrado de una cuenta de prueba.
- Las capturas están en `docs/capturas/hito-5/`.

## 17. Decisiones tomadas al ejecutar (26-09-2026)

- **La cuenta anónima vinculada cuenta como registrada aunque el pase aún diga «anonymous».** Tras vincular Google o un email, el servidor mira también las identidades del pase (una cuenta anónima no tiene ninguna), y la app renueva el pase al registrarse.
- **Preferencias en la cuenta:** se traen de la cuenta una sola vez por dispositivo, al entrar o al registrarse. Después mandan las del dispositivo y se suben a los 2 s de cada cambio. Así, recargar nunca pisa un cambio reciente, y si cambias algo mientras llegan las de la cuenta, gana tu cambio. (Lo encontró la prueba de extremo a extremo en el móvil.)
- **En un examen, un setup ya respondido pasa solo al siguiente,** también tras recargar justo después de responder. Es el único camino, así que nunca se salta uno dos veces.
- **El Examen deja de ser «Próximamente» en Inicio:** es la tarjeta «Haz un examen» (con candado para el invitado).
- **Contador del invitado:** «9 de 15» en la cabecera (no en la bienvenida ni dentro de un ejercicio), y la frase completa en Entrenar y Perfil.
- **Borrar la cuenta:** primero los datos del servidor. Si Firebase exige haber entrado hace poco, con Google se vuelve a pedir y se repite; con email se explica que los datos ya están borrados y que hay que entrar otra vez para quitar también el acceso.
- **Cerrar sesión y borrar dejan el dispositivo como nuevo** (almacenamiento local y las dos bases de datos del navegador).
- **`percentil(debajo, iguales, total)`:** la API cuenta en SQL y el núcleo no necesita la lista de ventajas.
- **Migración 0002:** reconstruye también `sesion_setups` (que apunta a `sesiones`); si no, D1 rechaza la migración con datos reales. El índice `(usuario, setup)` ya existía desde la 0001.

## 18. Ajustes tras probar la app (26-09-2026, decisiones del autor)

- **Varias sesiones de entrenamiento a medias, hasta 5.** Empezar otra ya no borra la anterior: se aparca en el dispositivo con su número. Inicio las lista en «Sesiones a medias» («Sesión 2 · Oro, EUR/USD · Nivel 1 · 8 / 20», con «Continuar»). Con 5, Entrenar no deja empezar otra. El número es el más bajo libre. Los resultados que llegan tarde de una aparcada se guardan en ella.
- **«Abandonar sesión»** dentro del ejercicio, con confirmación: lo respondido cuenta; los setups que faltan se descartan. En el examen sigue «Terminar ahora».
- **Invitado sin setups de prueba:** en vez de los botones de decisión, el aviso «Has usado tus 15 setups de prueba» con «Crea tu cuenta gratis». El setup rechazado por el servidor queda sin responder (no «fallido»), así que se puede jugar al registrarse.
- **El ejercicio ya no enseña el identificador del setup.**
- **Modo oscuro en negro puro** (#000) con más contraste en textos y líneas; los gráficos y el color de la PWA, igual.
- **«Entrar sin cuenta»** solo ilumina el texto al pasar el ratón (variante de botón `enlace`).
