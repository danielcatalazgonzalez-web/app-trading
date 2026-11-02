# Hito 9: temporadas, torneo semanal, duelos y medallas

- **Fecha:** 2026-11-01
- **Estado:** escrito tras hablarlo con el autor; pendiente de su visto bueno
- **Parte de:** `2026-09-26-rangos-rankings-competiciones-design.md` (§3, hito 9; §6 y §8). Donde choquen, manda este documento, que también cambia lo indicado del spec del hito 8 (`2026-10-25-…`) y del de rankings solo del examen (`2026-10-29-…`), sección 15.

## 1. Para qué

Que la app pique y que la gente vuelva, con un rango que se gana como en un juego competitivo («como en Rainbow Six», en palabras del autor):

- **Temporadas:** el rango se reinicia cada 2 meses y hay que volver a subir. Te quedas una insignia con el rango más alto al que llegaste.
- **Torneo semanal:** los mismos 20 setups para todos, uno por activo; gana quien mejor decide, no quien tuvo mejor mercado. Cuenta para el rango como el examen.
- **Duelos por enlace:** retar a un amigo por WhatsApp. El amigo puede jugar sin cuenta: es la puerta de entrada de gente nueva.
- **Medallas:** para los mejores del torneo y del Competitivo.
- **El azar siempre juega:** en cada tabla aparece lo que habría sacado alguien eligiendo al azar. Es el lema de la app («¿Le ganas al azar?») y da un rival aunque haya poca gente.

## 2. Objetivos, no objetivos y lo que lo estropearía

**Objetivos**

- Temporadas de 2 meses con reinicio suave del rango e insignia de temporada.
- El torneo semanal, que mueve el rango y el % de aciertos como el examen.
- Duelos de 10 setups por enlace, también con invitados sin registro.
- Medallas del torneo y del Competitivo, e insignias, en el perfil y en el perfil público.
- La pestaña Competir y lo nuevo de Inicio, con sus avisos.
- Cinco pendientes que encajan aquí (§13).

**No objetivos**

- Ligas: no hay una escalera aparte; el rango hace de liga (decisión del autor).
- El fondeo competitivo mensual: ya lo sustituyó el Competitivo del hito 8.
- Torneos privados, torneos creados por usuarios, chat, seguir a otros, rankings por país, premios.
- Medidas contra trampas basadas en el dispositivo o la IP.

**Lo que lo estropearía aunque funcione**

- Que se pueda ver o deducir un resultado del torneo o de un duelo antes de su cierre, por cualquier ruta.
- Que se suba de rango o se gane una medalla con suerte o eligiendo al azar.
- Que algo que no sea el examen o el torneo semanal mueva la puntuación o el % de aciertos.
- Que el reinicio de temporada borre la historia: la temporada anterior tiene que poder verse tal como acabó.
- Un premio que no sea una medalla (Ley 13/2011 del juego).

## 3. Decisiones del autor (2026-11-01)

| Decisión | Motivo |
|---|---|
| **Rangos como en Rainbow Six:** temporadas de 2 meses; al empezar, el rango se reinicia «algo más abajo»; insignia del rango más alto alcanzado. | «Que se reinicie el rango cada 2 meses». |
| **Las temporadas del rango son las del Competitivo** (enero-febrero, marzo-abril…, en UTC). | Una sola idea de «temporada» en la app (propuesta de Claude, aceptada). |
| **Sin ligas.** Lo que el diseño original llamaba ligas lo hacen los rangos. | El autor entendió «ligas» como rangos; dos escaleras confunden. |
| **El torneo semanal cuenta para el rango y el % de aciertos, como el examen.** Cambia la decisión del 2026-10-29 («solo el examen»). | «Quien quede entre los mejores, que vaya subiendo el rango». El torneo cumple lo que se pedía al examen: igual para todos y sin chivatos. |
| **Torneo:** 20 setups de nivel 2 (uno por activo; eran 30, cambiado tras la revisión del spec para que ningún gráfico delate a otro), los mismos para todos, de la reserva, de lunes a domingo (UTC); gana quien suma más R. | Propuesta de Claude, aceptada («la primera me gusta»). |
| **En el torneo, lo no contestado al cierre cuenta como fallado** para el rango y el % (y 0 R en la clasificación), como en el examen. | Que no compense contestar solo los setups con buena pinta («dale»). |
| **Duelos:** 10 setups de nivel 2, 48 horas, por enlace, el rival puede ser un invitado; no cuentan para el rango. | Propuesta de Claude, aceptada. |
| **Medallas:** oro, plata y bronce para los 3 primeros del torneo y de cada temporada del Competitivo, solo si quedan por encima del azar (en el Competitivo, con puntos positivos). | Que una medalla nunca sea gratis, aunque jueguen tres. |
| **El azar sale en las tablas** del torneo y de los duelos, sin ocupar puesto. | El lema de la app; rival con poca gente. |
| **Barra:** Inicio · Entrenar · Competir · Rankings · Perfil. | Diseño original (§8 del documento de rangos). |
| **Entran los cinco pendientes** de §13. | «Dale con todo, a tope». |

## 4. Restricciones

- **D1 (plan gratuito):** unas 50 consultas por petición (cada sentencia de un lote cuenta), como mucho 100 parámetros por consulta y 100.000 filas escritas al día.
- **CPU del Worker:** 10 ms por petición en el plan gratuito.
- **Una sola tarea programada,** cada 15 minutos, que ya va justa de consultas (hito 6, §14). Lo nuevo entra como pasos aislados, idempotentes y por tandas, y lo que no llegue a hacer lo hace la siguiente petición que lo necesite (como el cierre del Competitivo).
- **Sin datos de producción:** no hay nada que convertir; los datos locales de prueba pueden rehacerse.
- **CSP:** sin orígenes de fuera; nada de imágenes del servidor.
- **Sin premios ni pagos:** solo medallas e insignias.

## 5. Temporadas y rango

### 5.1 La temporada

- Dura 2 meses y coincide con la del Competitivo: T1 = enero-febrero … T6 = noviembre-diciembre, en UTC (`periodoDe("temporada", …)` del núcleo). Cambia a las 00:00 UTC del día 1 del mes impar.
- **Lo que puntúa cuenta en la temporada en que puntúa** (como el % en el mes): un examen cerrado o un torneo puntuado ya en la temporada nueva cuenta en la nueva.

### 5.2 El reinicio

- Al empezar una temporada, la puntuación de cada usuario recorre la mitad del camino hasta 1.500: `nueva = 1500 + (vieja − 1500) × 0,5`. Ejemplos: 2.200 (Maestro III) → 1.850 (Avanzado I); 1.300 (Principiante) → 1.400 (Intermedio III).
- **El margen sube** a un valor fijo si estaba por debajo, para que las primeras partidas de la temporada muevan más y quien es bueno recupere su sitio enseguida. El valor lo elige el constructor con la simulación del núcleo (punto de partida: 200).
- **No hay que volver a calibrar:** las partidas jugadas se conservan. Quien aún calibraba sigue calibrando.
- **Con suerte no se sube:** el reinicio acerca todo a 1.500, que es donde se queda el azar, así que no rompe la regla de que un jugador al azar no pasa de Intermedio (las pruebas de la simulación deben seguir pasando).
- La fracción (0,5) y el margen son constantes del núcleo, juntas con las demás de este hito (§14).

### 5.3 La insignia

- Al cerrar una temporada, cada usuario que haya terminado la calibración y jugado al menos una partida en ella se queda una insignia: **el rango y la división más altos que alcanzó en esa temporada** («Temporada nov-dic 2026: Experto II»). Si acabó la temporada como Leyenda, la insignia es «Leyenda».
- Se ve en su perfil y en el perfil público, también con la cuenta privada (sale de una clasificación pública).

### 5.4 El ranking de Puntuación y Leyenda

- El ranking de Puntuación pasa a ser **de la temporada**, con la actual y la anterior, como los demás rankings. La anterior se lee de lo guardado al cerrarla (la puntuación final de cada uno), así que se ve tal como acabó.
- Requisitos, sin cambios: calibración terminada y haber jugado (examen o torneo) en los últimos 30 días; para la temporada anterior, haber jugado en ella.
- **Leyenda:** los 10 primeros de la temporada que sean al menos Experto.

### 5.5 Cómo se hace

- **Al cambiar de temporada,** un paso de la tarea programada guarda, por cada usuario con puntuación, su puntuación final y la máxima de la temporada, y aplica el reinicio. Es idempotente.
- **Por si la tarea no llega:** al leer o puntuar a un usuario cuya fila sea de una temporada anterior, se guarda su temporada y se reinicia antes de nada.
- **La máxima de la temporada** se lleva al día al puntuar (solo con la calibración terminada).

### 5.6 En la app

- **«Tu rango»:** la temporada («Temporada nov-dic · acaba en 23 días»), el mejor rango de la temporada y las insignias de las anteriores. La gráfica enseña la temporada en curso.
- **Primera visita tras el reinicio:** un aviso sobrio con la insignia ganada y el rango con el que empiezas («Nueva temporada: empiezas en Avanzado I»).
- **Rankings › Puntuación:** «Temporada actual» y «Temporada anterior», con cuándo cierra en tu hora.

## 6. Qué cuenta para el rango y el % de aciertos

- **Juegan partida de Glicko:** las respuestas del examen y del torneo semanal, solo la primera vez que se ve cada setup (como ahora) y solo cuando su resultado se ha revelado: el examen al cerrarlo; el torneo, al cerrarse la semana.
- **No juegan:** Entrenar, el reto diario, el fondeo (libre y Competitivo) y los duelos. Se guardan como «no puntúa», como ahora.
- **El % de aciertos (nivel 2):** respuestas buenas ÷ decisiones del mes, del examen y del torneo. El requisito del ranking pasa a «90 decisiones de examen o torneo en el mes»; su «?» lo explica.
- **Calibración:** las 20 primeras partidas, de examen o de torneo.

## 7. Torneo semanal

### 7.1 Reglas

- **Uno cada semana,** de lunes a las 00:00 a domingo a las 23:59 (UTC). La app enseña el cierre en tu hora. La semana que no juegas no pierdes nada.
- **Quién:** los registrados con apodo que no se han ocultado. El invitado no puede.
- **Los setups:** 20 de nivel 2 (Comprar, Vender o No operar), los mismos para todos y en el mismo orden, cada uno de un activo distinto y variados en estilo y dificultad. Salen de la reserva de competiciones (§7.4), así que nadie los ha visto.
- **Indicadores:** libres, como en el examen. No se elige nada más.
- **Inscripción:** al contestar el primer setup. Antes, un aviso: «Te comprometes a los 20: lo que no contestes antes del domingo a las 23:59 (en tu hora, …) contará como fallado».
- **Pausar:** se puede dejar y seguir otro día, y contestar en cualquier orden, como en el examen. No hay «Terminar ahora»: lo que quede sin contestar se resuelve al cierre.
- **Un solo intento** por persona y semana.
- **Mientras dura,** nadie ve ningún resultado, ni R ni aciertos, por ninguna ruta (respuestas, historial, Progreso, perfil, «Tu rango»). Solo cuántos juegan y cuántos han terminado.

### 7.2 Clasificación

- **Cifra:** la suma de R de tus decisiones. Comprar suma la R de la compra; Vender, la de la venta; «No operar» y lo no contestado, 0.
- **Empate:** va delante quien contestó antes su último setup.
- **El azar** sale en su sitio, sin número de puesto (§9).
- **Qué se ve:** los 100 primeros y tu fila («4.º de 37»). Los puestos y las medallas se fijan al cerrar, entre los participantes visibles en ese momento; quien se oculte después desaparece de la lista y su número queda sin usar (decisión de Claude: así cuadran con las medallas).
- **Tras el cierre:** tu puesto, tus R, tus aciertos, los puntos que ganas o pierdes para el rango y la revisión de los 20, con lo que hizo la gente en cada setup (el % que compró, vendió o no operó), como en el reto diario. Se pueden ver los torneos anteriores.

### 7.3 Al cerrar

- **Lo no contestado:** una respuesta «sin_respuesta» (R 0) por cada setup sin contestar, como en el examen (spec del 2026-10-29, §4.3): una partida perdida con peso 1 y una decisión fallada en el %; no sale en Progreso ni en el repaso.
- **El rango:** las respuestas del torneo se puntúan como las de un examen cerrado, en el orden en que se dieron. Por los límites de D1 no se puede hacer para todos a la vez: la tarea programada los va puntuando por tandas, y la primera petición de cada usuario que toque la puntuación se adelanta (`puntuarPendientes`). El usuario ve el cambio al abrir el resultado. Limitación aceptada: hasta que le toca, la puntuación de un participante que no vuelve a la app es la de antes del torneo (decisión de Claude).
- **Las medallas** (§10) y el azar se fijan en el paso de cierre de la tarea programada; la primera lectura del torneo cerrado lo hace si la tarea aún no ha pasado.
- **Los setups del torneo** no vuelven nunca al catálogo general, como los del reto diario.

### 7.4 La reserva de competiciones

- **Lo que no puede pasar:** que algún gráfico o «después» que se pueda ver mientras dura el torneo enseñe lo que pasó tras un setup del torneo. Cada gráfico enseña 400 velas por temporalidad (unos 2 años en diario), así que dos setups del mismo activo se delatan entre sí, y cualquiera que terminara pronto podría chivarlo. Hay una prueba que lo comprueba.
- **Cómo se consigue** (decisión de Claude, como la reserva del reto diario del hito 6, §5):
  - **un solo setup por activo en cada torneo;**
  - **un bloque propio por activo, el más reciente de la reserva 2,** justo después del bloque del reto diario y antes de la reserva del certificado (`reserva = 1`). El reto diario, Entrenar, el examen, el fondeo y los duelos sacan setups de antes, así que sus gráficos no llegan a él. Los gráficos del torneo sí enseñan el futuro de retos diarios aún no servidos; se acepta, porque el reto diario ya no puntúa ni tiene ranking;
  - cada activo se sirve en orden de `momento`, semana a semana, como el reto diario: cuando sale un setup, los anteriores de su activo ya se revelaron;
  - el «después» que se enseña al cerrar se recorta en el siguiente setup del mismo activo (`recorteDespues`), y en la frontera con el bloque del reto diario se deja el mismo margen de quemados que hoy.
- **Cuántos:** el plan mide con el catálogo cuántos setups hacen falta para al menos un año de torneo y de reto diario juntos, y amplía la reserva 2 hacia atrás si no llegan (hoy, 220 por activo y unos 4.000 libres). No hay datos de producción, así que se puede rehacer.
- Nunca salen en Entrenar, el examen, el fondeo ni los duelos, y nunca vuelven al catálogo general.
- Los setups de cada semana se eligen una sola vez (al empezar la semana o al pedirlos el primero) y quedan fijos, con una mezcla de dificultades parecida a la del catálogo.

## 8. Duelos

- **Quién reta:** un registrado con apodo, aunque esté oculto. «Retar a alguien» crea un enlace `/duelo/{código}`, con un código imposible de adivinar, para mandarlo por WhatsApp o donde quiera (botón de compartir del móvil; en el ordenador, copiar el enlace).
- **El enlace** abre una página con «pepetrader te reta a 10 setups. ¿Le ganas?», las reglas en una línea y el botón para jugar.
- **Los setups:** 10 de nivel 2 del catálogo general que el retador no haya visto, al azar.
- **El rival:** el primero que lo acepte, sea registrado o invitado; no el propio retador. Si no tiene cuenta, la app le crea un invitado como hoy; **esos 10 no le gastan sus 20 setups de prueba** (decisión de Claude). Al acabar, se le invita a registrarse.
- **Plazo:** 48 horas desde que se crea. El retador juega cuando quiera dentro del plazo.
- **Resultados:** nadie ve ninguno hasta que terminan los dos, o hasta que caduca. Al caducar, lo que cada uno no contestó suma 0 R. Si solo uno llegó a jugar, queda «sin rival» y ese ve los suyos; si nadie jugó, desaparece de la lista.
- **Mientras está abierto,** sus setups no les salen ni al retador ni al rival en ningún otro modo, como ya pasa con los de un examen abierto.
- **Gana quien suma más R.** Puede haber empate. En la tabla final salen los dos y el azar, y la revisión de los 10 con la decisión de cada uno.
- **Un setup ya visto:** si uno de los dos ya había visto alguno de los 10 antes del duelo (el rival, sobre todo), ese setup no cuenta para ninguno de los dos (decisión de Claude).
- **Revancha:** con un toque, un duelo nuevo con 10 setups nuevos para el mismo rival: le sale en Competir y en su enlace.
- **Límite:** como mucho 10 duelos abiertos por persona como retador.
- **No cuentan** para el rango ni el %. Sus respuestas sí marcan los setups como vistos. Tu balance (ganados, empatados y perdidos) sale en Competir; no en el perfil público (decisión de Claude).
- **Cuenta borrada:** el otro ve «Cuenta borrada».

## 9. El azar en las tablas

- **Su cifra** es lo que sacaría de media alguien que elige al azar entre Comprar, Vender y No operar: la suma, setup a setup, de `(R de la compra + R de la venta + 0) ÷ 3`. En los duelos, sin los setups anulados.
- **Dónde sale:** en la clasificación del torneo y en el resultado de cada duelo, en su sitio por cifra, sin número de puesto y con su propio estilo.
- **Para qué sirve:**
  - para las medallas, que exigen quedar por encima del azar;
  - para los textos: «Le ganaste al azar por 5,8 R», «Ninguno le ganó al azar».
- **El 33 %** del azar en el % de aciertos sale de `PCT_AZAR_NIVEL2` del núcleo (§13).

## 10. Medallas

- **Torneo semanal:** oro, plata y bronce para los 3 primeros, cada uno solo si su cifra está por encima de la del azar. Si el 2.º no le gana, solo hay oro.
- **Competitivo:** oro, plata y bronce para los 3 primeros clasificados de la temporada (50 setups en 10 días, como ya exige el hito 8), cada uno solo con puntos positivos. Se dan al cerrar la temporada.
- **Se ven** en tu perfil y en el perfil público, también con la cuenta privada: cuántas de cada y la lista con su torneo o temporada y su puesto («Oro · Torneo semanal 3-9 nov · 1.º de 37»).
- **Se guardan al cerrar** y no cambian después, aunque el ganador se oculte o cambie de apodo. Al borrar la cuenta se borran con ella.

## 11. Pantallas

- **Barra:** Inicio · Entrenar · Competir · Rankings · Perfil (icono de Competir a elegir, distinto del trofeo de Rankings).
- **Competir** (`/competir`), una tarjeta por cosa:
  - **Torneo semanal:** cuánto falta para el cierre, cuántos juegan y cuántos han terminado, tu progreso («12 de 20») y «Empezar» o «Seguir»; cerrado, tu puesto y «Ver resultado».
  - **Tu rango:** rango, puntuación y la temporada, que lleva a «Tu rango».
  - **Competitivo:** como la tarjeta de Inicio del hito 8.
  - **Duelos:** los pendientes y en curso, tu balance y «Retar a alguien».
  - **Medallas:** cuántas de cada.
  - Sin apodo: lo pide, como Rankings. Oculto: el torneo explica que hay que dejar de estar oculto para jugarlo. Invitado: el candado de siempre.
- **Torneo:** el aviso de inscripción, el juego (como el examen, sin resultados), el resultado del cierre (puesto, R, puntos de rango, la tabla con el azar) y la revisión de los 20. Torneos anteriores, accesibles desde el resultado.
- **Duelo:** crear y compartir el enlace; la página del enlace para el rival; el juego (sin resultados); la espera («Esperando a pepetrader · quedan 31 h»); el resultado con la tabla, la revisión y «Revancha».
- **Inicio:** la tarjeta del torneo de la semana y la de los duelos pendientes, junto a las que ya hay.
- **Rankings:** las tres pestañas de ahora; Puntuación, por temporada (§5.4).
- **Perfil y perfil público:** medallas e insignias (§5.3 y §10).
- **El final del Competitivo:** el puesto y «No clasificado» (§13).
- Todo con los estilos y la disposición que ya usa la app (`pagina`, `UNIDAD`, mayúscula inicial), con estados de cargando, vacío y error, y capturas en móvil (393×852) y ordenador, claro y oscuro.

## 12. Avisos al móvil

- **«Ya están los resultados del torneo»:** el lunes, a quien jugó el torneo.
- **«Tu rival ha terminado el duelo»:** cuando el otro termina y el duelo se cierra.
- Dentro del máximo de 2 al día del hito 6 y con los mismos permisos. Si un día ya van 2, el aviso se queda sin mandar (decisión de Claude).

## 13. Pendientes que entran

1. **`T.examen.sinSetups`:** quitar que los setups vistos hace 6 meses vuelven a salir.
2. **% de aciertos del perfil público:** solo con 90 decisiones en el mes (el requisito del ranking); antes, «12 de 90 decisiones».
3. **`PCT_AZAR_NIVEL2`:** la app usa la constante del núcleo en vez de escribir 33 y 90 a mano.
4. **El tope de consultas al crear un examen:** con los difíciles agotados, crear un examen a escala puede pasar de 40 consultas (y de 50 si además quedan pocos medios: un 500 en vez del 422). Un solo recorrido del índice para difíciles y medios.
5. **El final del Competitivo:** enseña el puesto («3.º de 41») y «No clasificado: 7 de 10 días» (aplazado en el hito 8, §16).

## 14. Datos y API (resumen)

El esquema exacto lo fija el plan. Una migración nueva (0013), que conserva los datos.

- **Tablas nuevas:**
  - torneos de cada semana: semana, los 20 setups, la cifra del azar y si está cerrado;
  - participantes de cada torneo: semana, usuario, sesión, suma de R, contestados, cuándo contestó el último y el puesto final (sin clave ajena a `usuarios`, para que una cuenta borrada quede como «Cuenta borrada»);
  - duelos: código, retador, rival, setups, creado, caduca, estado y resultado de cada uno;
  - medallas: usuario, tipo (torneo o Competitivo), periodo, puesto y cifra;
  - temporadas de rango: usuario, temporada, puntuación final, máxima y si fue Leyenda.
- **Columnas nuevas:** en `puntuaciones`, la temporada de la fila y la máxima de la temporada.
- **Sesiones de tipo `semanal` y `duelo`:** `sesiones` tiene un CHECK con los tipos, así que se reconstruye como en la 0005.
- **Nombres por dentro:** el torneo semanal se llama `semanal` en el código y la base de datos, porque `torneo` ya es el Competitivo.
- **Peticiones** (las formas exactas, del plan):
  - un resumen para Competir;
  - empezar o seguir el torneo de la semana; su clasificación (actual y anteriores) y tu resultado;
  - crear un duelo, verlo por su código, aceptarlo, la revancha y tus duelos;
  - `GET /api/rankings/puntuacion?periodo=actual|anterior`, por temporada;
  - `GET /api/yo/rango` y `GET /api/perfiles/{apodo}`, con la temporada, las insignias y las medallas.
  - Las respuestas siguen entrando por `POST /api/respuestas`, sin revelar nada del torneo ni del duelo hasta su cierre.
- **Tarea programada** (pasos nuevos, aislados e idempotentes):
  - lunes: cerrar el torneo de la semana anterior (azar, puestos, medallas, «sin_respuesta») y puntuar por tandas a sus participantes;
  - día 1 del mes impar: cerrar la temporada de rango (insignias y reinicio), junto al cierre del Competitivo, que añade sus medallas;
  - caducar los duelos vencidos (también al leerlos).
- **Constantes del hito** juntas en el núcleo: 20 setups del torneo, 10 del duelo, 48 horas, 10 duelos abiertos, 3 medallas, la fracción del reinicio y el margen de temporada.
- **Coste:** cada respuesta del torneo escribe unas 3 filas; el cierre, unas 25 por participante (puntuación). Cabe de sobra en la beta.

## 15. Cambios en otros documentos

- **Spec de fase 1, §16:** el hito 9 queda como «temporadas, torneo semanal, duelos y medallas», sin ligas.
- **Documento de rangos (2026-09-26):** nota de que las ligas no se hacen y de que manda este documento en el hito 9.
- **Spec del hito 8:** nota en §5 (Puntuación, por temporada) y en §4.3 (calibración con examen o torneo).
- **Spec del 2026-10-29:** nota en §2 y §4.2: el torneo semanal también cuenta.

## 16. Pruebas

- **Núcleo:** el reinicio (ejemplos de §5.2), la insignia (máxima de la temporada y Leyenda), la cifra del azar, la clasificación con empates, las fechas de temporada y semana; la simulación sigue cumpliendo que el azar no pasa de Intermedio, también con un reinicio por medio.
- **API:**
  - antichivatos ampliada: ningún resultado del torneo ni de un duelo sale antes de su cierre, por ninguna ruta;
  - el torneo: los mismos 20 para todos, uno por activo, uno por semana, sin invitados, ocultos ni usuarios sin apodo; lo no contestado como fallado; la clasificación con el azar y los empates; los puntos de rango tras el cierre (por la tarea y por la petición del usuario), sin puntuar dos veces; medallas solo por encima del azar; el cierre idempotente;
  - la temporada: lo guardado al cerrar, el reinicio por la tarea y por la petición, el ranking anterior y Leyenda por temporada;
  - el % y la calibración con examen y torneo;
  - los duelos: el límite de 10, aceptar una sola vez, el invitado sin gastar sus 20 de prueba, el setup visto anulado, la caducidad, «sin rival», la revancha y que no cuentan para el rango;
  - la reserva no sale en los demás modos;
  - las medallas del Competitivo;
  - medallas e insignias en el perfil privado y público, y lo que pasa al borrar la cuenta;
  - los cinco pendientes;
  - la migración conserva los datos.
- **App:** Competir en todos sus estados; el aviso de inscripción; el resultado con el azar; el duelo de punta a punta; el aviso de nueva temporada; «Tu rango» con la temporada; medallas e insignias en los perfiles.
- **De extremo a extremo:** un torneo completo con su cierre (con un reloj o una orden de cierre solo en local), un duelo por enlace con un invitado sin registro, accesibilidad y capturas de cada pantalla nueva.

## 17. En local

- Aplicar la migración 0013 (`CI=1 npm run bd:local -w @app/api`).
- Una forma de cerrar a mano un torneo y una temporada en local, para probar sin esperar al lunes ni al día 1.
- Ampliar `sembrar-rankings` (o un script hermano) con torneos cerrados, medallas, insignias y duelos, para ver las listas llenas y hacer las capturas.

## 18. Fuera de este hito

- Ligas, torneos privados o creados por usuarios, chat, seguir a otros, rankings por país y premios.
- Torneos por zonas u horarios.
- Denuncias, moderación y la revisión de cuentas sospechosas.
- Los textos legales: las bases de las competiciones van en el hito 11.

## 19. Lo que queda al constructor

- El esquema exacto, los índices y las cachés.
- El margen de temporada (con la simulación).
- Cómo se eligen los 20 de la semana dentro de la reserva, cuidando la variedad, y si hace falta agrandarla.
- Cómo se reparte el trabajo de los cierres entre la tarea programada y las peticiones.
- Los textos, los iconos y el reparto de componentes, siguiendo los de la app.
- La forma de cerrar a mano en local y la semilla.

## 20. Orden

Cuatro partes, cada una con sus commits:

1. **Temporadas:** reinicio, insignias, el ranking de Puntuación por temporada y «Tu rango».
2. **Torneo semanal:** reserva, juego, cierre, clasificación con el azar, puntuación al cierre, sus medallas y Competitivo con su tarjeta; Inicio.
3. **Duelos:** crear, enlace, invitado, cierre, revancha y avisos.
4. **Medallas del Competitivo, perfiles, avisos del torneo y los cinco pendientes.**

Al final, las pruebas y el e2e completos, las capturas, un solo revisor de toda la rama y la pregunta de la fusión.

## 21. Resultado (2026-11-02)

- **Hecho en la rama `hito-9`:** las 14 tareas del plan, en la sesión principal y sin un agente por tarea (petición del autor), con un solo revisor al final.
- **Pruebas:**
  - núcleo 286;
  - servidor 421;
  - app 591;
  - navegador: en la pasada entera, 135 pasaron, 3 fallaron y 6 se saltaron a propósito. Los dos del reto diario eran un localizador que ahora también encontraba el enlace del torneo en Inicio: se arregló (e26780e) y pasan. «Recargar a mitad de sesión» falló una vez en ordenador y sola pasa (intermitente; el hito 9 no toca Entrenar). Tras la revisión final se repitieron el torneo, el duelo, el reto diario y la accesibilidad de Competir: pasan;
  - tipos limpios en los tres paquetes.
- **Margen de temporada:** `MARGEN_TEMPORADA` se queda en 200. En la simulación, el reinicio lleva a cada jugador a mitad de camino de 1500 y el azar sigue en Intermedio.
- **Reserva del torneo:** 60 setups por activo, apartados de la cola del reto diario. En local quedan 1.260 libres para el torneo (63 semanas de 20) y 2.380 para el reto diario (476 días).
- **Lo que cambió al construirlo:**
  - **Tarea programada:** en cada pasada hace solo el primer mantenimiento que tiene trabajo, por orden de urgencia: temporada de rango, cuentas y medallas del Competitivo, preparar, cerrar y avisar del torneo, caducar duelos, borrar invitados y, lo último, puntuar el torneo. Si la pasada acaba de preparar retos, el mantenimiento espera a la siguiente. Todo junto, el lunes pasaba de las ~50 consultas que D1 admite por ejecución. Ahora, con todo pendiente, ninguna pasada del torneo pasa de 26 consultas, y la que borra invitados llega a 37.
  - **Puntuación del torneo:** la tarea marca de una vez a quien ya puntuó al entrar en la app y puntúa a uno por pasada (96 al día). El aviso del lunes no espera a que acabe.
  - **Cierre del torneo:** cuenta desde las respuestas lo que suma cada participante y lo que eligió la gente, aunque se hubiera perdido una suma.
  - **Aviso del torneo:** sale de 9 a 22 en la zona de cada uno y una sola vez. Si ese día ya van 2 avisos, se queda sin mandar (§12).
  - **Duelo de un invitado:** ve el resultado con la invitación a crear cuenta, no con «Revancha», porque retar pide cuenta.
  - **Examen:** cada tramo del índice trae ya si el setup está visto. Con casi todo visto, crear un examen bajó de 67 consultas a menos de 40 (pendiente 4).
- **En local:**
  - la migración 0013 está aplicada;
  - `npm run sembrar-competir -w @app/api`, después de `sembrar-rankings`, deja en blanco el torneo de esta semana y siembra la semana pasada cerrada, las insignias de dos temporadas y medallas. No siembra duelos, porque solo los ven sus dos jugadores;
  - para cerrar a mano el torneo o una temporada, la tarea programada se lanza con la hora que se quiera (`api/README.md`).
- **Capturas:** `docs/capturas/hito-9/`, en móvil y ordenador, claro y oscuro:
  - Competir;
  - el torneo: aviso, juego, terminado y resultado;
  - el duelo: creado, invitación, juego, espera y resultado;
  - «Tu rango»;
  - un perfil con medallas e insignias;
  - Inicio.
- **Revisión final** (un revisor, Opus 5.5, de toda la rama): ningún fallo crítico. Se arreglaron tres importantes, cada uno con su prueba en rojo y luego en verde (0f11c39 y c77cdfd):
  - la tarea retrasaba días el aviso del lunes y la caducidad de los duelos en cuanto había unas decenas de participantes;
  - una pasada con duelos caducados e invitados llegaba a 53 consultas;
  - si fallaba la suma tras guardar una respuesta del torneo, el participante la perdía para siempre.

  Y cinco menores (0f11c39 y 2010033): el balance de duelos solo contaba los 40 últimos; el título «Sin rival» decía «nadie lo aceptó» aunque el rival no jugara; «Retar a alguien» no decía por qué no se podía (sin apodo, por ejemplo); «Tu rango» no reiniciaba la temporada al leer antes de la tarea; y «Semana anterior» salía siempre. Además, un duelo que ya terminaron los dos se cierra al verlo.
- **Lo aplazado:**
  - en los duelos, «ya visto» solo cuenta lo contestado antes de aceptar: no se anula un setup que esté a medias en una sesión de Entrenar abierta, ni lo que contestó un invitado si se fusiona a mitad de duelo. Los duelos no cuentan para el rango; el arreglo sería calcular los anulados al cerrar;
  - si una semana no hay torneo (la reserva se acabó), la tarjeta de Competir pierde el enlace al resultado de la anterior;
  - §7.3 decía que la primera lectura cierra el torneo si la tarea aún no ha pasado. Se quedó en un 404 hasta que la tarea lo cierra, unos 15 a 30 minutos, algo más un lunes con cambio de temporada;
  - durante la semana, «juegan · han terminado» puede quedarse corto si falla una suma; el cierre lo recalcula todo.
