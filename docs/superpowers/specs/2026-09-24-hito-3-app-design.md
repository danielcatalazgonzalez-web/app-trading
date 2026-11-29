# Hito 3 — La app: ejercicio y Entrenamiento (documento de diseño)

- **Fecha:** 2026-09-24
- **Estado:** aprobado por el autor (24-09-2026)
- **Parte de:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (hito 3 de la sección 16). Se apoya en el hito 2 (`2026-09-22-hito-2-nucleo-bd-api-design.md`). Donde este documento y los anteriores difieran, manda este.

## 1. Objetivo

La primera versión de la app que se puede abrir en el móvil o en el ordenador para entrenar:
1. eliges nivel y filtros;
2. ves los 3 gráficos del setup con sus pestañas;
3. decides;
4. ves el resultado, con las velas animadas y la explicación.

Todo con los 35.988 setups reales del hito 1, sin gastar nada y sin que el resultado llegue al dispositivo antes de responder.

El hito se divide en dos partes:
- **3a:** la app completa, probada en el ordenador del autor (y en su móvil por la wifi de casa), **sin crear ninguna cuenta**.
- **3b:** la publicación en una dirección gratuita (`algo.workers.dev`; el nombre lo elige el autor al crear la cuenta de Cloudflare), con las cuentas de Cloudflare y Firebase que crea el autor siguiendo una guía.

Este documento cubre las dos partes. El plan de 3a se escribe ahora. El de 3b se escribe al terminar 3a, porque depende de las cuentas.

## 2. Decisiones

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-09-24 | **Hito 3 en dos partes:** 3a (local) y 3b (publicación). | La app se ve y se corrige antes de crear cuentas o poner la tarjeta que pide Cloudflare para activar R2. |
| 2026-09-24 | **Estilo visual A:** el del artefacto «¿Tú entrarías?», con papel claro, tinta verde oscura y acento dorado, en modo claro y oscuro. | Da identidad propia a «¿Le ganas al azar?» y ya está probado con el artefacto. |
| 2026-09-26 | **Estilo editorial** (sustituye al estilo A y a Unbounded): blancos, negros y grises; el acento es la propia tinta; titulares en Instrument Serif (OFL), con «azar» en cursiva gris; botones negros en forma de píldora; rótulos de sección en mayúsculas espaciadas. El único color es el semántico (sube, baja, aviso), en tonos apagados, y las velas por defecto van en verde y rojo apagados, personalizables en Ajustes. | Petición del autor: colores más atractivos y minimalistas, «lujoso». Eligió la variante «Editorial» entre tres monocromas, y las velas apagadas. |
| 2026-09-26 | **3b se hace al final de la fase 1,** después del hito 11, cuando la app esté terminada en local (orden en §16 del spec de fase 1). La guía de cuentas y `api/.env.publicar` quedan preparados. | Decisión del autor: publicar la app terminada. |
| 2026-09-26 | **3b: el Worker se llama `app`,** así que la dirección es `https://app.<subdominio>.workers.dev`. El subdominio lo elige el autor, neutro, porque el nombre de la app se decide al final. | Una dirección corta que no hay que cambiar al decidir el nombre. Cambiar después el nombre del Worker solo obliga a actualizar el dominio en Turnstile y en Firebase. |
| 2026-09-26 | **3b: las tres claves secretas** (token de API de Cloudflare, Account ID y clave secreta de Turnstile) **van en `api/.env.publicar`,** ignorado por git (regla añadida a `.gitignore` antes de crear el fichero). Claude envía la de Turnstile con `wrangler secret put` leyéndola del fichero, sin mostrarla. Guía del autor: `docs/guias/hito-3b-cuentas.md`. | El autor no tiene que usar la terminal para los secretos, y ninguno pasa por el chat. |
| 2026-10-12 | **3b: borrar la cuenta pide más confirmación que escribir BORRAR** (petición del autor). Antes de borrar, el usuario vuelve a identificarse: con Google, o con un enlace nuevo a su email, que hace de contraseña porque la app no usa contraseñas. Además confirma con un código o enlace que llega a su email. El invitado sigue con «Borrar mis datos» y escribir BORRAR. El diseño exacto lo pone el plan del 3b. | Borrar es irreversible. Firebase ya exige un acceso reciente para borrar (`auth/requires-recent-login`), así que la nueva identificación se aprovecha para eso. |
| 2026-11-29 | **3b, borrar la cuenta (el diseño que pedía la fila anterior):** con Google, su ventana otra vez, siempre (no solo cuando Firebase lo pide), y después BORRAR; con email, un enlace nuevo a su correo (`/acceso/email?borrar=1`) que, abierto en el mismo dispositivo, vuelve a identificar la cuenta y abre Perfil con BORRAR. Ese enlace es a la vez la nueva identificación y la confirmación por email. Antes de borrar nada se comprueba que la identificación es de hace menos de 5 minutos. Sin correo aparte para Google. | Decisión del autor. Un correo propio para Google necesitaría un servicio de envío y un dominio propio; la ventana de Google ya identifica (con su verificación en dos pasos, si la tiene). |
| 2026-11-30 | **3b, revisión final del borrado:** el servidor también exige la identificación reciente (`auth_time` del pase de hace menos de 4,5 min con su reloj; si no, 403 `identificacion_caducada`), la app mide los 5 minutos con el reloj del dispositivo desde que se volvió a identificar, y el enlace abierto en otro navegador del mismo dispositivo (la app instalada en iPhone y Safari) pide el email y entra en la cuenta con él. | Con la sesión abierta bastaba llamar a la API para borrar sin volver a identificarse; en iPhone el correo abre Safari, que no tiene la sesión de la app instalada. |
| 2026-11-30 | **Límite de Firebase en el plan Spark: 5 correos con enlace al día** en todo el proyecto (registros y borrados por email). Basta para el 3b; antes de la beta (hito 12), el autor decide si pone tarjeta en Firebase (Blaze, 25.000 al día) o deja solo Google. | Visto en la revisión final ([límites de Firebase Authentication](https://firebase.google.com/docs/auth/limits)). |
| 2026-11-29 | **3b en el plan gratuito de Workers, con la carga de D1 repartida en unos 8 días:** el catálogo son 131.937 setups (hito 10) y cada uno escribe su fila, su clave primaria y sus 3 índices, unas 660.000 escrituras frente a las 100.000 diarias. `npm run subir` es reanudable y se para antes de pasarse; se publica con el catálogo entero. | Decisión del autor, frente a pagar un mes (5 $) o subir menos setups. |
| 2026-11-29 | **3b: R2 se sube por su API compatible con S3,** con un token de R2 solo para el bucket (sus dos claves en `api/.env.publicar`). | Unos 264.000 ficheros: con `wrangler` uno a uno serían días; así, una o dos horas y sin gastar peticiones del Worker. |
| 2026-11-29 | **3b: D1 y R2 en la jurisdicción UE de Cloudflare** y Workers Logs activados (3 días en el plan gratuito). | Decisión del autor: los datos se quedan en la UE (hueco legal `ubicacionDatos`) y los fallos se ven en el panel. |
| 2026-11-29 | **3b: riesgo aceptado:** sin dominio propio no hay WAF delante del Worker, y una sola IP puede gastar las 100.000 peticiones del día. Se revisa en la beta (hito 12). | Decisión del autor: en el 3b solo usa la app él. |
| 2026-09-26 | **Modo oscuro (negro) por defecto,** en vez de seguir al sistema. El claro y «Como el sistema» siguen en Ajustes. La página ya sale en oscuro antes de cargar la app, y la prueba de accesibilidad revisa los dos modos. | Petición del autor: el fondo claro se veía apagado. Eligió el negro entre gris perla, grafito y negro. |
| 2026-09-24 | **Fuentes:** Unbounded para titulares, sellos y veredicto; Archivo para el texto; JetBrains Mono para las cifras. Todas con licencia libre (OFL) y servidas desde la propia app. | El autor quería una letra de titulares con carácter, tipo FK Display, pero FK Display es de pago (desde 60 €). Servirlas desde la app evita que terceros vean a los usuarios. |
| 2026-09-24 | **Colores de los gráficos personalizables en Ajustes → Apariencia:** cuatro temas (Papel y oro, TradingView, Monocromo, Daltónicos) o a mano. Nunca dentro del ejercicio. | Petición del autor: variedad sin ensuciar la pantalla del ejercicio. El tema para daltónicos cubre a 1 de cada 12 hombres. |
| 2026-09-24 | **Colores de los gráficos solo a mano** (sustituye a la fila anterior): se quitan los cuatro temas y Ajustes ofrece «Elegir colores de los gráficos» (velas que suben, velas que bajan, fondo y cuadrícula) con «Restablecer», partiendo de Papel y oro. | Petición del autor al ver la app de 3a: las tarjetas de temas sobraban. Quien necesite colores para daltonismo puede elegir azul y naranja a mano. |
| 2026-09-26 | **Cuadrícula de los gráficos quitada por defecto,** con el interruptor «Mostrar cuadrícula» en Ajustes (su color solo aparece si está activada). | Petición del autor al probar 3a: la cuadrícula molesta. |
| 2026-09-26 | **«Animación del resultado: Según el móvil / Siempre»** en Ajustes. Con «Según el móvil», si el sistema pide menos animaciones, el resultado aparece de golpe. | El autor vio el resultado «súper rápido» en su móvil, que tiene activado «Quitar animaciones». La app lo respetaba a propósito; ahora cada uno puede elegir. |
| 2026-09-26 | **Inicio enseña «Próximamente»:** tarjetas sin activar de Reto diario, Cuenta de fondeo, Examen, Rankings y Competiciones, con «Llega pronto». Cada una pasa a ser un acceso de verdad cuando llega su hito. | Petición del autor: Inicio estaba muy vacío. |
| 2026-09-24 | **Flecha «Volver» en la cabecera** de todas las pantallas salvo Inicio y el Resumen. Ajustes vuelve a la pantalla de la que se vino (o a Inicio si se abrió directamente); las demás, a Inicio. | Petición del autor: instalada como app no hay botón «atrás» del navegador. Destinos fijos, para que la flecha nunca dé vueltas entre pantallas; el Resumen ya tiene sus botones. |
| 2026-09-24 | **Filtros plegados en filas,** con panel desplegable, buscador y familias de activos. | Petición del autor: con 26 activos, los botones sueltos no caben. |
| 2026-09-24 | **App y API en un único Worker de Cloudflare** y en la misma dirección (`/` y `/api/…`). Sustituye a «App PWA: Cloudflare Pages» del spec de fase 1. | Sin peticiones previas de permiso entre dominios, cada petición es más rápida y se gasta la mitad del plan gratuito. La política de seguridad puede limitarse a «solo mi dirección», y hay una sola cosa que publicar. |
| 2026-09-24 | **Alta con Turnstile:** la API no responde a un usuario hasta que este pasa una vez la verificación antirrobots. | Impide fabricar cuentas anónimas sin límite para saltarse los límites por usuario (pendiente del hito 2). |
| 2026-09-24 | **Registro opcional (Google o email) y «Borrar mi cuenta» pasan al hito 5.** El hito 3 solo usa la cuenta anónima. | El registro importa cuando hay progreso que guardar (hito 5). |
| 2026-09-24 | **Sin conexión, 5 setups en la versión gratuita;** más, solo con Pro (fase 2). **Lo impone la API.** | Petición del autor: que los usuarios gratuitos no usen la app mucho tiempo sin conexión. Si solo lo impusiera la app, se podría saltar. |
| 2026-09-24 | **Ningún límite visible para personas.** Los límites anti-robots siguen, pero el de por minuto se gestiona en silencio con una cola, y el diario (500) da un aviso neutro. | Petición del autor: nada de bloqueos de uso. Quitar los límites permitiría copiar los resultados del catálogo o agotar el plan gratuito en horas. |
| 2026-09-24 | **Anuncios dentro de la app para usuarios gratuitos:** decisión aplazada a la fase 2, junto con Pro. | Implican un aviso de cookies más completo, cambios en la política de seguridad y cuidar la imagen de app seria. |
| 2026-09-24 | **Sentry pasa al hito 10,** con la vigilancia de que la web esté activa. | En 3b solo usa la app el autor, y los fallos de la API ya se ven en el panel de Cloudflare. |
| 2026-09-24 | *(Cambiado el 2026-11-11, decisión del autor: de la reserva salen el examen y el Competitivo, así que en el 3b se sube con todo lo demás.)* **La reserva del 10 % no se sube a la nube en la fase 1:** ni sus ficheros a R2 ni sus filas a D1. | Nunca se usa en la fase 1 (hito 2). Sin subirla no hay nada que proteger, y la carga gasta menos escrituras. Se subirá en la fase 2 para el certificado. |
| 2026-10-13 | **Pantalla del ejercicio en el móvil, más compacta** (sustituye a lo que dicen 6.1, 6.2 y 6.3 sobre el móvil, el eje y el logo): contador, barra y ✕ para abandonar en una fila; tarjeta del setup con dirección y activo, y stop, objetivo y ratio en tres columnas. En el móvil, **un solo gráfico** (el grande, con el alto que queda libre) y se cambia de temporalidad con las pestañas; en tablet y ordenador siguen los tres. El eje de precios va **sin la unidad en cada número** (sale una vez junto a las pestañas). En el móvil, las líneas de entrada, stop y objetivo solo llevan su etiqueta de color en el eje, sin nombre. La escala siempre incluye la entrada, el stop y el objetivo. **Sin el logo de TradingView encima del gráfico:** la atribución y el enlace que pide la licencia están en Legal. Los paneles de indicador van con números en español (el RSI sin decimales). | Petición del autor al probar la app en un simulador de móvil: la cabecera ocupaba media pantalla, «puntos» en cada número del eje se comía un tercio del gráfico y se cortaba, el logo tapaba el RSI, y la barra de decisión tapaba el segundo gráfico. Ahora todo cabe sin bajar. |
| 2026-10-13 | **Mayúscula inicial en el estilo y en los días:** «Swing · Bollinger · Jue 22:00», también en el eje de tiempo y en la cruz del gráfico. | Petición del autor: es una app profesional y tiene que ser agradable a la vista, no solo útil. |
| 2026-10-13 | **Stop, objetivo y resultado en euros con 1 lote estándar** (`app/src/lotes.ts`): en la tarjeta, «−105 €» y debajo «(−12,2 pips)», con «1 lote = 100.000 EUR · cambio aproximado» al pie; en el resultado, «+423 €» en grande y «+1,17 R» en pequeño, y las frases con los dos («Te has perdido +423 € (+1,17 R)»). Lotes: divisas, 100.000 de la base; oro, 100 onzas; plata, 5.000; Brent, 1.000 barriles; índices, el multiplicador del futuro estándar (S&P 500 50 $, Nasdaq 100 20 $, DAX 25 €, FTSE 10 £ y Nikkei 1.000 ¥ por punto); cripto, 1 moneda. Cambios a euros fijos y aproximados, porque la fecha real del setup está oculta. El veredicto sigue en R. En el fondeo no se enseñan euros: allí mandan los $ del saldo. | Petición del autor: los euros se entienden mejor que los pips o los puntos. Eligió el valor real de 1 lote frente a una cantidad fija. |
| 2026-10-13 | **El volumen va dentro del gráfico de velas** (sustituye a lo que dice 6.4 del volumen): abajo, en el 20 % inferior, con su propia escala y cada barra del color de su vela a media opacidad, como en TradingView. En los activos sin datos de volumen (divisas e índices de HistData), el menú lo dice y no deja elegirlo, y uno guardado no cuenta. | Petición del autor: el volumen «no aparecía bien»; en la mayoría de activos el chip salía y el gráfico no dibujaba nada. |
| 2026-10-13 | **Cada setup nuevo empieza arriba** (también en el fondeo) y **los avisos de resultados que llegan tarde salen de uno en uno.** | Vistos al probar como invitado: tras «Siguiente», el setup aparecía desplazado; y varios avisos se apilaban encima del gráfico. |
| 2026-10-13 | **El resultado en euros dice cuánto le quita el spread:** debajo del importe, «Incluye el spread: −27 €». La fábrica ya descuenta el spread de cada R; la app lo deduce del lado que tocó el stop (R bruta −1) o el objetivo (objetivo / stop), porque es el mismo en los dos lados. Si los dos acabaron por tiempo, no se enseña. | Petición del autor: en euros saltaba a la vista que el resultado no cuadraba con el stop o el objetivo de la tarjeta (stop −16 € y pérdida de −26 €). |
| 2026-10-13 | **Las medias de la estrategia son un indicador:** las EMAs 21, 50 y 200 del retroceso (y las 9, 21 y 50 del cruce de medias) van en un chip, «EMA 21 · 50 · 200», con una sola ✕ que quita las tres; también en el fondeo. **Cada chip lleva un punto del color de cada línea que dibuja** (la leyenda del gráfico) y **los colores son fijos:** salen de la lista entera, antes de quitar nada, así que quitar un indicador no cambia el color de los demás, y son los mismos en los tres gráficos. | Petición del autor al probarlo como invitado: con tres chips de EMA parecía que fallaba la regla de 1 indicador; además, al quitar una media las otras cambiaban de color y no se sabía qué línea era cada una. Eligió un solo chip frente a ver solo la EMA 21 (perdía el contexto de la estrategia) o tres chips con color. |
| 2026-10-13 | **En la tarjeta, los euros son lo que se pierde o se gana:** el stop siempre con − y el objetivo con +, también en una venta («Stop −26 € (+4,4 pips)»); entre paréntesis, la distancia, con el signo hacia donde va el precio. | Visto al probar las EMAs: en una venta salía «+449 €» en rojo para el stop y «−673 €» en verde para el objetivo. |
| 2026-10-13 | **El resumen de la sesión, en euros:** «Total −1.302 €» en grande y «−5,92 R» debajo (lo operado con 1 lote en cada setup); «R por operación» sigue en R. Los euros de 1 R se guardan en cada respuesta al responder (el «antes» se borra al pasar), y de ahí salen también los avisos de resultados que llegan tarde. Si alguna operación no los trae (una sesión guardada antes), el total sale en R. | Petición del autor: cada resultado ya se veía en euros y el resumen solo en R. |
| 2026-10-14 | **Con cuenta, cualquier período y varias copias** (se adelanta del hito 4, solo para los 7 indicadores que hay): en «+ Indicador», cada indicador es una fila con sus períodos habituales (SMA y EMA 9, 20, 50, 100 y 200; RSI y ATR 7, 14 y 21; Bollinger 20-2; MACD 12-26-9; con el guion de su nombre desde el 2026-10-14, porque el punto medio separa indicadores de un conjunto), los que estén puestos de otro período (pulsados) y «Otro», que abre sus campos (período de 2 a 500; desviaciones de 0,5 a 5; MACD rápida 2-100 menor que la lenta 3-200, señal 2-100) con «Añadir». El invitado ve todo eso con candado y solo elige el período por defecto. **La paleta de las líneas pasa de 4 a 8 colores** (tonos sobrios, ni verdes ni rojos), para que varias medias a la vez no repitan color. El resto del hito 4 (unos 40 indicadores, colores y grosor a mano, plantillas, dibujo y tipos de gráfico) sigue en su sitio. | Petición del autor: «que se pueda poner el número que fuese, EMA 2, 5, 6, 10, 20… y que se vea que se pueden seleccionar más opciones, igual con los demás indicadores»; para el invitado, solo el de por defecto. |
| 2026-10-14 | **Hueco a la derecha de la vela del setup:** al empezar, cada gráfico enseña 90 velas de antes y deja vacío el último cuarto del ancho (`rangoVisible` en `graficos/datos.ts`), en ordenador y en móvil. Al revelar, el «después» rellena ese hueco sin mover el gráfico; si no cabe, el gráfico se abre dejando vacío un octavo del ancho (para que las etiquetas tampoco tapen las últimas velas), y al terminar se queda así (sin el salto de antes). Sustituye a las 100 velas con 4 de margen. | Petición del autor, con una captura: las etiquetas de entrada, stop y objetivo tapaban la vela del setup en el ordenador, y no había hueco para ver hacia dónde podía ir el precio. |
| 2026-10-16 | **En el ordenador, las pantallas de una columna van centradas y con el mismo ancho** (42rem, la utilidad `pagina` de `estilos.css`): Entrenar, el resumen, Perfil, Progreso, los historiales, la revisión, el reto (configurar y final), Ajustes, Legal y «Aquí no hay nada», y también su silueta de carga. Inicio, el ejercicio, el reto en juego y el repaso de un setup siguen a todo el ancho. En el móvil no cambia nada. | Elección del autor, con capturas de las dos opciones: antes iban pegadas a la izquierda, con un hueco vacío a la derecha y dos anchos distintos según la pantalla. |
| 2026-10-16 | **La cifra y su unidad nunca se separan al partir la línea:** entre ellas va un espacio que no se parte (`UNIDAD` en `graficos/formato.ts`) en €, $, R, %, pips, puntos y min / h / d, en los formateadores y en los textos fijos («del 1 %», «−5 %»); «R media: −1,09 R» va entero. | En el final del reto, «(−0,58» se quedaba en una línea y «%)» en la siguiente; en el móvil, «R media:» lejos de su valor. |
| 2026-10-16 | **Si el servidor pide ir más despacio (límite por minuto), el ejercicio dice «Un momento»:** «Has respondido muy deprisa y el servidor pide una pausa: el siguiente setup llega solo en menos de un minuto. Lo que respondiste no se pierde.» El motor lo indica (`ritmo`) mientras espera, también si lo frena una descarga, que ya no se toma por falta de conexión y se reintenta cuando dice el servidor. | Antes se quedaban las siluetas grises sin explicación, o salía «Sin conexión» sin ser verdad. |
| 2026-10-16 | **Tras un diálogo o una hoja, la pantalla se oscurece también en modo oscuro** (token `--velo`: negro al 50 % en claro y al 70 % en oscuro), y los diálogos y hojas llevan un borde fino (`border-linea`) para separarse del fondo. Un email largo en Perfil se parte dentro de su tarjeta (`wrap-anywhere`). | El velo usaba el color de la tinta, que en oscuro es blanco: la pantalla se veía lavada en gris en vez de oscurecida. Un email sin guiones se salía de la pantalla en el móvil. |
| 2026-10-16 | **La revelación del resultado, en el ejercicio y en el reto** (`useRevelacion` en `revelacion.ts`): mientras se dibuja el «después», en el toque solo sale la marca «Stop» u «Objetivo»; al terminar (o al «Saltar animación») llegan juntos el latido del borde (`Latido`: rojo si es malo para el usuario, verde si es bueno; fuerte si entró y suave si no; lo malo late dos veces, como un corazón con poca vida), una vibración en Android y la tarjeta, que entra en orden de lectura con el importe contando hasta su valor. Bueno = entró y ganó, o no entró y se libró del stop (`tonoDelResultado`); por tiempo o en tablas, no late. Con «Quitar animaciones» (sin «Siempre»): la tarjeta aparece al llegar el resultado y el borde solo se tiñe un instante. Las animaciones van con la API del navegador, no con CSS, para respetar «Siempre». | Petición del autor: que tocar botones y revelar resultados sea satisfactorio, sin perder el diseño minimalista («cuando toca el stop, que la pantalla se ponga en roja, como en los juegos cuando estás a poca vida»), y que el efecto llegue al terminar, no a mitad. |
| 2026-10-16 | **El «después» se para en la vela del toque** (`recortarAlToque`): tras el stop o el objetivo la operación acabó, así que no se dibuja lo que vino luego, ni al revelar ni en el repaso ni en los gráficos pequeños; si se cerró por tiempo, entero. La animación va a unos 45 ms por vela, entre 0,7 y 3 s. | Petición del autor, «para que no haya confusiones»: seguir dibujando hacía pensar que la operación seguía abierta. Con una duración fija, las pocas velas iban a cámara lenta. |
| 2026-10-16 | **El gráfico se anima fluido:** las velas entran al ritmo de los fotogramas; la escala vertical se lleva a mano y se desliza a su nuevo rango (antes saltaba de golpe con cada máximo o mínimo nuevo) y al posarse vuelve a ser automática; los indicadores crecen con las velas; y el gráfico no se rehace al terminar (antes, otro salto, con los indicadores y la marca apareciendo de repente). Sin velas en esa temporalidad, el resultado no espera. | El autor: «el gráfico se raya, no está siendo fluido». Medido fotograma a fotograma: eran esos saltos, no lentitud. |
| 2026-10-16 | **Al decidir, sin saltos:** la opción elegida se queda encendida mientras las otras se apagan, la barra baja y desaparece, y luego entran los botones («Saltar animación», «Siguiente»); en el reto, la elegida sigue encendida mientras se envía. Los avisos de «pendiente» («1 resultado por llegar», «Resultado pendiente») solo salen si tarda más de 1,5 s. En el examen la barra no se anima (sin resultado entre setups, la del siguiente sale enseguida). Los botones ceden un poco al pulsarlos (150 ms) y cada setup nuevo entra en orden de lectura. | El autor notó «un corte» al decidir: el aviso de pendiente parpadeaba los 50 ms del envío y movía la pantalla 20 px, y la barra tapaba los botones nuevos. |

## 3. Alcance

**3a incluye:**
1. **`app/`:** la app (React), con las pantallas de la sección 5, los gráficos de la sección 6, el diseño de la sección 7 y el funcionamiento sin conexión de la sección 8.
2. **`nucleo/`:** indicadores básicos (SMA, EMA, media de Wilder, RSI, MACD, Bollinger y ATR) con las mismas fórmulas que la fábrica, y los datos de las 6 estrategias.
3. **`api/`:** los cambios de la sección 10, entre ellos las rutas bajo `/api`, el alta con Turnstile y el límite de 5 descargas. También un punto de entrada local con un «Google de mentira» (sección 11.3).
4. **Resumen del catálogo** para los filtros y el contador de setups (sección 8.5).
5. **Pruebas** (sección 12): del núcleo, de la API, de la app, de extremo a extremo en móvil y ordenador, de accesibilidad y de la política de seguridad, más las capturas de cada pantalla.
6. **Ayuda para comparar con TradingView:** un comando de la fábrica que da el activo, la fecha real y los precios de un setup (sección 12.4).

**3b incluye:** las cuentas, la configuración de producción, la subida de los setups, la publicación y las comprobaciones desde fuera (sección 13).

**No incluye:**
- el editor completo de indicadores, las plantillas, las herramientas de dibujo y los demás tipos de gráfico (hito 4; el 03-11-2026 se quedó en 18 indicadores, ver `2026-11-03-hito-4-indicadores-design.md`);
- el examen, el veredicto frente al azar, la revisión, el progreso, el registro y «Borrar mi cuenta» (hito 5);
- el reto diario y las notificaciones (hito 6);
- el reto de fondeo (hito 7);
- los demás activos (hito 8);
- la bienvenida pública, la lista de espera, las cookies, los píxeles y los textos legales completos (hito 9);
- Sentry, la vigilancia, la prueba de carga y los avisos de actividad sospechosa (hito 10);
- los cobros, Pro y los anuncios dentro de la app (fase 2).

## 4. Arquitectura

```
Navegador (app React, PWA)
   │  misma dirección: https://algo.workers.dev
   ▼
Worker de Cloudflare ─┬─ /            → ficheros de la app (servidos sin ejecutar el Worker)
                      └─ /api/…       → API del hito 2 (+ cambios de la sección 10)
                                          ├─ D1 (base de datos)
                                          ├─ R2 privado (setups)
                                          └─ verifica el pase de Firebase Auth
```

- **Ficheros de la app:** se sirven con los *static assets* de Workers. Son peticiones gratuitas e ilimitadas que no cuentan en las 100.000 diarias. El Worker solo se ejecuta para `/api/*` (`run_worker_first`). Cualquier otra ruta desconocida devuelve la app (`single-page-application`), que muestra su propia página de «no encontrado».
- **Cabeceras de seguridad de la app:** en el fichero `_headers` de los ficheros estáticos (sección 11.1). Las de la API las pone el Worker, como en el hito 2.

**Tecnologías:**

| Pieza | Elección |
|---|---|
| App | React 19 + TypeScript + Vite 8 |
| Estilos y componentes | Tailwind CSS 4 + componentes al estilo shadcn/ui escritos en el proyecto sobre Radix (accesibles). De Kokonut UI se adaptan el texto con brillo de las esperas y el indicador deslizante de los controles. BKlit UI queda para los gráficos estadísticos de los hitos 5 y 7. |
| Animaciones | Motion; se respeta «reducir movimiento» del sistema |
| Rutas | React Router |
| Peticiones | Cliente propio con tiempo máximo, reintentos y códigos de error, más el «motor de sesión» (sección 8). TanStack Query no hacía falta (plan del 24-09-2026). |
| Datos en el dispositivo | IndexedDB (`idb-keyval`) para la sesión, la cola y los setups precargados; `localStorage` solo para las preferencias |
| Gráficos | TradingView Lightweight Charts 5 |
| PWA | `vite-plugin-pwa` (Workbox): la app se puede instalar y abre sin conexión |
| Acceso | Firebase Auth (cuenta anónima) en producción; «Google de mentira» en local (sección 11.3) |
| Antirrobots | Cloudflare Turnstile |
| Pruebas | Vitest y Testing Library; Playwright (Chromium de ordenador y WebKit con tamaño de iPhone); axe para la accesibilidad |

**Repositorio** (lo nuevo en negrita):
```
app/          PWA en React
  public/       _headers, iconos, catalogo-resumen.json
  src/
    textos.ts         todas las frases (preparadas para traducir; solo español)
    api/              cliente de la API: pase, tiempo máximo, reintentos, errores con código
    acceso/           acceso.ts (interfaz), firebase.ts, local.ts, turnstile.ts
    sesion/           sesión en curso, precarga, cola de respuestas (IndexedDB)
    graficos/         Grafico.tsx, ejes, formato, temas, marco del setup, animación, indicadores
    pantallas/        Inicio, Entrenar, Ejercicio, Resumen, Ajustes, Legal, NoEncontrado
    componentes/      shadcn/ui, estados (cargando, vacío, error), barra de decisión, filtros
    preferencias.ts   tema, colores, pestañas por estilo, últimos filtros
    explicacion.ts    textos de «por qué salió», contexto y dificultad
  e2e/          pruebas de extremo a extremo y capturas
nucleo/src/   + indicadores.ts, estrategias.ts
api/src/      + alta.ts, turnstile.ts, indice-local.ts (solo local)
api/          + wrangler.local.jsonc (solo local), scripts/resumen-catalogo.ts
fabrica/      + comando «auditar»
docs/capturas/hito-3/
```

**Arranque en local:**
- **Para desarrollar:** Vite en `http://localhost:5173`, que reenvía `/api` a `wrangler dev -c wrangler.local.jsonc` (puerto 8787), con el D1 y el R2 locales ya cargados en el hito 2.
- **Como en producción** (lo usan las pruebas de extremo a extremo): la app compilada servida por el propio Worker local en `http://localhost:8787`, con el fichero `_headers` real.
- **En el móvil, por la wifi de casa:** `http://<ip-del-pc>:8787`. Funciona todo salvo instalarla como app, porque eso exige una dirección segura (https), que llega en 3b.

## 5. Pantallas y recorrido

### 5.1 Recorrido

Inicio → Entrenar (nivel y filtros) → Ejercicio ⇄ Resultado (20 setups por defecto) → Resumen → Entrenar o Inicio.

**Primera apertura:**
1. La app crea la cuenta anónima.
2. Pasa Turnstile, casi siempre sin que el usuario lo note.
3. La API da de alta al usuario (sección 11.2).

Mientras tanto se ve «Preparando tu cuenta…».

### 5.2 Pantallas

| Ruta | Pantalla | Contenido |
|---|---|---|
| `/` | **Inicio** | Titular «¿Le ganas al azar?», botón «Entrenar», «Continuar sesión» o «Continuar examen» si hay algo a medias, la tarjeta «Haz un examen» (desde el hito 5) y la sección «Próximamente» (tarjetas sin activar de lo que llega en los hitos 6 a 9). Desde el hito 5, Ajustes y Legal están en Perfil, con la barra Inicio · Entrenar · Perfil. El reto diario y la racha llegan en el hito 6. |
| `/entrenar` | **Entrenar** | Nivel (control segmentado: «¿Entrarías?», donde ves la dirección, y «Dirección», donde decides tú), setups por sesión (10, 20 o 50; 20 por defecto), filtros (5.3), contador y «Empezar». |
| `/sesion` | **Ejercicio y Resultado** | Ver 5.4 y 5.5. |
| `/sesion/resumen` | **Resumen** | Ver 5.6. |
| `/ajustes` | **Ajustes** (desde el hito 5, se abre desde Perfil) | Apariencia: tema claro, oscuro (por defecto desde el 26-09-2026) o el del sistema, y «Animación del resultado» (según el móvil o siempre). Elegir colores de los gráficos a mano (6.6), con «Mostrar cuadrícula» (quitada por defecto) y una vista previa en directo. Gráficos por defecto de cada estilo. Zona horaria: la del dispositivo, o una a elegir (con los nombres actuales, como `Asia/Kolkata`, aunque el navegador dé aún los antiguos). |
| `/legal` | **Legal** (desde el hito 5, se abre desde Perfil) | Descargo, atribución de TradingView Lightweight Charts y licencias de las fuentes y librerías. Los textos legales completos llegan en el hito 9. |
| cualquier otra | **No encontrado** | Mensaje y enlace a Inicio. |

- **Descargo, siempre visible:** «Formación con datos históricos. No es asesoramiento financiero. Los resultados simulados no garantizan resultados reales.» Va en el pie de Inicio y de Entrenar, y en el Resumen.
- **Flecha «Volver»** en la cabecera de todas las pantallas salvo Inicio y el Resumen: Ajustes vuelve a la pantalla anterior (o a Inicio si se abrió directamente) y las demás a Inicio.
- **Todas las frases viven en `textos.ts`** (preparadas para traducir; en la fase 1 solo hay español).

### 5.3 Filtros

- Una fila por filtro dentro de una tarjeta:
  - **Activos:** etiquetas con × y un «+»;
  - **Estilo;**
  - **Indicadores;**
  - **Más filtros:** dificultad, tendencia, volatilidad y sesión.
  - Cada fila muestra un resumen, como «Todos», «Intradía» o «RSI, MACD».
- **Al tocar una fila o el «+» se abre un panel:** en el móvil sube desde abajo; en el ordenador cae bajo la fila.
- **El panel de activos** tiene un buscador («eur», «nasdaq»…) y los activos agrupados por familia, con «Toda la familia» de un toque. Las familias sin activos no aparecen: en el hito 3 solo están Oro, EUR/USD y Bitcoin, y el resto aparecerá en el hito 8 sin cambiar la app.
- **Filtro por indicadores** (spec §4.5): se eligen indicadores y la app los traduce a estrategias. Salen las que usan al menos uno de los elegidos y ninguno más. «Solo precio» equivale a la Ruptura de rango.
- **Contador:** «Unos N setups cumplen estos filtros», calculado con el resumen del catálogo (8.5).
  - Si N = 0: «Ningún setup cumple todos estos filtros», y el botón «Empezar» se sustituye por una sugerencia de qué quitar.
  - Si N es pequeño (N × 2.000 / total sin reserva < setups por sesión): «Con tan pocos setups, la sesión puede salir más corta». La API solo mira 2.000 filas del índice por sesión (diseño del hito 2).
- **La app recuerda los últimos filtros** en el dispositivo.

### 5.4 Ejercicio

- **Cabecera:**
  - progreso «3 / 20» con barra dorada;
  - activo, estilo y estrategia;
  - día de la semana y hora del setup en la zona del usuario.
- **Nivel 1:** sello COMPRA o VENTA en Unbounded, más stop, objetivo y ratio, con su distancia y unidad.
- **Nivel 2:** sin sello (la API no manda la dirección). Se muestran las distancias de stop y objetivo, y el gráfico las dibuja a ambos lados.
- **Gráficos:** sección 6.
- **Barra de decisión** fija abajo:
  - nivel 1: «No entraría» · «Dudo» · «Entraría»;
  - nivel 2: «Vender» · «No operar» · «Comprar».
- **Atajos en el ordenador:**
  - nivel 1: `S` entraría, `N` no entraría, `D` dudo;
  - nivel 2: `C` comprar, `V` vender, `N` no operar;
  - `Espacio` salta la animación; `Intro` o `→` pasa al siguiente.
  - Se muestran como en el artefacto.
- **La respuesta es definitiva:** tras pulsar, la barra se bloquea y no se puede cambiar.

### 5.5 Resultado

- **Animación:** las velas de «después» entran en el gráfico grande (6.5).
- **Tarjeta:** qué tocó (objetivo, stop o tiempo máximo) y en cuántos minutos, y la R en grande (Unbounded, verde o rojo).
  - **Nivel 1, si entró:** la R del setup.
  - **Nivel 1, si no entró o dudó:** «Te has librado de −1 R» o «Te has perdido +1,5 R».
  - **Nivel 2:** la R del lado que eligió, y «La estrategia compraba (vendía)». Si eligió «No operar»: «Comprar habría dado X R; vender, Y R».
- **Explicación** (`explicacion.ts`):
  - **Por qué salió:** una frase por estrategia con sus parámetros. Por ejemplo, «La EMA 9 cruzó la 21 a favor de la 50».
  - **Contexto:** tendencia, volatilidad y sesión, tomadas de las etiquetas de la fábrica.
  - **Indicadores en la vela de entrada:** RSI 14 y el MACD a favor o en contra, calculados por el núcleo en la temporalidad de entrada.
  - **Dificultad y su porqué:**
    - «contexto en contra» se deduce de la tendencia y la dirección;
    - «RSI o MACD en contra» se deduce de los indicadores, salvo en las estrategias de rebote;
    - lo que falte hasta los puntos de la etiqueta es «volatilidad extrema».
    - Si las cuentas no cuadran, solo se muestra el nivel.
- **Aviso fijo:** «Un buen criterio también pierde operaciones. El veredicto sale de muchas decisiones, no de una.»
- **Botón «Siguiente →».** En el último setup, «Ver resumen».

### 5.6 Resumen de la sesión

- Número de decisiones, en cuántas entró u operó, R total de esas operaciones y R media.
- **Solo en nivel 1:** cuántos setups descartados habrían ganado y cuántos perdido.
- Los resultados que aún no han llegado aparecen como «pendiente» y se rellenan solos al llegar (8.3).
- **Frase fija:** «El veredicto frente al azar necesita al menos 30 decisiones y lo verás en el modo Examen» (hito 5).
- **Botones:** «Otra sesión» (mismos filtros), «Cambiar filtros» e «Inicio».
- **Al salir del resumen** se borran del dispositivo los setups y resultados de esa sesión (8.1).

## 6. Gráficos

### 6.1 Disposición

- **Tres gráficos** con los valores por defecto de la fábrica (`graficos_defecto`):
  - intradía: M1 (el grande), M15 y H1;
  - swing: H1 (el grande), H4 y D1.
- **Pestañas:** cada gráfico tiene M1, M5, M15, M30, H1, H4 y D1. La app recuerda la elección de cada estilo en el dispositivo.
- **Ordenador:** el grande arriba, a todo el ancho, y los dos pequeños debajo, uno al lado del otro, como en el artefacto.
- **Móvil:** el grande primero y los dos pequeños debajo. *(Desde el 2026-10-13, solo el grande: ver decisiones.)*
- **Vista inicial:** unas 100 velas. Se puede hacer zoom y desplazarse hacia atrás por las 500 del «antes». Hay cruz de precisión.
- **En el móvil, arrastrar en vertical desplaza la página,** no el gráfico (`handleScroll.vertTouchDrag = false`).
- Se mantiene el logo de atribución de Lightweight Charts (`attributionLogo`), como pide su licencia. *(Desde el 2026-10-13, la atribución va en Legal, que la licencia también admite: ver decisiones.)*

### 6.2 Ejes

- **Precio:** distancia a la entrada en la unidad del activo, con signo y los decimales del setup (`unidad` y `decimales` del «antes»). Por ejemplo, «+6,30 $» o «−12,5 pips».
- **Tiempo:** nunca se muestran fechas.
  - La librería necesita marcas de tiempo absolutas, así que las velas se colocan sobre una semana ficticia: el lunes 1 de enero de 2001, más `dia_semana` (0 = lunes, en UTC), más `hora_utc`, más el desfase de cada vela (el primer número de cada vela, en segundos respecto al setup).
  - A eso se suma la diferencia horaria actual del usuario.
  - Los formateadores de la librería solo escriben el día de la semana abreviado en español y la hora (`Mié 15:45`, con mayúscula desde el 2026-10-13); en H4 y D1, solo el día.
  - *Limitación aceptada:* como la fecha real está oculta, se usa la diferencia horaria de hoy. En semanas de cambio de hora, la hora puede salir desplazada una hora.
- **Vela a medio formar:** la última de cada temporalidad superior se dibuja tal como llega del «antes».

### 6.3 Marcas

- **Líneas de entrada (0), stop y objetivo**, discontinuas y con su etiqueta en el eje.
  - Nivel 1: en el lado de la dirección.
  - Nivel 2: a ambos lados (+objetivo, +stop, −stop y −objetivo).
- **Vela del setup** enmarcada en dorado, con una primitiva propia de la librería.
- **Tras el resultado:** una marca redonda donde tocó el stop o el objetivo.

### 6.4 Indicadores (versión básica)

- **Al abrir un setup se cargan los de su estrategia:**

| Estrategia | Indicadores |
|---|---|
| Cruce de medias | EMA 9, 21 y 50 |
| Retroceso en tendencia | EMA 21, 50 y 200 (un chip, «EMA 21 · 50 · 200», desde el 2026-10-13) |
| Rebote de RSI | RSI 14 (con niveles 30 y 70) |
| Cruce de MACD | MACD 12-26-9 |
| Bollinger | Bandas 20-2 |
| Ruptura de rango | Ninguno |

- **«+ Indicador»:** un menú que añade o quita SMA 20, EMA 20, Bollinger 20-2, RSI 14, MACD 12-26-9, ATR 14 y volumen, con esos parámetros. Cambiar parámetros, repetir un indicador con otros valores y guardar plantillas llegan en el hito 4. *(Desde el 2026-10-14, con cuenta ya se puede poner cualquier período y varias copias: ver decisiones.)*
- **Volumen:** solo aparece si las velas lo traen (Bitcoin sí; oro y EUR/USD, de HistData, no).
- **Posición:** las medias y Bollinger van sobre el precio. RSI, MACD, ATR y volumen van en paneles propios debajo, con los paneles de Lightweight Charts 5 *(desde el 2026-10-13, el volumen va dentro del gráfico de velas: ver decisiones)*. En el móvil, como mucho un panel a la vez; si se añade otro, sustituye al anterior.
- **Cálculo:** en `nucleo/src/indicadores.ts`, con las mismas fórmulas que `fabrica/src/fabrica/indicadores.py`:
  - la EMA y la media de Wilder empiezan con la media simple de los n primeros valores;
  - Bollinger usa la desviación típica poblacional.
  - Se calculan sobre las 500 velas de cada temporalidad, así que las medias largas (EMA 200) arrancan dentro de esa ventana. La prueba de 12.1 compara con la fábrica aplicada a las mismas velas.
- **Estrategias en el núcleo** (`nucleo/src/estrategias.ts`): id, nombre, ratio, indicadores del filtro, indicadores del gráfico y la frase de «por qué salió». Una prueba comprueba que ids, nombres, ratios e indicadores coinciden con `fabrica/src/fabrica/estrategias.py` (12.1).

### 6.5 Animación del resultado

- **Tras responder,** las velas del «después» de la temporalidad del gráfico grande se añaden de una en una en unos 3 segundos en total, sea cual sea su número. Llevan una zona sombreada desde la entrada.
- **Temporalidades superiores:** la primera vela del «después» comparte hora con la última del «antes» (la vela a medio formar), así que la sustituye; es lo que hace `update()` de la librería.
- **`Espacio` o el botón «Saltar»** la completan al instante. Con «reducir movimiento» activado en el sistema, no hay animación, salvo que en Ajustes se elija «Animación del resultado: Siempre».
- **Al cambiar de pestaña** tras responder, esa temporalidad también muestra su «después».

### 6.6 Colores de los gráficos (Ajustes)

- **Por defecto, los del estilo editorial** (desde el 26-09-2026; antes, Papel y oro), en claro y en oscuro. Los indicadores van en negro (o blanco), gris, azul apagado y bronce apagado:

| Modo | Fondo | Sube | Baja | Acento |
|---|---|---|---|---|
| Claro | `#ffffff` | `#3f7d63` | `#a8534a` | `#0a0a0a` |
| Oscuro | `#141414` | `#6fb393` | `#d27b70` | `#f5f5f5` |

- **«Elegir colores de los gráficos»:** el usuario cambia a mano el color de las velas que suben y de las que bajan, el fondo y la cuadrícula; «Restablecer» vuelve a los colores por defecto. La cuadrícula va quitada por defecto y se activa con «Mostrar cuadrícula». *(Hasta el 24-09-2026 había además cuatro temas: Papel y oro, TradingView, Monocromo y Daltónicos. Se quitaron a petición del autor; ver la sección 2.)*
- **Vista previa en directo** en la propia pantalla de Ajustes.
- Se guarda en el dispositivo (`localStorage`). Cuando haya registro (hito 5), se guardará también en la cuenta.

## 7. Diseño visual

- **Estilo editorial (26-09-2026; sustituye a lo que sigue en este punto y al de fuentes):** *tokens* en `:root`: suelo `#fafafa`, papel `#ffffff`, hundido `#f1f1f1`, tinta `#0a0a0a`, tinta 2 `#3d3d3d`, gris `#6b6b6b`, línea `#e6e6e6`, acento = tinta (el *token* «oro» pasa a llamarse «acento»), sube `#2f6b53`, baja `#9a4a42`, aviso `#7a5a1e`; en oscuro, suelo `#0a0a0a`, papel `#141414`, tinta `#f5f5f5`, gris `#8f8f8f`, sube `#7fc4a5`, baja `#e08a80`. Titulares en Instrument Serif (un solo peso; la app nunca simula la negrita), texto en Archivo y cifras en JetBrains Mono. Todo el texto cumple AA (lo comprueba la prueba de accesibilidad). El icono de la app pasa a negro con velas blanca y gris.
- **Colores de la interfaz (hasta el 26-09-2026):** los *tokens* del artefacto en `:root`:
  - suelo `#eef1ef`, papel `#ffffff`, hundido `#e5eae7`;
  - tinta `#15201c`, tinta 2 `#3f4b47`, gris `#6a7671`, línea `#d5dcd8`;
  - oro `#b07d12`, sube `#16866a`, baja `#c0453a`;
  - más sus valores oscuros.
  - Modo claro, oscuro o el del sistema, con Tailwind 4 y variables CSS.
  - **Ajuste por contraste (ejecución de 3a, 24-09-2026):** con los valores del artefacto, varios textos del modo claro no llegaban a AA (entre 3,0:1 y 4,4:1 sobre suelo, hundido y los fondos suaves), y la prueba de accesibilidad fallaba. En claro, gris pasa a `#5f6a66`, sube a `#13755d` y baja a `#b34036`, y el texto dorado pequeño usa un *token* nuevo, oro texto `#88600e` (en oscuro, igual que oro). El oro `#b07d12` se mantiene en bordes, barras, foco y titulares grandes (desde 24 px basta 3:1). El modo oscuro y los temas de los gráficos (6.6) no cambian.
- **Fuentes** (paquetes `@fontsource-variable`, servidas desde la app):
  - Unbounded en titulares, sellos, la R del resultado y el veredicto;
  - Archivo en el texto;
  - JetBrains Mono en las cifras, con números tabulares.
  - En el móvil, los titulares van más pequeños, porque Unbounded es muy ancha.
- **Componentes:**
  - shadcn/ui para botones, controles segmentados, paneles desplegables (Sheet en el móvil, Popover en el ordenador), buscador (Command), interruptores y avisos (Toast);
  - Kokonut UI para las transiciones y detalles animados.
  - Todos adaptados a los *tokens* anteriores.
- **Estados:** cada pantalla con datos tiene tres.
  - **Cargando:** siluetas grises con la forma del contenido.
  - **Vacío:** titular, frase y acción; por ejemplo, «Filtros muy estrechos» y «Cambiar filtros».
  - **Error:** qué pasó, qué hacer y «Reintentar».
- **Accesibilidad:**
  - contraste AA;
  - foco visible (en tinta desde el 26-09-2026);
  - todo usable con teclado;
  - botones con nombre;
  - `aria-live` para el resultado y los avisos.

## 8. Datos en el dispositivo, caché y sin conexión

### 8.1 Sesión en curso (IndexedDB)

- **Qué se guarda:** `{id, nivel, filtros, ids, indice, respuestas: {setup: {decision, estado: "pendiente" | "enviada", resultado?}}, creada}`.
- **Continuar tras cerrar:** si el usuario cierra la app, al volver continúa en el mismo setup.
- **Solo una sesión en curso:** empezar otra descarta la anterior.
- **Al salir del resumen** se borran la sesión, sus «antes» precargados y sus resultados.

### 8.2 Precarga y límite de 5

- **La app tiene siempre descargados los 5 siguientes setups sin responder,** contando el actual. Mientras se mira uno, los demás ya están listos.
- **La API impone el límite** (sección 10): no entrega el «antes» de un setup si su posición en la sesión es mayor o igual que el número de respuestas guardadas más 5.
- **Si un setup no se puede cargar** (404), se salta. Si la sesión ya no puede avanzar, la app pasa al resumen.
- **Sin conexión**, el usuario puede responder los setups ya descargados, hasta 5.
- **Pro (fase 2)** podrá descargar sesiones enteras, de hasta 50.
- **Limitación aceptada:** un usuario gratuito podría crear varias sesiones (hasta 20 por hora) y precargar 5 de cada una. El esfuerzo no compensa para un uso normal.

### 8.3 Cola de respuestas

1. Cada respuesta se guarda primero en IndexedDB con el estado «pendiente».
2. Después se envía a `POST /api/respuestas`.
   - **201 o 409:** se guarda el resultado (el 409 del hito 2 devuelve la decisión guardada y el «después») y pasa a «enviada».
   - **Sin conexión, tiempo agotado o 5xx:** sigue pendiente y se reintenta con esperas crecientes (1, 2, 4, 8… hasta 30 s), y al volver la conexión (`online`).
   - **429 por el límite de respuestas por minuto:** espera lo que diga `Retry-After` (ahora exacto, sección 10) y reenvía, **sin mostrar nada al usuario**.
   - **429 por el límite diario:** aviso neutro: «Has llegado al máximo de 500 setups de hoy. Mañana puedes seguir.»
- **Mientras haya resultados pendientes,** la cabecera del ejercicio muestra «N resultados por llegar». Cuando llega uno, aparece un aviso breve con su R, y el resumen lo muestra.

### 8.4 Caché

- **Service worker (Workbox):** precarga el esqueleto de la app, las fuentes, los iconos y `catalogo-resumen.json`. La app abre al instante y sin conexión, y se renueva cuando se publica una versión nueva (aviso «Hay una versión nueva» con «Actualizar»).
- **`/api/*` queda excluido del service worker,** y la API responde con `Cache-Control: no-store` (hito 2). Nada personal ni ningún setup queda en la caché del navegador.
- El resumen del catálogo se pide una vez por visita.

### 8.5 Resumen del catálogo

- **`api/scripts/resumen-catalogo.ts`** lee `fabrica/salida/publico/catalogo/*.json.gz`, que no incluye la reserva, y escribe `app/public/catalogo-resumen.json` con:
  - activos (id, nombre, familia, unidad), tomados de un «antes» de cada activo;
  - estilos;
  - estrategias;
  - un recuento por cada combinación de activo, estilo, estrategia, dificultad, tendencia, volatilidad y sesión.
- **Tamaño:** con 3 activos, como mucho 3.888 combinaciones (unos 20 KB comprimido). Con 26 activos, como mucho unos 150 KB comprimido; si hiciera falta, en el hito 8 se quitaría la dimensión «sesión».
- **Se sube al repositorio** y se regenera cada vez que cambia la salida de la fábrica (`npm run resumen -w api`).
- **Es público y no revela nada:** solo contiene recuentos, sin ids, fechas ni resultados.

## 9. Cuando algo falla

- **Tiempo máximo:** 10 s por petición (`AbortController`).
- **Reintentos:**
  - `GET`: hasta 3, tras 1, 2 y 4 s, ante fallo de red, tiempo agotado o 5xx.
  - `POST /api/respuestas`: los de la cola (8.3). Es seguro porque la API no duplica respuestas.
  - `POST /api/sesiones`: 1 reintento, solo por fallo de red. Una sesión duplicada sin usar solo cuenta en el límite de 20 por hora.
- **401:** se renueva el pase una vez y se repite la petición. Si vuelve a fallar: «Tu sesión ha caducado» y se rehace el acceso.
- **403 `sin_alta`:** se repite el alta (5.1) y después la petición.
- **Errores de la API con código** (sección 10), y el mensaje que ve el usuario:

| Código | Mensaje |
|---|---|
| `sin_setups` (422) | Estado vacío de 5.3 |
| `limite_sesiones` (429) | «Has creado muchas sesiones seguidas. Podrás crear otra en X min.» |
| `limite_descargas` (403) | No se muestra; la app espera a que se registre una respuesta |
| `espera_anterior` (403) | *(Añadido el 2026-11-11.)* Solo en el examen: ese setup espera a que se conteste uno anterior del mismo activo. No se muestra; la app lo pide otra vez al enviar esa respuesta, o lo salta si aquel ya no se va a contestar |
| `acceso_caido` (503) | «El servicio de acceso no responde. Inténtalo en un momento.» (sin cerrar la sesión) |
| `interno` (500), red | «No hay conexión con el servidor» + «Reintentar» |

- **Aviso fijo «Sin conexión»** cuando el navegador está desconectado o fallan las peticiones, con el número de respuestas por enviar.
- **Abrir la app sin conexión:** si la cuenta ya se preparó alguna vez, la app abre igual y se sigue con lo descargado. La primera vez hace falta conexión (alta con Turnstile).
- **Nunca se muestran detalles técnicos.** Los errores inesperados de la app se registran en la consola; Sentry llega en el hito 10.

## 10. Cambios en la API

| Petición | Cambio |
|---|---|
| Todas | **Pasan a `/api/…`:** `/api/yo`, `/api/sesiones`, `/api/sesiones/:sesion/setups/:setup/antes` y `/api/respuestas`. Las rutas sin `/api` devuelven 404. |
| `POST /api/alta` `{turnstile}` | **Nueva.** Verifica el pase de Firebase (sin exigir alta) y el token de Turnstile con `siteverify`: `success`, acción `alta` y nombre de la web esperado. Si todo es correcto, crea la fila en `usuarios`: 201, o 200 si ya existía. Errores: 400 si falta el token y 403 `turnstile` si no es válido. |
| Resto | **`autenticar` ya no crea usuarios:** lee su fila. Si no existe, 403 `sin_alta`. Si cambia `anonimo`, lo actualiza (como antes). |
| `GET …/antes` | **Límite de 5 descargas:** 403 `limite_descargas` si `orden ≥ respondidas + 5`. `respondidas` se cuenta en `respuestas` con el índice único `(sesion, setup)`. Se resuelve en la misma consulta que comprueba la sesión. |
| `POST /api/respuestas` | **La respuesta 201 (y la 409) incluye `direccion`,** la de la estrategia, leída de `setups` en la misma consulta. Así el nivel 2 puede explicar «la estrategia compraba». **`Retry-After` exacto** en el límite por minuto: los segundos hasta que la respuesta más antigua de la ventana cumpla 60 s. |
| Todas | **Los errores añaden un `codigo`:** `{error, codigo}`. Códigos: `peticion` (400/413), `token` (401), `sin_alta`, `turnstile` y `limite_descargas` (403), `no_encontrado` (404), `respondido` (409), `sin_setups` (422), `limite_ritmo`, `limite_sesiones`, `limite_minuto` y `limite_dia` (429), `interno` (500) y `acceso_caido` (503). |

- **Secreto nuevo:** `TURNSTILE_SECRETO`, solo como secreto de Cloudflare en producción.
- **Dependencia inyectable `verificarTurnstile`**, como las claves de Google en el hito 2. En producción llama a `siteverify`; en las pruebas y en local se sustituye.
- **`ORIGEN_APP`** pasa a ser la propia dirección de la app (en local, `http://localhost:8787`, y en desarrollo con Vite, `http://localhost:5173`).
- **No hace falta migración:** el alta usa la tabla `usuarios` del hito 2.
- **Registro:** los 403 `turnstile` y `sin_alta` también se registran (hito 2).

## 11. Seguridad

### 11.1 Cabeceras de la app (`app/public/_headers`)

- `Content-Security-Policy:`
  - `default-src 'self'`
  - `script-src 'self' https://challenges.cloudflare.com`
  - `frame-src https://challenges.cloudflare.com`
  - `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com`
  - `img-src 'self' data: blob:`
  - `style-src 'self' 'unsafe-inline'` (ver la nota de debajo)
  - `font-src 'self'`
  - `worker-src 'self'`
  - `manifest-src 'self'`
  - `object-src 'none'`
  - `base-uri 'none'`
  - `form-action 'self'`
  - `frame-ancestors 'none'`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `Cross-Origin-Opener-Policy: same-origin-allow-popups`, que deja sitio al acceso con Google del hito 5.

**Sin `upgrade-insecure-requests`:** no hace falta, porque todo es de la propia dirección y HSTS ya obliga a HTTPS; además rompería la prueba desde el móvil por la wifi de casa, que va por http.

**Por qué se permiten estilos en línea:**
- Los paneles desplegables y los avisos de shadcn/ui (Radix y `react-remove-scroll`) inyectan etiquetas `<style>` al funcionar.
- Una web estática no puede usar el «nonce» por petición que lo evitaría.
- El riesgo de un estilo inyectado es mucho menor que el de un script, y los scripts siguen limitados a `'self'` y Turnstile.

Si otra librería necesitara relajar la política, se hace el cambio mínimo y se anota aquí el motivo. La prueba de 12.3 falla ante cualquier bloqueo no previsto.

**Fuentes sin `data:` (ejecución de 3a, 24-09-2026):** Vite incrustaba como `data:` los ficheros de fuente más pequeños, y `font-src 'self'` los bloqueaba (lo detectó la prueba de 12.3). No se relajó la política: la compilación ya no incrusta fuentes (`build.assetsInlineLimit` en `app/vite.config.ts`).

### 11.2 Alta y pases

1. En producción, `signInAnonymously` de Firebase.
2. Turnstile, en modo *managed*, con la acción `alta`.
3. `POST /api/alta`.
4. A partir de ahí, el pase de Firebase (válido 1 hora, renovado solo por el SDK) viaja en la cabecera `Authorization` de cada petición. **Nunca va en la dirección web** ni se escribe en registros.

**Datos en el navegador:** el SDK de Firebase guarda la sesión en IndexedDB. La política de contenido y el escapado de React (nunca `dangerouslySetInnerHTML` con datos) son lo que la protege. Las fuentes y librerías van dentro de la app: ningún tercero ve quién la usa.

### 11.3 El «Google de mentira» (solo local)

- **`api/src/indice-local.ts`** genera al arrancar un par de claves RS256 en memoria, nunca guardadas.
- Crea la app con esas claves y con un verificador de Turnstile que acepta el token `local`.
- Añade `POST /api/dev/token {sub}`, que firma pases con el mismo formato que Firebase:
  - emisor `https://securetoken.google.com/<proyecto>`;
  - audiencia `<proyecto>`;
  - 1 hora de validez;
  - `firebase.sign_in_provider = "anonymous"`.
- **Solo lo usa `api/wrangler.local.jsonc`.** `wrangler.jsonc` (producción) apunta a `src/indice.ts`, que no lo importa.
- **En la app,** `acceso/local.ts` y la sustitución de Turnstile solo se incluyen cuando se compila en modo `simulado` (no `local`: Vite carga `.env.local` en todos los modos). La compilación de producción usa `acceso/firebase.ts` y el Turnstile real.
- **Pruebas** (12.2 y 12.3):
  - el Worker de producción responde 404 a `/api/dev/token`;
  - la app compilada para producción no contiene `dev/token` ni el acceso local.
- **El widget real de Turnstile** se prueba antes de publicar con las claves de prueba públicas de Cloudflare, que no necesitan cuenta; necesita internet.

### 11.4 Cuentas de los servicios (3b)

- Verificación en dos pasos en Cloudflare y en Google.
- Firebase:
  - activar solo el acceso anónimo;
  - activar la protección contra la enumeración de emails;
  - limitar la clave pública de la web a la dirección de la app, por dominio.
- **Clave de API de Cloudflare con permisos mínimos** para Workers, D1 y R2 de esta cuenta. El autor la guarda en `api/.env.publicar`, un fichero ignorado por git; **nunca se pega en el chat**.
- Avisos de gasto en Cloudflare.
- Comprobar desde fuera que el bucket de R2 no es público y que no hay listados de carpetas.

## 12. Pruebas

Todas funcionan en local, sin cuentas; solo 11.3 (widget real) necesita internet.

### 12.1 Núcleo

- **Indicadores frente a la fábrica:**
  - un script de la fábrica (`uv run python scripts/referencias_indicadores.py`) aplica `indicadores.py` a las velas de «antes» de 3 setups reales (uno por activo), en 3 temporalidades (M5, H1 y D1);
  - escribe `nucleo/test/referencias/indicadores.json` (las últimas 200 velas de cada serie, menos de 1 MB), que se sube al repositorio;
  - el núcleo tiene que dar lo mismo, con una diferencia relativa menor que 1e-9.
- **Estrategias:** el mismo script exporta ids, nombres, ratios e indicadores de `estrategias.py`, y el núcleo tiene que coincidir.
- **Casos a mano:** series cortas, valores ausentes al principio y RSI con pérdidas nulas (da 100).

### 12.2 API

- Las 63 pruebas del hito 2 (60 más 3 reales), adaptadas a `/api`.
- **Alta:**
  - sin alta → 403 `sin_alta`;
  - Turnstile inválido → 403 `turnstile`;
  - alta válida → 201, y 200 si se repite;
  - tras el alta, el resto de rutas funciona.
- **Límite de descargas:** el 6.º «antes» sin responder → 403 `limite_descargas`; tras una respuesta, se entrega.
- **Resultado:** `direccion` en la respuesta, en los niveles 1 y 2.
- **`Retry-After` exacto:** tras 30 respuestas en 20 segundos vale unos 40, no 60.
- **Errores con `codigo`** en cada caso de la tabla de la sección 10.
- **El Worker de producción no tiene `/api/dev/token`.**

### 12.3 App

- **Lógica** (Vitest):
  - eje de tiempo: solo día y hora, nunca año ni mes, en varias zonas horarias;
  - formato de precios por unidad y decimales;
  - explicación y dificultad;
  - filtro por indicadores → estrategias;
  - contador a partir del resumen;
  - cola: reintentos, 409, `Retry-After` y límite diario;
  - precarga con el límite de 5;
  - temas y colores a mano.
- **Componentes** (Testing Library): barra de decisión, con atajos y bloqueo tras responder; estados de carga, vacío y error; panel de filtros; tarjeta de resultado en los niveles 1 y 2.
- **De extremo a extremo** (Playwright):
  - **Dónde:** contra la app compilada en modo local y servida por el Worker local, con los 35.988 setups del hito 2 y el «Google de mentira».
  - **Tamaños:** ordenador (Chromium) y móvil (WebKit con tamaño de iPhone).
  - **Qué recorre:**
    - sesión completa de 20 en el nivel 1 y otra en el nivel 2, también solo con el teclado en el ordenador;
    - recargar a mitad de sesión y continuar en el mismo setup;
    - sin conexión (Playwright corta la red): se responden los 5 descargados, el 6.º no está disponible, y al volver la conexión llegan los resultados;
    - filtros sin setups: estado vacío;
    - API que no responde (simulada): error y «Reintentar».
  - **Ningún resultado antes de responder:** se inspeccionan todas las respuestas de red y ninguna trae `compra.r`, `venta.r` o velas de «después» antes del `POST /api/respuestas` de ese setup.
  - **Política de seguridad:** ningún bloqueo de CSP en la consola durante todo el recorrido. Las cabeceras de 11.1 llegan en las respuestas de la app.
  - **Accesibilidad:** axe sin fallos graves en cada pantalla.
  - **Producción:** la compilación de producción no contiene el acceso local.

### 12.4 Capturas y pruebas manuales

- **`npm run capturas -w app`** fotografía estas pantallas:
  - Inicio y Entrenar;
  - panel de activos;
  - Ejercicio en los niveles 1 y 2;
  - Resultado y Resumen;
  - Ajustes → Apariencia;
  - los estados de carga, vacío, error y sin conexión.
  - Cada una en móvil y ordenador, en claro y en oscuro.
  - Se guardan en `docs/capturas/hito-3/`, se suben al repositorio y se envían al autor al terminar 3a. Cada hito tendrá su carpeta, para ver la evolución visual.
- **Comparar 20 setups con TradingView** (spec §12, manual):
  - `uv run fabrica auditar --id <id>` lee el registro privado `fabrica/salida/auditoria/setups.csv` y el «antes» del setup;
  - imprime activo, estilo, estrategia, dirección, fecha y hora UTC reales, y los precios de entrada, stop y objetivo;
  - el autor abre TradingView en ese momento y comprueba que las velas coinciden.
- **El autor prueba 3a** en su ordenador y en su móvil por la wifi.

## 13. Publicación (3b)

Lo que haga el autor se hace con una guía paso a paso de Claude.

1. **Cuentas (autor):**
   - Cloudflare, con verificación en dos pasos. Elige el subdominio `algo.workers.dev`, pone la tarjeta para activar R2 y activa los avisos de gasto.
   - Firebase (plan gratuito Spark, sin tarjeta): proyecto, acceso anónimo, protección contra la enumeración de emails y restricción de la clave web.
   - Turnstile: widget para el dominio de la app. La clave secreta se guarda como secreto de Cloudflare con `wrangler secret put`, que la pide sin que pase por el chat.
   - Clave de API de Cloudflare con permisos mínimos, en `api/.env.publicar`.
2. **Configuración (Claude):**
   - `wrangler.jsonc` de producción: D1 y R2 reales, `FIREBASE_PROYECTO`, `ORIGEN_APP` y los ficheros estáticos de `app/dist`;
   - variables de compilación de la app (configuración pública de Firebase y clave pública de Turnstile);
   - migraciones de D1 en remoto.
3. **Subida de setups (Claude, con un script reanudable):** *(cifras al día el 2026-11-29: el catálogo creció en el hito 10)*
   1. **Primero R2**, también la reserva (desde el 2026-11-11): 131.937 «antes» y 131.937 «después», ~4,6 GB, por la API S3.
   2. **Después D1:** 131.937 filas, que con su clave primaria y sus 3 índices son ~660.000 escrituras: **unos 8 días** de 90.000 en el plan gratuito. Después, la reserva del reto diario y del torneo semanal, con el mismo código que la carga local.
   - Ese orden garantiza que nunca se elige un setup sin sus ficheros (pendiente del hito 2).
   - `npm run subir -w @app/api` (plan del 2026-11-29): apunta lo hecho en `api/.subida/`, se para antes de pasarse del día y sigue al siguiente.
4. **Publicación:** `npm run publicar -w @app/api` (se niega con huecos legales, valores sin rellenar o el catálogo a medias; hace `wrangler deploy` y pasa los secretos) y las comprobaciones desde fuera:
   - cabeceras de 11.1;
   - R2 no accesible;
   - `/api/dev/token` → 404;
   - una sesión completa desde el móvil del autor, con la app instalada en la pantalla de inicio (Android e iPhone si es posible).

## 14. Costes

| Servicio | Uso en el hito 3 | Límite gratuito |
|---|---|---|
| Workers | ~41 peticiones de API por sesión de 20 setups; los ficheros de la app no cuentan | 100.000 peticiones al día |
| D1 | Carga: ~660.000 escrituras (una vez, en ~8 días; cifra del 2026-11-29). Uso: ~23 escrituras y unos cientos de lecturas por sesión | 100.000 escrituras y 5 millones de lecturas al día |
| R2 | ~4,6 GB; carga: ~264.000 escrituras (una vez); uso: 2 lecturas por setup | 10 GB, 1 millón de escrituras y 10 millones de lecturas al mes |
| Firebase Auth (Spark) | Cuentas anónimas | Sin tarjeta; no puede cobrar |
| Turnstile | Una verificación por alta | Gratis |
| **Total** | **0 €** | Solo R2 puede cobrar, y solo por encima de sus límites: por eso los avisos de gasto |

## 15. Criterios de éxito

**3a:**
- Todas las pruebas de `nucleo/`, `api/` y `app/` pasan en local, sin cuentas, incluidas las de extremo a extremo en móvil y ordenador.
- Ninguna prueba ve un resultado antes de responder, datos de otro usuario ni un bloqueo de CSP.
- Las capturas están en `docs/capturas/hito-3/` y enviadas al autor.
- El autor ha usado la app en su ordenador y en su móvil, y el aspecto le convence.
- El autor ha comparado setups con TradingView usando `fabrica auditar` (el diseño pide 20).

**3b:**
- La app funciona en `algo.workers.dev`, instalada en el móvil del autor.
- Las comprobaciones desde fuera de la sección 13 pasan.
- Gasto: 0 €, con los avisos de gasto activos.

## 16. Cambios en el spec de fase 1

- §4.4: los colores de los gráficos se personalizan en Ajustes, a mano (los temas se quitaron el 24-09-2026).
- §4.15: el registro opcional y «Borrar mi cuenta» llegan en el hito 5.
- §4.16: Pro incluirá también la descarga de sesiones enteras para usar sin conexión (gratis: 5 setups).
- §6: app y API en un único Worker; se sustituye «App PWA: Cloudflare Pages».
- §10: sin conexión, hasta 5 setups en la versión gratuita. Sentry, en el hito 10.
- §16: el hito 3 se divide en 3a y 3b; el hito 5 incluye el registro; el hito 10, Sentry.
- §17: nueva decisión pendiente, anuncios dentro de la app para usuarios gratuitos (fase 2).
