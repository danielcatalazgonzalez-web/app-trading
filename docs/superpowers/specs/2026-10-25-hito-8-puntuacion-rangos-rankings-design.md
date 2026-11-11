# Hito 8: puntuación, rangos, rankings, apodos y torneo de fondeo

- **Fecha:** 2026-10-25
- **Estado:** escrito tras hablarlo con el autor; pendiente de su visto bueno
- **Parte de:** `2026-09-26-rangos-rankings-competiciones-design.md` (§3 a §5, §7 y §8). Donde este documento y aquel difieran, manda este. Las competiciones (hito 9) siguen en aquel.

## 1. Objetivo

Que la app pique y demuestre nivel desde el lanzamiento: una puntuación tipo ajedrez que se mueve con cada setup, rangos que un jugador al azar no supera, cuatro rankings y un torneo de fondeo ranked de 2 meses con reglas de empresa de fondeo, para quien quiera tomárselo en serio.

**Para quién:** solo los usuarios registrados. El invitado no tiene puntuación, rango ni rankings; lo ve con candado, como Progreso.

**Qué sería un fracaso aunque funcione:**
- que se pueda subir de rango o ganar un ranking respondiendo al azar, diciendo siempre «No entraría» o arriesgando el 10 % y teniendo suerte una tarde;
- que alguien se haga pasar por otro (o por la app) con un apodo parecido;
- que un ranking revele quién está oculto o datos que el usuario no ha decidido enseñar.

## 2. Decisiones del autor (2026-10-25)

> **Cambiado por el spec del 2026-10-29** (`2026-10-29-examen-ranking-design.md`), que manda donde choque: la puntuación y el % de aciertos salen solo del examen, que es igual para todos; Entrenar, el fondeo y el reto diario no puntúan.

| Decisión | Motivo |
|---|---|
| **Todo es solo para registrados.** El invitado no puntúa, y sus respuestas no mueven la dificultad de los setups. | Petición del autor. |
| **Al registrarse, lo jugado como invitado se puntúa en ese momento** (propuesta de Claude, aceptada al no corregirla). Con sus 20 setups de prueba termina la calibración y ve su rango nada más registrarse. | Buen gancho, y no se pierde lo jugado. |
| **El reto de fondeo tiene dos modos:** el **libre** de siempre (riesgo del 0,1 % al 10 %, 30 días, límites de pérdida; con suerte se supera en un día; salirse es perderlo) y el **torneo ranked**, con reglas de empresa de fondeo. Solo el torneo cuenta para el ranking de fondeo. | «Que gane el que gane más con un riesgo medido, y que el grindeo tenga su mérito», «como un modo ranked». |
| **El torneo ranked dura una temporada de 2 meses** y es **una sola cuenta de fondeo por participante,** con las mismas condiciones para todos. Gana quien termina mejor la temporada respetando las normas. | «Dentro del torneo es solo 1 cuenta de fondeo… quien termine mejor, en esos dos meses, respetando las normas, gana». |
| **Normas del torneo:** riesgo del **0,25 % al 2 %** por operación, −5 % al día y −10 % en total, sin objetivo que pare la cuenta, y operar al menos **10 días distintos del calendario real**. | La franja de las empresas de fondeo; «mínimo has tenido que operar 10 días». |
| **Romper un límite o salirse = reto perdido,** vayas como vayas, y fuera de la clasificación. | «Si te sales, no importa cómo vayas, cuenta como perdido». |
| **Cada participante juega su propio mercado** (setups distintos, resultados al momento). | «De eso va el mercado: algunos días lo tendrás más fácil y otros no». |
| **Aviso al inscribirse:** «Si te inscribes en este torneo, no podrás apuntarte a otro hasta que acabe. ¿Estás seguro?». De momento hay un solo torneo, mundial y en UTC; las zonas y horarios se verán según los usuarios. | Petición del autor. |
| **El torneo sustituye al «fondeo competitivo mensual» del hito 9,** que sale de aquel hito. | Es lo mismo con otra duración (propuesta de Claude). |
| **Los demás rankings mantienen su periodo:** puntuación siempre, % de aciertos por mes y reto diario por semana. | «Lo de las ligas de 2 meses es algo aparte». |
| **Apodo:** de 4 a 20 caracteres, letras sin acentos ni ñ, números y guion bajo; único sin distinguir mayúsculas; contra la suplantación, «lo más estricto posible» (§6.2). | Lista del autor. |
| **Cambio de apodo:** uno cada 30 días, controlado por el servidor, con la fecha en que se podrá volver a cambiar. El rango, las estadísticas y el historial se conservan. El apodo viejo queda retenido 30 días. | Lista del autor y propuesta aceptada. |
| **«Ocultarme de los rankings»** en Ajustes. El oculto ve su puesto estimado en privado; los ocultos no cuentan en las posiciones ni en los totales de nadie. | Lista del autor. |
| **Cuenta pública o privada,** en Ajustes; **privada por defecto.** Privada: apodo, rango y la cifra de cada ranking en el que sale. Pública: además, la gráfica de la puntuación, el % de aciertos del mes, los retos de fondeo y el reto diario (§7). | Petición del autor: «que sus pérdidas, saldo, todo en general se pueda ver». |
| **Denuncias, reportes, bugs y moderación a mano:** fuera de este hito; se hablan con la app terminada. El filtro automático de apodos sí entra. | Petición del autor. |
| **Cómo se construye:** todo al día en cada respuesta (§3). | Elegido entre dos formas (§3). |

## 3. Formas de construirlo

1. **Todo al día en cada respuesta (elegida).** Cada respuesta actualiza al momento la puntuación del usuario y la del setup, y unos totales del usuario por periodo (% de aciertos del mes, temporada ranked, semana del reto diario). Los rankings solo ordenan esos totales con índices y se guardan 5 minutos en caché. El «+12» sale al instante y abrir un ranking cuesta poco. Cuesta unas 5 filas escritas por respuesta en vez de 1: el plan gratuito de D1 (100.000 al día) da para unas 20.000 respuestas diarias.
2. **Puntuación al momento y rankings recalculados cada 15 minutos por la tarea programada.** Menos escrituras, pero los rankings llegan tarde y el recálculo crece con las respuestas guardadas; la tarea programada ya va justa de consultas (hito 6, §14).
3. **Todo por lotes** (descartada): la más barata, pero el «+12» dejaría de ser inmediato, que el diseño pide.

## 4. Puntuación (núcleo)

### 4.1 Glicko-2

- Cada usuario registrado tiene una puntuación (empieza en 1500), un margen (350) y una volatilidad (0,06). τ = 0,5.
- Cada setup tiene las suyas **por nivel** (1 y 2). Empiezan según su etiqueta: fácil 1350, media 1500 y difícil 1650, con margen 350.
- **Cada respuesta es una partida contra el setup,** con su propio periodo de Glicko-2 (como los problemas de Lichess): acierto 1, fallo 0 y «Dudo» 0,5. El setup recibe el resultado contrario.
- **Acierto:** el `aciertoDe` que ya existe en `nucleo/src/progreso.ts` (nivel 1: «Entraría» y la estrategia ganó, o «No entraría» y perdió; nivel 2: la dirección elegida ganó, o «No operar» cuando las dos pierden). `null` («Dudo») cuenta como 0,5.
- **Contra el azar, no contra el acierto a secas** (decisión de Claude tras la revisión, 2026-10-25). En el catálogo solo gana alrededor del 40 % de los setups de nivel 1, así que «siempre No entraría» acierta el 60 %. En el nivel 2, quien elige al azar acierta 1 de cada 3. Contado a secas, el primero subiría de Intermedio y el segundo bajaría a Principiante. Por eso la puntuación mide lo mismo que el % de aciertos equilibrado:
  - **Cada partida pesa según su clase,** para que todas las clases pesen lo mismo en total. Las clases son, en el nivel 1, «la estrategia ganó» y «perdió»; en el nivel 2, «ganó la compra», «ganó la venta» y «perdieron las dos». El peso es 1 ÷ (número de clases × frecuencia de la clase en el catálogo de ese nivel); en el nivel 1, unos 1,25 para los ganadores y 0,83 para los perdedores. Glicko-2 lo admite multiplicando la aportación de la partida por su peso.
  - **En el nivel 2, los setups empiezan 400 × log10(2) ÷ g(φ₀) ≈ 180 puntos más arriba** (fácil 1530, media 1680 y difícil 1830), para que un jugador de 1500 que elige al azar tenga 1/3 de acierto esperado. Se divide por g(φ₀), con φ₀ el margen de partida de 350, porque Glicko-2 encoge la diferencia con un rival de margen alto, y al principio cada setup se juega pocas veces (decisión del autor del 2026-10-25 tras la simulación; antes eran 120 puntos, 1470, 1620 y 1770, y el azar del nivel 2 acababa unos 90 puntos por debajo del de nivel 1).
  - Las frecuencias son constantes del núcleo, calculadas con el catálogo, y la simulación las comprueba. Son medias de todo el catálogo, así que no dicen nada de un setup concreto.
  - **Así:** al azar, «siempre No entraría» y «siempre Entraría» se quedan en torno a 1500 en el nivel 1, y el azar del nivel 2 también. Solo sube quien le gana al azar.
- **Fondeo (libre o torneo):** entrar con cualquier riesgo cuenta como «Entraría»; «No entrar», como «No entraría». La puntuación mide si aciertas, no cuánto arriesgas.
- **Inactividad:** por cada día UTC sin jugar, el margen del usuario crece como un periodo vacío de Glicko-2, hasta 350. No se pierden puntos. Los setups no tienen inactividad.
- **Pruebas:** el ejemplo publicado por Glickman (puntuación 1500, margen 200, contra 1400/30, 1550/100 y 1700/300) da 1464,06 / 151,52 / 0,05999.

### 4.2 Qué respuestas puntúan y cuándo

- **Solo la primera respuesta de un usuario a cada setup,** en cualquier modo y nivel. Las siguientes no puntúan.
- **Solo cuando el resultado ya se ha revelado:**
  - entrenamiento y reto de fondeo: al responder;
  - examen: al cerrarlo, en el orden en que se respondió;
  - reto diario: al completar los 5.
- **Invitados:** sus respuestas se guardan sin puntuar. En cuanto la cuenta pasa a registrada (enlazando el invitado), la siguiente petición que toque la puntuación puntúa todas sus respuestas pendientes, en el orden en que se dieron. Si el invitado se fusiona en una cuenta que ya existía, lo suyo no puntúa (§18).
- Cada respuesta puntuada guarda su cambio («+12»), para la revisión y el repaso.
- **Puntuación retroactiva:** al instalar el hito, un script repasa en orden (fecha y id) todas las respuestas guardadas de los registrados con las mismas reglas.

### 4.3 Calibración

- Los 20 primeros setups puntuados sirven para situarte: la app muestra «Calibrando 7/20» en lugar del rango.
- Al terminar aparece el rango con su aviso.
- **Nota (02-11-2026, hito 9, §5 y §6):** calibran las 20 primeras partidas de examen o del torneo semanal. Al empezar una temporada no se vuelve a calibrar: la puntuación se acerca a la mitad a 1500 y el margen sube a 200 como mínimo.

### 4.4 Rangos y divisiones

Como en §4.3 del documento de rangos: Principiante, Intermedio, Avanzado, Experto y Maestro, con divisiones III, II y I, más Leyenda (los 10 primeros del ranking de puntuación que sean al menos Experto; solo entre los que aparecen en él). Los cortes salen de B, A y W = A − B.

- Se puede bajar de división y de rango.
- Hay una prueba de que 1500 cae dentro de Intermedio.

### 4.5 Simulación que fija los cortes

- **Un script del núcleo** (`npm run simular-rangos -w @app/nucleo`) lee los setups reales de `fabrica/salida/` (dificultad del catálogo y resultados del «después») y simula, con Glicko-2 sobre personas y setups:
  - jugadores al azar: en el nivel 1, «Entraría» o «No entraría» al 50 %; en el nivel 2, una de las tres opciones al azar;
  - jugadores que dicen siempre «No entraría» y siempre «Entraría»;
  - jugadores con ventaja: su % de aciertos equilibrado es 5, 10 y 20 puntos mayor que el del azar (55, 60 y 70 % en el nivel 1).
- **La población imita el lanzamiento** (decisión de Claude): 2.000 jugadores (la mitad al azar, un 10 % de cada «siempre», el resto con ventaja), cada uno con setups al azar de todo el catálogo y de los dos niveles. Así cada setup se juega pocas veces y su puntuación se mueve poco, como pasará al principio. La repetición con datos de la beta (hito 12) corrige los cortes con lo real.
- **A** es el valor más alto del percentil 95 de los jugadores sin ventaja (al azar en los dos niveles, «siempre No entraría» y «siempre Entraría») tras 100, 300 y 1.000 decisiones, redondeado hacia arriba. **B** es el valor más bajo de su percentil 5 en esos mismos puntos, redondeado hacia abajo. Así, casi ninguno de ellos llega a Avanzado ni baja a Principiante (decisión del autor del 2026-10-25 tras la simulación: antes solo contaba el azar y se redondeaba al entero más cercano; «siempre» se reparte igual que el azar, así que su comprobación quedaba a cara o cruz, y el redondeo hacia abajo de A metía a alguno de más en Avanzado).
- Las constantes se guardan en el núcleo con sus pruebas:
  - un jugador al azar acaba en Intermedio o por debajo al menos el 95 % de las veces;
  - «siempre No entraría» y «siempre Entraría» tampoco pasan de Intermedio, ni el azar del nivel 2;
  - el jugador con 70 % de aciertos equilibrado llega a Avanzado.
- Se repite con datos reales en la beta (hito 12).

## 5. Rankings

**Nota (02-11-2026, hito 9, §5):** el ranking de Puntuación va por temporadas de 2 meses; las cerradas se pueden consultar.

### 5.1 Reglas comunes

- **Quién sale:** los registrados con apodo, no ocultos y que cumplen los requisitos del ranking.
- **Qué se ve:**
  - los 100 primeros, cada uno con su puesto, apodo (que abre su perfil) y la cifra del ranking;
  - tu fila fija abajo: «Eres el 347 de 2.130».
- **Tu fila si no sales:**
  - registrado sin apodo: «Estarías el 347. Elige un apodo para aparecer»;
  - oculto: «Estarías el 347» (solo lo ves tú);
  - sin cumplir los requisitos: lo que falta («Calibrando 7/20», «Te faltan 4 días para clasificar», «Te faltan 30 decisiones»).
- **Los ocultos, los que no tienen apodo y los que no cumplen** no cuentan en el puesto de nadie ni en el total. Tu puesto estimado se calcula como si estuvieras dentro: 1 + los visibles que van delante; el total, los visibles más tú.
- **Empates:** va delante quien llegó antes a esa cifra (cada total guarda cuándo cambió por última vez).
- **Periodos en UTC:** semana de lunes a domingo, mes natural y temporada de 2 meses (enero-febrero, marzo-abril…). La app muestra cuándo cierra en tu hora local. Se puede ver el periodo anterior.
- **Los periodos cerrados no se congelan** (decisión de Claude): no hay instantáneas ni tarea de cierre. Las listas se leen de los mismos totales, filtrando al leer.
  - Lo que llega tarde suma al periodo al que pertenece: el reto diario del domingo completado el lunes suma a su semana.
  - Quien se oculta o cambia de apodo tras el cierre también cambia en las listas anteriores. Gana la privacidad.
- **El periodo de cada cosa:**
  - % de aciertos: el mes en que la respuesta **puntúa**. Lo de un invitado que se registra cuenta en el mes en que se registra; lo de un examen, en el mes en que se cierra.
  - Reto diario: la semana de la fecha del reto.
  - Fondeo: §8.
- **Caché:** la lista de los 100 primeros de cada ranking y periodo se guarda 5 minutos (caché del Worker). Tu fila se calcula en cada petición con una cuenta sobre un índice.

### 5.2 Los cuatro rankings

> **Cambiado por el spec del 2026-10-29:** quedan tres rankings. El del reto diario se quita; el % de aciertos es el de nivel 2 en los exámenes (respuestas buenas ÷ decisiones, con 90 decisiones de examen en el mes), y la puntuación solo se mueve con el examen.

| Ranking | Periodo | Cifra | Requisitos |
|---|---|---|---|
| **Puntuación** | Siempre | La puntuación actual. Los 10 primeros que sean al menos Experto llevan «Leyenda». | Calibración terminada y haber jugado en los últimos 30 días. |
| **Torneo de fondeo** | Temporada de 2 meses | El % de tu cuenta del torneo: el actual mientras dura y el final al cerrar. Se ven también los días operados. | Estar inscrito, no haber perdido la cuenta y, en la clasificación final, 10 días operados (§8). Mientras dura, quien aún no llega a 10 días sale en la lista con «7 de 10 días». |
| **% de aciertos** | Mes | El % de aciertos equilibrado: (ganadores en los que entraste ÷ ganadores vistos + perdedores que evitaste ÷ perdedores vistos) ÷ 2. En la app, «% de aciertos» con un «?» que lo explica. | En el mes, 100 decisiones de entrenamiento de nivel 1 en setups nuevos (sin contar «Dudo»), con al menos 20 ganadores y 20 perdedores vistos. |
| **Reto diario** | Semana | La suma de R de tus entradas en los retos de la semana, según la fecha del reto. El día que no juegas cuenta 0. | Al menos un reto completado en la semana. |

- **% de aciertos:** cuenta el mes de la respuesta. Un ganador es un setup cuya estrategia ganó (R > 0). Solo cuentan las respuestas que puntúan (primera vez que ves el setup).
- **Reto diario, limitación aceptada** (como en el documento de rangos, §5.3): alguien podría chivar los resultados del día; es el ranking más informal.

## 6. Apodos

### 6.1 Reglas

- De 4 a 20 caracteres: letras a–z o A–Z, números y guion bajo. Se guarda como se escribió y se muestra así.
- **Único** según su forma normalizada (§6.2).
- **Elegir el primero ya pone en marcha el plazo** (decisión de Claude): el siguiente cambio se puede hacer a los 30 días, controlado por el servidor. La respuesta lleva la fecha en que se podrá volver a cambiar («Podrás cambiarlo el 24 nov»), y el formulario la avisa antes de guardar el primero.
- **Retención:** al cambiarlo o borrar la cuenta, el apodo viejo queda bloqueado 30 días para todos los demás, para que nadie lo coja justo después. Su dueño sí puede recuperarlo en ese tiempo, aunque tiene que esperar a su siguiente cambio.
- **Mensajes claros:** «Ese apodo ya está cogido», «Ese apodo no está permitido», «De 4 a 20 letras, números o _».
- **La comprobación mientras escribes** («¿está libre?») tiene su propio límite de peticiones por usuario.
- Cambiar de apodo no cambia nada más: rango, estadísticas e historial siguen en la cuenta. Los enlaces al perfil con el apodo viejo dejan de funcionar.

### 6.2 Contra la suplantación

- **Normalización** antes de comparar:
  - minúsculas y sin guiones bajos;
  - números con forma de letra a su letra: 0→o, 1→i, 3→e, 4→a, 5→s, 7→t, 8→b;
  - la «l» se trata como «i».
- **Único:** dos apodos con la misma forma normalizada no pueden coexistir («Pepe_Trader» y «pepetr4der» son el mismo).
- **Bloqueados:** la forma normalizada no puede **contener** ninguna palabra de la lista, también normalizada:
  - palabrotas en español e inglés;
  - términos reservados: admin, administrador, root, staff, soporte, support, oficial, official, moderador, moderator, equipo, team, ayuda, help, sistema, system;
  - el nombre de la app («leganasalazar» y «ganasalazar»).
- Se aceptan los falsos positivos de buscar por contenido («Ese apodo no está permitido» sin decir qué palabra).

## 7. Privacidad y perfil público

### 7.1 Ajustes

Una sección nueva, «Rankings y privacidad»:
- el apodo, con su campo y la comprobación mientras escribes;
- «Ocultarme de los rankings»;
- «Cuenta pública», con una línea que explica qué se ve.

### 7.2 Perfil público

- Se abre al tocar un apodo, en `/jugador/{apodo}`.
- **Cuenta privada:**
  - el apodo y el rango (o «Calibrando»);
  - la cifra y el puesto de cada ranking del periodo actual en el que sale.
  
  Es lo necesario para comprobar que está ahí.
- **Cuenta pública:** lo anterior, y además:
  - la gráfica de la puntuación;
  - el % de aciertos del mes;
  - los retos de fondeo libres y las cuentas del torneo, con su capital, saldo final, % y cómo terminaron;
  - la racha y el historial del reto diario.
- **Nunca sale:** el email, las sesiones de entrenamiento setup a setup, los exámenes ni los ajustes.
- **«Este perfil no está disponible»:** el mismo mensaje si el apodo no existe, si la cuenta está oculta o si se borró. Así no se distingue un caso de otro. Ocultarse gana a la cuenta pública.
- Pasar de pública a privada oculta todo al momento; la caché de 5 minutos solo guarda listas, nunca perfiles.

### 7.3 Borrar la cuenta

- Se borra todo, también la puntuación y los totales del periodo en curso.
- **En los periodos ya cerrados,** su fila se conserva sin dueño y se muestra como «Cuenta borrada».

## 8. Torneo de fondeo ranked

### 8.1 Inscripción

- **Uno por temporada,** mundial y con horario UTC: enero-febrero, marzo-abril, etc. Se puede inscribir cualquier día de la temporada; quien llega tarde tiene menos días.
- **Solo registrados.** El fondeo ya está cerrado al invitado (hito 5).
- **Al configurar el reto** se elige el modo: «Libre» (como ahora) o «Torneo ranked», con su explicación: «Una cuenta para toda la temporada. Riesgo del 0,25 % al 2 %. Si rompes un límite o te sales, la pierdes».
- **El aviso antes de inscribirse:** «Si te inscribes en este torneo, no podrás apuntarte a otro hasta que acabe, el 28 feb. ¿Estás seguro?», con «Inscribirme» y «Cancelar».
- **Un solo intento por temporada:** quien pierde la cuenta no puede volver a inscribirse hasta la siguiente.
- **Las condiciones son las mismas para todos.** El capital es de 100.000 $, decisión de Claude, y nadie lo elige. El activo y el estilo sí los elige cada uno al inscribirse, como en el reto libre, y quedan fijos toda la temporada.

### 8.2 La cuenta

- **Cada participante juega su propio mercado.** Recibe un periodo real de 2 meses, oculto, del activo y el estilo que eligió, con como mucho 5 setups por día de mercado. Se elige como el periodo de 30 días del reto libre, en el catálogo general.
- **Ve los resultados al momento,** como en el reto libre.
- **El riesgo:** de 0,25 % a 2 % en pasos de 0,05 %. El servidor no acepta otro valor, y el control de riesgo solo ofrece esa franja.
- **Los límites:** −5 % en un día de mercado y −10 % en total. Romper uno, o pulsar «Salir del torneo» (con su confirmación), pierde la cuenta, vaya como vaya. En la clasificación sale «Perdida», sin su %.
- **Sin objetivo:** la cuenta no se para al llegar a +10 %.
- **Al acabarse los setups del periodo** antes del cierre, la cuenta queda terminada con su % y espera a la clasificación final.
- **Sin cierre por inactividad:** la cuenta del torneo sigue abierta hasta el final de la temporada aunque no se juegue.
- **Al cerrar la temporada** (a las 00:00 UTC del día 1 del mes impar), la tarea programada cierra las cuentas que sigan abiertas con su % de ese momento. Es un paso aislado más, como los del hito 6, y se ejecuta una vez cada 2 meses.
- **A la vez:** se puede tener abierta la cuenta del torneo y un reto libre. El reto libre ya no cuenta para ningún ranking, así que no hace falta limitarlo. El índice de «un reto abierto» pasa a ser uno por usuario y modo.

### 8.3 Días operados

- Cuenta cada fecha local en la que entraste en al menos una operación de la cuenta del torneo. «No entrar» no cuenta.
- La zona horaria la manda la app al inscribirse, el servidor la valida (`zonaValida`) y queda fija para toda la temporada. Cambiarla no da días de más.
- Para la clasificación final hacen falta 10. Quien no llega sale al final con «No clasificado: 7 de 10 días».

### 8.4 En la app

- El distintivo «Torneo» en la cabecera de la cuenta, con los días que llevas («Día 7 de 10») y cuándo cierra la temporada.
- Tu puesto actual en la cabecera y en el resultado de cada operación.
- En el historial de retos, la cuenta del torneo con su temporada.
- **Al cerrar,** el resultado con tu % final, el puesto («3.º de 41») y la revisión del periodo, como en el reto libre.
- **Reto libre:** salirse es perderlo, y el historial lo muestra como «No superado». Ya funciona así; no cambia nada.

## 9. Pantallas

- **Barra de navegación:** Inicio · Entrenar · **Rankings** · Perfil (icono de trofeo).
- **Rankings:** cuatro pestañas (Puntuación, Fondeo, Aciertos, Reto diario).
  - Cada una con el periodo actual y el anterior, y cuándo cierra en tu hora.
  - Los 100 primeros y tu fila fija abajo.
  - Para el invitado, solo el candado de siempre («Regístrate gratis para tener rango y salir en los rankings»), sin la lista detrás.
  - La primera visita sin apodo ofrece elegirlo.
- **Inicio:** una tarjeta arriba con tu rango, división y puntuación, o «Calibrando 7/20». Lleva a «Tu rango».
- **Tras cada setup puntuado:** «+12» o «−8» junto al resultado, en el ejercicio y en el reto.
  - En el examen, en la revisión final, por setup y en total.
  - En el reto diario, el total de los 5 en el resultado.
  - En el repaso, el guardado.
- **Cambio de división o de rango:** al subir, un aviso de celebración, con la vibración que ya usa la revelación; al bajar, uno sobrio.
- **Tu rango** (`/rango`):
  - el rango, la puntuación y lo que falta para el siguiente corte;
  - la gráfica de la puntuación, con un punto por día;
  - la escalera de rangos;
  - la frase: «Un jugador al azar se queda en Intermedio. Para pasar de ahí hay que ganarle al azar».
- **Perfil:** tu apodo y rango arriba, con el acceso a «Tu rango».
- **Ajustes:** la sección «Rankings y privacidad» (§7.1).
- **Perfil público** (§7.2).
- **Reto de fondeo:** el modo en la configuración, el aviso de inscripción, el distintivo y el puesto (§8).
- Todo con los estilos y la disposición que ya usa la app: `pagina`, `UNIDAD` y capturas en móvil y ordenador, claro y oscuro.

## 10. Datos y API

### 10.1 Migración 0007

- **Tablas nuevas:**
  - `puntuaciones`: usuario, puntuación, margen, volatilidad, partidas y última partida;
  - `puntuaciones_setups`: setup, nivel, puntuación, margen, volatilidad y partidas;
  - `puntuaciones_dias`: usuario, fecha y puntuación al acabar el día;
  - `aciertos_mes`: usuario, mes, ganadores vistos y cogidos, perdedores vistos y evitados, decisiones, % y cuándo cambió;
  - `torneos_fondeo`: usuario, temporada, la sesión de su cuenta, la zona, el % actual, los días operados, el estado (en curso, terminada, perdida) y cuándo cambió el %;
  - `dias_torneo`: usuario, temporada y fecha, para contar días distintos;
  - `diario_semanas`: usuario, semana, suma de R, retos y cuándo cambió;
  - `apodos_retenidos`: forma normalizada y hasta cuándo.
- **Columnas nuevas:**
  - en `usuarios`: apodo, apodo normalizado (índice único), fecha del último cambio, oculto y pública;
  - en `respuestas`: el cambio de puntuación de esa respuesta (nulo si no puntuó o está pendiente);
  - en `retos_fondeo`: el modo (`libre` o `torneo`). El índice único de «reto abierto» pasa a ser por usuario y modo. Hace falta un motivo de fin nuevo, `fin_temporada`, y como SQLite no deja cambiar un CHECK, se reconstruye la tabla, como en la 0005.
- **Índices:** para ordenar cada ranking por periodo y cifra.
- **Los totales de periodos cerrados** de una cuenta borrada se quedan sin dueño. No llevan clave ajena a `usuarios`.
- **El esquema exacto** lo fija el plan. La migración debe conservar los datos, como la 0005.

### 10.2 Peticiones

| Petición | Qué hace |
|---|---|
| `POST /api/respuestas` | Además de lo de ahora, en los modos que revelan al responder devuelve el cambio de puntuación, la puntuación, el rango y si cambió de división. |
| `GET /api/yo/rango` | Puntuación, rango, división, calibración, lo que falta al siguiente corte y la gráfica. Puntúa antes lo pendiente del invitado recién registrado. |
| `GET /api/yo/apodo/libre?apodo=` | Si un apodo está libre y es válido, con el motivo si no. |
| `PUT /api/yo/apodo` | Elegir o cambiar el apodo. |
| `PUT /api/yo/privacidad` | Oculto y pública. |
| `GET /api/rankings/{puntuacion\|fondeo\|aciertos\|diario}?periodo=actual\|anterior` | Los 100 primeros, tu fila y cuándo cierra. |
| `GET /api/perfiles/{apodo}` | El perfil público según su privacidad, o 404 «no disponible». |
| `POST /api/fondeo` | Acepta el modo. En el torneo, además la zona, y rechaza con 409 a quien ya se inscribió en la temporada. |
| `POST /api/fondeo/{id}/abandonar` | Como ahora; en el torneo, pierde la cuenta. |

- Todo es solo para registrados (403 `solo_registrados` al invitado), también `GET /api/rankings`.
- La excepción es `GET /api/perfiles`, que puede ver cualquiera con sesión, para que un enlace a un perfil funcione también a quien aún no se ha registrado.
- **El cierre del examen y la completación del reto diario** puntúan sus respuestas en orden y devuelven los cambios.
- **Fusión de un invitado:** las respuestas que se mueven llegan sin puntuar y se puntúan después, como las de un invitado que se registra.

### 10.3 Coste

- Unas 5 filas escritas por respuesta: la respuesta, tu puntuación, la del setup, el punto del día y el total del periodo.
- Abrir un ranking: la lista sale de la caché, más una cuenta indexada para tu fila.

## 11. Errores y casos raros

- **Dos respuestas a la vez al mismo setup de distintos usuarios:** la actualización del setup se protege contra pisarse (comprobando que no cambió desde que se leyó, con un reintento). Si aun así choca, se salta la del setup y la del usuario se aplica.
- **Repetir una respuesta** (reintento tras perder el 201): no puntúa dos veces y devuelve el cambio guardado.
- **Un setup visto antes como invitado y luego como registrado:** cuenta la primera respuesta, que se puntúa al registrarse.
- **Cambiar de apodo a la vez desde dos dispositivos:** el índice único decide; el segundo recibe «ya está cogido» o «podrás cambiarlo el…».
- **Una cuenta del torneo abierta al cerrar la temporada:** la cierra la tarea programada con su % (motivo `fin_temporada`). Si la tarea fallara, la siguiente petición sobre esa cuenta la cierra con el % que tenía a la hora del cierre, y responder después del cierre da 409.
- **Inscribirse en los últimos días:** se puede; el aviso dice cuándo acaba, y sin 10 días no clasifica.
- **El periodo de 2 meses no da para la temporada** (pocos setups de ese activo y estilo): la cuenta termina al acabarse los setups, con su %.
- **Una semana o temporada sin nadie que cumpla:** la lista sale vacía con su texto, y tu fila con lo que te falta.

## 12. Pruebas

- **Núcleo:**
  - Glicko-2 con el ejemplo de Glickman;
  - el crecimiento del margen por inactividad;
  - todos los cortes de rangos y divisiones, y Leyenda;
  - la normalización de apodos y los bloqueos («adm1n», «Pepe_Trader» frente a «pepetr4der»);
  - el % equilibrado («siempre No entraría» da el 50 %);
  - las fechas de semana, mes y temporada;
  - las pruebas de la simulación de §4.5.
- **API:**
  - cada setup puntúa una sola vez por usuario;
  - examen y reto diario puntúan solo al cerrar;
  - el invitado no puntúa, al registrarse puntúa lo pendiente y lo fusionado no puntúa (§18);
  - rankings con ocultos, sin apodo y sin requisitos, sin que su presencia se note en el puesto ni el total de otros;
  - empates;
  - periodo anterior;
  - apodo único, normalizado, bloqueado, retenido y el plazo de 30 días;
  - perfil privado, público, oculto y borrado, con el mismo 404 en los tres últimos;
  - torneo:
    - una inscripción por temporada;
    - riesgo fuera de la franja rechazado;
    - romper un límite o salirse pierde la cuenta, y sale «Perdida» sin su %;
    - sin parar en +10 %;
    - sin cierre por inactividad;
    - cierre de la temporada por la tarea programada y por la petición siguiente;
    - días distintos con la zona fija;
    - «No entrar» no suma día;
    - sin 10 días, «No clasificado»;
    - un reto libre abierto a la vez que el torneo;
  - borrar la cuenta deja «Cuenta borrada» en periodos cerrados;
  - la migración conserva los datos;
  - la puntuación retroactiva.
- **App:** cada pantalla nueva con sus estados de cargando, vacío y error; el «+12»; el aviso de subida; la fila propia; el formulario del apodo; los interruptores de privacidad; el torneo con su aviso.
- **De extremo a extremo:**
  - un registrado responde, ve el «+12», termina la calibración y ve su rango;
  - elige apodo y aparece en un ranking;
  - se oculta y desaparece;
  - abre un perfil público y uno privado;
  - inscribirse en el torneo con su aviso, operar y ver su puesto;
  - accesibilidad y capturas de cada pantalla nueva.

## 13. En local

- Aplicar la migración 0007 (`CI=1 npm run bd:local -w @app/api`).
- Ejecutar la puntuación retroactiva (`npm run puntuar-todo -w @app/api`).
- Ejecutar la simulación una vez para fijar los cortes; las constantes se guardan en el código.
- Con un solo usuario registrado en local, los rankings tendrán una fila. El plan incluye un script para sembrar jugadores de prueba con apodos, solo en local, para ver las listas llenas.

## 14. Fuera de este hito

- Las competiciones del hito 9: torneo semanal, ligas, duelos y medallas. El fondeo competitivo mensual deja de existir: lo sustituye el torneo de este hito. Las medallas del torneo de fondeo y la liga aparecerán en el perfil público con el hito 9.
- Torneos por zonas u horarios: se decidirán según los usuarios que tenga la app.
- Las denuncias de apodos, la revisión de cuentas sospechosas y el comando para sacarlas de los rankings (se hablan con la app terminada).
- Los textos legales que explican los apodos públicos y los rankings (hito 11).
- Los avisos push de rangos y rankings.

## 15. Lo que se deja a quien construye

- El esquema exacto de las tablas e índices, y la caché del Worker.
- El reparto de componentes y textos, siguiendo los de la app.
- La gráfica de la puntuación (con la librería de gráficos que ya se usa).
- La lista exacta de palabrotas, partiendo de una lista abierta conocida en español e inglés.
- Cómo sembrar jugadores de prueba en local.

## 16. Resultado (2026-10-26)

- **Hecho en la rama `hito-8`:** las 13 tareas del plan. De la 1 a la 7, con un agente y una revisión por tarea; de la 8 a la 13, en la sesión principal, para gastar menos (petición del autor del 2026-10-26).
- **Pruebas:**
  - núcleo 273;
  - servidor 337;
  - app 522;
  - navegador 125 de 126, más 6 saltadas a propósito. La que falló era un falso aviso de contraste a mitad de la entrada del aviso de rango; se corrigió la espera de `fallosGraves` y pasa;
  - tipos limpios en los tres paquetes.
- **Simulación** (118.800 setups, semilla 20261025):
  - `FRECUENCIAS` = {1: gana 0,404, pierde 0,596; 2: compra 0,413, venta 0,404, ninguna 0,183};
  - `CORTES` = {b: 1381, a: 1634} (W = 253);
  - el nivel 2 empieza 180 puntos más arriba.

  Decisión del autor tras el primer intento:
  - redondear hacia fuera;
  - A y B, de todos los jugadores sin ventaja;
  - el desfase del nivel 2, con g(φ₀).
- **En local:**
  - la migración 0007 está aplicada;
  - `npm run puntuar-todo -w @app/api` puntuó 6.991 respuestas guardadas;
  - `npm run sembrar-rankings -w @app/api` siembra 40 jugadores de prueba, que hacen falta para las pruebas del navegador y las capturas.
- **Capturas:** `docs/capturas/hito-8/`, con Rankings, el torneo, «Tu rango», el perfil público, Ajustes y la configuración del torneo, en móvil y ordenador, claro y oscuro.
- **Lo aplazado** está en el registro del plan, en las líneas «minor (deferred)». Lo principal:
  - el final del torneo no enseña el puesto ni «No clasificado» (la API del final no lo trae);
  - al volver a abrir el resultado del reto diario, ya no sale el total de puntos de los 5 (llega con la navegación);
  - las listas de rankings tardan hasta 5 minutos en reflejar a quien se oculta (solo la fila propia va al momento);
  - `apodos_retenidos` no purga los caducados.

## 17. El competitivo (cambio del 2026-10-27)

Tras ver el hito en local, el torneo cambia así. Donde choque con §8 o §9, manda esto.

1. **Nombre.** En la app se llama «Competitivo»: la opción del reto de fondeo, la pestaña de Rankings y su distintivo. Por dentro sigue siendo `torneo` (modo, tipo de ranking y tablas). La ruta pasa a `/fondeo/competitivo`.
2. **Setups.** *(Cambiado el 2026-11-11, decisión del autor: salen del grupo de competición, `reserva = 1`, que Entrenar no sirve.)* No se eligen activos ni estilo: la cuenta saca al azar setups **difíciles** de todos los activos, de intradía y swing mezclados, sin los ya vistos ni los de un examen o reto abiertos. Cada participante tiene su propia lista, en orden de fecha y sin dos del mismo activo que se solapen (como en el libre). Como mucho 500 setups; si se acaban, la cuenta termina (`fin_mes`, «Se acabaron los setups de tu cuenta») y sigue en el ranking. Para inscribirse tiene que haber al menos 50.
3. **Indicadores.** Lo único que cada uno cambia son los indicadores del gráfico, como en el resto de la app.
4. **El día.** El límite diario (−5 %) va por el día real del jugador, en la zona fijada al inscribirse, no por el día del mercado del setup. El límite total es fijo: 90.000 $ (el capital menos un 10 %), suba lo que suba el saldo.
5. **Puntos.** El ranking se ordena por **puntos = rentabilidad − ½ × peor caída**, los dos en %. La peor caída es lo máximo que ha bajado el saldo desde el más alto que tuvo (que empieza en el capital). Empate: quien llegó antes. Cada fila enseña los puntos, la rentabilidad, la caída, los días operados y los setups jugados.
6. **Clasificar.** Mientras dura la temporada sale todo el que sigue en pie. Al cerrarla solo cuentan quienes jugaron al menos **50 setups** (también los «No entrar») en al menos **10 días distintos** con alguna entrada; los demás quedan «No clasificado».
7. **Inicio.** Con una cuenta abierta, Inicio enseña su puesto, sus puntos, la rentabilidad y lo que le falta para clasificar, junto a la tarjeta del reto de fondeo. Sin cuenta, invita a inscribirse.

## 18. Lo fusionado no puntúa (cambio del 2026-10-28)

La auditoría del 2026-10-28 (§3.2) vio que una cuenta puede fusionar todos los invitados que quiera y quedarse solo con los que salieron bien, y así inflar los rankings. Decisión del autor (opción a): lo que llega de un invitado al fusionarlo en una cuenta que ya existía no cuenta para los rankings, solo para el historial y Progreso.

1. **Respuestas.** Llegan con `puntua = 0` («no puntúa»): no juegan partida, así que no cuentan para la puntuación, la de los setups ni el % del mes. Y su setup ya no puntúa nunca: si Entrenar lo vuelve a sacar (cuando no quedan sin ver), esa respuesta tampoco cuenta.
2. **Retos diarios.** Llegan marcados (`diarios_jugados.fusionado = 1`, migración 0009), y el total de la semana no los suma, aunque la cuenta termine uno que el invitado dejó a medias. Siguen en el historial y en la racha.
3. **Enlazar** el invitado (registrarse sin cuenta previa) no cambia: lo pendiente puntúa como antes.
4. **Queda fuera:** jugar el reto diario con un invitado para ver los resultados antes de jugarlo con la cuenta no necesita fusión (opción c de la auditoría, sin decidir).
