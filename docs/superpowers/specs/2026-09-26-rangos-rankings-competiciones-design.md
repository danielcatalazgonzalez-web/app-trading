# Rangos, rankings y competiciones (documento de diseño)

- **Fecha:** 2026-09-26
- **Estado:** borrador para revisión del autor
- **Parte de:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md`. Añade dos hitos nuevos, el 8 y el 9, después del reto de fondeo (hito 7). Donde este documento y los anteriores difieran, manda este.
- **Nota (25-10-2026):** el hito 8 se concreta en `2026-10-25-hito-8-puntuacion-rangos-rankings-design.md`, que manda sobre este en lo que difieran. El fondeo competitivo mensual (§6.4) deja de existir: lo sustituye el torneo de fondeo ranked de 2 meses del hito 8.
- **Nota (02-11-2026):** el hito 9 se concreta en `2026-11-01-hito-9-competiciones-design.md`, que manda sobre este en lo que difieran. Las ligas no se hacen: el rango por temporadas de 2 meses hace ese papel. El torneo semanal, los duelos y las medallas cambian como dice allí.

## 1. Objetivo

Que la app tenga pique y comunidad desde el lanzamiento: una puntuación tipo ajedrez con rangos, cuatro rankings y cuatro competiciones.

El autor quiere conseguir cuatro cosas a la vez (26-09-2026):
- **que la gente vuelva:** subir de rango, no perder el puesto, ascender de liga;
- **competir con otros:** torneos, ligas, fondeo competitivo y duelos;
- **demostrar nivel:** un rango que no se consigue por suerte ni con trampas;
- **atraer usuarios:** duelos por enlace, medallas y rankings que se comparten.

**Regla de fondo, coherente con el lema:** un jugador que responde al azar se queda en Intermedio. Para llegar a Avanzado hay que ganarle al azar de verdad (sección 4.4).

## 2. Decisiones

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-09-26 | **Rankings y competiciones pasan de la fase 5 a la fase 1, todo antes del lanzamiento.** | Petición del autor. Por eso las ligas y los torneos tienen que funcionar bien con poca gente (sección 6). |
| 2026-09-26 | **Dos hitos nuevos después del fondeo:** 8 (puntuación, rangos y rankings) y 9 (competiciones). Los antiguos 8, 9 y 10 pasan a ser 10, 11 y 12. | Dependen de las cuentas (hito 5), del reto diario (hito 6) y del fondeo (hito 7). |
| 2026-09-26 | **Puntuación tipo ajedrez online (Glicko-2, como los problemas de Lichess), actualizada al momento.** | Elegida frente a una dificultad fija por setup (se inflaría diciendo siempre «No entraría») y frente a un recálculo diario (se pierde el «+12» al momento). |
| 2026-09-26 | **Seis rangos:** Principiante, Intermedio, Avanzado, Experto y Maestro, cada uno con divisiones III, II y I, más Leyenda. | Se sube a menudo, lo que engancha, y los rangos altos significan algo. |
| 2026-09-26 | **Los cortes entre rangos salen de una simulación:** el 95 % de los jugadores al azar se queda en Intermedio o por debajo. | Que el rango demuestre nivel y case con «¿Le ganas al azar?». |
| 2026-09-26 | **Cuatro rankings:** puntuación, fondeo, % de aciertos y reto diario. | Petición del autor. |
| 2026-09-26 | **Ranking de fondeo:** suma del % de los retos terminados en el mes. | Con «el mejor reto del mes», casi todos los que lo superan empatarían en torno al 10–11 %, porque el reto se para en +10 %. Se mide en % para que no gane quien elige más capital. |
| 2026-09-26 | **% de aciertos equilibrado:** la media entre los ganadores que cogiste y los perdedores que evitaste. | Quien dice siempre «No entraría» o responde al azar se queda en el 50 %. |
| 2026-09-26 | **Cuatro competiciones:** torneo semanal, ligas semanales, fondeo competitivo mensual y duelos. | Petición del autor. |
| 2026-09-26 | **En las competiciones con los mismos setups para todos (torneo, fondeo competitivo y duelos), nadie ve resultados hasta que cierran.** En el fondeo competitivo se aplica la recomendación «a ciegas», que el autor aceptó al dar el visto bueno a la parte 3. | Si no, el primero en terminar podría chivar «sí, no, no, sí…». |
| 2026-09-26 | **En listas y competiciones públicas solo aparecen los registrados con apodo,** nunca su nombre ni su email. Cualquiera puede ocultarse. | Privacidad, y hacer trampas con cuentas nuevas se vuelve más difícil. |
| 2026-09-26 | **Sin premios en dinero ni inscripciones de pago:** solo medallas. | Los concursos con premio pueden entrar en la ley del juego (Ley 13/2011). Además, la fase 1 es gratuita. |
| 2026-09-26 | **Barra de navegación desde el hito 5.** Tiene Inicio, Entrenar y Perfil; Rankings se añade en el hito 8 y Competir en el 9. | Petición del autor: «más menús». Con examen, progreso y cuenta, la app ya no cabe en una sola pantalla de inicio. |
| 2026-09-26 | **El plan de cada hito se escribe al llegar a él.** | Se apoya en código que todavía no existe (hitos 5 a 7). |

## 3. Alcance

**Hito 8: puntuación, rangos y rankings**
1. **`nucleo/`:** Glicko-2, rangos y divisiones, % de aciertos equilibrado y la simulación que fija los cortes (sección 4.4).
2. **`api/`:** puntuación al responder, apodos, los cuatro rankings y el perfil público.
3. **`app/`:** pestañas Rankings y Perfil, el «+12» tras cada setup, la pantalla «Tu rango» y el aviso al subir.
4. **Puntuación retroactiva:** al activarla se repasan en orden todas las respuestas guardadas. La tabla `respuestas` ya tiene lo necesario (decisión, `r_compra` y `r_venta`).

**Hito 9: competiciones**
Torneo semanal, ligas, fondeo competitivo, duelos, medallas, la reserva de competiciones y la pestaña Competir.

**No incluye:** ligas o torneos privados entre amigos (salvo los duelos), torneos creados por los usuarios, chat, seguir a otros usuarios, premios y rankings por país.

## 4. Puntuación y rangos

### 4.1 Cómo se calcula

- **Método:** Glicko-2.
  - Cada persona tiene una puntuación (empieza en 1500), un margen de duda y una volatilidad.
  - Cada setup tiene las suyas, por separado para el nivel 1 y el nivel 2.
- **Cada respuesta es una partida contra el setup:** acierto = 1, fallo = 0 y «Dudo» = 0,5 (empate). El setup recibe el resultado contrario, así que los setups que casi todos aciertan acaban siendo fáciles y dan pocos puntos.
- **Acierto en el nivel 1:** «Entraría» y el setup ganó, o «No entraría» y perdió.
- **Acierto en el nivel 2:** la dirección elegida ganó, o «No operar» cuando las dos direcciones pierden.
- **Fondeo:** entrar con cualquier riesgo cuenta como «Entraría».
- **Puntuación inicial de los setups,** según su etiqueta de dificultad: fácil 1350, media 1500 y difícil 1650. Después se ajustan solas con las respuestas de todos.
- **Cada setup puntúa solo la primera vez que una persona lo ve,** en cualquier modo.
- **Con resultado oculto** (examen, torneo, fondeo competitivo y duelos), la puntuación se aplica al cerrar, en el orden en que se respondió. En el reto diario se aplica al completar los 5.
- **Todo lo calcula la API con el núcleo.** La app solo lo muestra (regla de oro del spec de fase 1).

### 4.2 Calibración

- Los 20 primeros setups sirven para situarte. La app muestra «Calibrando 7/20» en lugar del rango.
- Al terminar la calibración aparece el rango, con su aviso.
- **El invitado no llega a terminarla:** tiene 20 setups de prueba (hito 5, ampliado el 2026-10-12). Encaja con que solo los registrados salgan en los rankings; su puntuación sigue contando y la conserva al registrarse.

### 4.3 Rangos y divisiones

Los cortes se expresan con dos valores de la simulación (4.4):
- **B:** el percentil 5 de los jugadores al azar;
- **A:** el percentil 95 de los jugadores al azar;
- **W = A − B.**

| Rango | Tramo | Divisiones |
|---|---|---|
| Principiante | por debajo de B | III, II y I, en tramos de W/3 entre B − W y B; por debajo de B − W, III |
| Intermedio | de B a A | III, II y I, en tramos de W/3 |
| Avanzado | de A a A + W | III, II y I, en tramos de W/3 |
| Experto | de A + W a A + 2W | III, II y I, en tramos de W/3 |
| Maestro | desde A + 2W | III, II y I, en tramos de W/3; por encima de A + 3W, I |
| Leyenda | los 10 primeros del ranking de puntuación que sean al menos Experto | sin divisiones |

- La puntuación inicial (1500) tiene que caer dentro de Intermedio. Hay una prueba que lo comprueba.
- Se puede bajar de división y de rango.

### 4.4 Cortes fijados por simulación

- **Un script del núcleo simula una población** sobre los setups reales del catálogo, con sus resultados y etiquetas de dificultad. La componen:
  - jugadores al azar;
  - jugadores que dicen siempre «No entraría»;
  - jugadores con ventaja (aciertan más de lo esperado en varios grados).
- Personas y setups se actualizan con Glicko-2, como en la app.
- **B y A** son los percentiles 5 y 95 de la puntuación de los jugadores al azar tras 100, 300 y 1.000 decisiones. De cada uno se toma el valor más exigente.
- Las constantes resultantes se guardan en el núcleo, con una prueba: «un jugador al azar acaba en Intermedio o por debajo al menos el 95 % de las veces».
- **La simulación se repite con las respuestas reales de la beta** antes del lanzamiento (hito 12).

### 4.5 Inactividad

- Con el tiempo sin jugar crece el margen de duda (Glicko-2), pero no se pierden puntos.
- Tras 30 días sin jugar desapareces del ranking de puntuación hasta que vuelvas a jugar.

### 4.6 En la app

- **Cabecera e Inicio:** rango y puntuación, o «Calibrando 7/20».
- **Tras cada setup:** «+12» o «−8» junto al resultado. En los modos con resultado oculto, en la revisión final.
- **Cambio de división o de rango:** un aviso de celebración al subir y uno sobrio al bajar.
- **Pantalla «Tu rango»:**
  - rango, puntuación y lo que falta para el siguiente corte;
  - gráfica de la puntuación (un punto por día);
  - la frase: «Un jugador al azar se queda en Intermedio. Para pasar de ahí hay que ganarle al azar».

## 5. Rankings

### 5.1 Reglas comunes

- **Quién sale:** solo los registrados con apodo que no se han ocultado.
- **Qué se ve:** los 100 primeros y tu propia fila fija abajo: «Eres el 347 de 2.130».
- **Sin registro, sin apodo u oculto:** «Estarías el 347. Regístrate y elige un apodo para aparecer».
- **Periodos en UTC** (semana de lunes a domingo y mes natural). La app muestra cuándo cierra en tu hora local.
- **Empates:** va delante quien llegó antes a esa cifra.
- **Caché:** las listas y las posiciones se recalculan como mucho cada 5 minutos, para no gastar lecturas.
- **Periodos cerrados:** se puede ver el anterior.

### 5.2 Los cuatro rankings

| Ranking | Periodo | Qué mide | Requisitos |
|---|---|---|---|
| **Puntuación** | Siempre | La puntuación actual. Los 10 primeros que sean al menos Experto son Leyenda. | Calibración terminada y haber jugado en los últimos 30 días. |
| **Fondeo** | Mes | La suma del % final de todos tus retos de fondeo terminados en el mes. Los que pierdes restan. | Al menos un reto terminado en el mes. |
| **% de aciertos** | Mes | El % de aciertos equilibrado en Entrenamiento, nivel 1 (5.3). | 100 decisiones en el mes, con al menos 20 setups ganadores y 20 perdedores vistos. |
| **Reto diario** | Semana | La suma de R de tus entradas en los retos de la semana, de lunes a domingo según la fecha del reto. El día que no juegas cuenta 0. | Al menos un reto completado en la semana. |

### 5.3 Detalles

- **Fondeo:**
  - Solo se puede tener un reto de fondeo abierto a la vez. Así no se pueden dejar abiertos los que van mal y terminar solo los que van bien.
  - Un reto cuenta en el mes en que termina.
  - Abandonarlo lo termina con el % que tenga en ese momento.
  - Un reto que pasa 30 días sin jugarse se cierra solo con su %.
- **% de aciertos equilibrado** = (ganadores en los que entraste ÷ ganadores vistos + perdedores que evitaste ÷ perdedores vistos) ÷ 2.
  - Solo cuentan los setups nuevos. «Dudo» no cuenta.
  - En la app se llama «% de aciertos», con un «?» que lo explica.
- **Reto diario, limitación aceptada:** el reto diario enseña los resultados al completarlo (hito 6), así que alguien podría chivárselos a quien juegue más tarde ese mismo día. Es el ranking más informal. Si se ven abusos, se cambiaría el reto diario para revelar los resultados al acabar el día.

## 6. Competiciones

### 6.1 Reglas comunes

- **Quién juega:** los registrados con apodo que no se han ocultado. La excepción es el invitado a un duelo, que puede jugar sin registrarse (6.5).
- **Setups:** salen de la reserva de competiciones (6.6), salvo en los duelos.
- **Resultados:** nadie ve ninguno hasta que la competición cierra. Al cerrar llegan la clasificación, la revisión de cada setup y los cambios de puntuación.
- **Poca gente:** el torneo, las ligas y el fondeo competitivo se celebran aunque haya un solo participante, y el puesto siempre se muestra con el total: «1.º de 3 participantes».
- **Medallas:** oro, plata y bronce para los 3 primeros del torneo y del fondeo competitivo. Se ven en el perfil.

### 6.2 Torneo semanal

- Uno automático cada semana, de lunes a las 00:00 UTC a domingo a las 23:59 UTC.
- 30 setups de nivel 1, iguales para todos y variados en activo, estilo y dificultad.
- **Inscripción:** al responder el primer setup del torneo.
- Se puede pausar y seguir otro día. Los setups que queden sin responder al cerrar cuentan como «No entraría».
- **Clasificación:** la suma de R de los setups en los que entraste («Dudo» cuenta como no entrar). En caso de empate, va delante quien terminó antes.

### 6.3 Ligas semanales

- **Seis ligas,** con nombres provisionales: Papel, Demo, Minorista, Profesional, Institucional y Ballena. Todo el mundo empieza en Papel.
- **Grupos de hasta 30 personas de la misma liga.** Te asignan uno al responder tu primer setup nuevo de la semana.
- **Puntos de liga por cada setup nuevo, en cualquier modo:** 10 por acierto, 5 por «Dudo» y 2 por fallo.
  - En los modos con resultado oculto, cada setup da 5 puntos al responderlo, sin mirar si aciertas. Así no se revela nada antes de tiempo.
  - El límite diario de setups (500) ya impide sumar puntos sin fin.
- **Cierre, el domingo a las 23:59 UTC:**
  - En un grupo de 5 personas o más: sube el 20 % de arriba (como mínimo 1) y baja el 20 % de abajo. En Papel no se baja y en Ballena no se sube.
  - En un grupo de menos de 5: sube el primero si tiene puntos, y no baja nadie.
  - La semana que no juegas conservas tu liga.

### 6.4 Fondeo competitivo mensual

- **Uno cada mes.** El servidor fija los activos (de 1 a 3) y el estilo de ese mes, rotando entre los disponibles.
- **Las mismas condiciones para todos:**
  - cuenta de 100.000 $;
  - el mismo periodo real de 30 días, oculto;
  - los mismos setups en orden cronológico, como mucho 5 por día de trading.
- **Decisiones:** como en el fondeo (hito 7): no entrar, o entrar con un riesgo libre del 0,1 % al 10 % del saldo (cambiado el 2026-10-16; antes, 0,5, 1 o 2 %). Con riesgos tan altos, el ranking tendrá que decidir si limita el riesgo o lo pondera: se decide al llegar al hito 9.
- **A ciegas:**
  - No se ve ningún resultado ni el saldo hasta que cierra el mes.
  - Los límites (pérdida diaria del 5 % y total del 10 %) se aplican por detrás. Si rompes uno, tu reto termina en ese punto con el % que tenías, pero la app te deja responder hasta el final para no revelar nada.
- **Sin objetivo:** no se para en +10 %. Gana quien acaba con más %.
- **Un solo intento por persona.** Se puede empezar cualquier día del mes y pausar; lo que quede sin responder al cerrar cuenta como no entrar.
- **Al cerrar:** la curva de tu saldo, dónde habrías roto un límite, la clasificación y las medallas.

### 6.5 Duelos

- **Quién reta:** un registrado con apodo. La app crea un enlace, `/duelo/{código}`, con un código imposible de adivinar, para mandarlo por WhatsApp o donde quiera.
- **Setups:** 10 de nivel 1, elegidos del catálogo general entre los que el retador no ha visto. Si el invitado ya vio alguno (muy raro), lo juega igual, pero ese setup no cuenta para su puntuación.
- **Plazo:** 48 horas desde la creación. El retador puede jugar en cuanto lo crea.
- **Resultados:** nadie ve ninguno hasta que terminan los dos o caduca el duelo. Esto también cierra una trampa: jugar el duelo con una segunda cuenta para averiguar los resultados y luego aceptarlo con la principal.
- **Gana quien suma más R.** Puede haber empate. Si caduca con un solo jugador, queda «sin rival» y ese jugador ve sus resultados.
- **Revancha:** crea un duelo nuevo entre los mismos dos.
- **El invitado puede jugar sin registrarse.** Aparece como «Invitado», y al acabar se le invita a registrarse para conservar su rango. Así llega gente nueva.
- **Límite:** 10 duelos abiertos por persona, para evitar el spam.

### 6.6 Reserva de competiciones

- **Nueva marca en la tabla `setups`: `reserva = 2`.** La marca 1 ya es la reserva del certificado de la fase 2.
- **Contiene dos cosas:**
  - setups sueltos para los torneos y el reto diario (ver cambios en el hito 6, sección 11);
  - meses enteros de cada activo y estilo, para el fondeo competitivo.
- **Mientras están reservados,** esos setups nunca salen en Entrenamiento, examen, fondeo normal ni duelos.
- **Cuando cierra la competición** vuelven al catálogo general (`reserva = 0`). Quien ya los jugó no puntúa con ellos otra vez.
- **Tamaño:** lo fija el plan del hito 9 con el catálogo que haya entonces. El objetivo es que dé para al menos un año de competiciones sin repetir.

## 7. Trampas y privacidad

### 7.1 Contra las trampas

- En las listas y competiciones públicas solo aparecen cuentas registradas: una por cuenta de Google o email, con Turnstile y los límites de peticiones que ya existen.
- Con los mismos setups para todos, los resultados se ocultan hasta el cierre, y esos setups salen de la reserva de competiciones.
- Cada setup puntúa una sola vez por persona.
- Mínimos: la calibración, las 100 decisiones del % de aciertos y los 30 días de actividad.
- **Señales raras:**
  - Una cuenta queda marcada para revisión si tiene un % de aciertos equilibrado del 70 % o más con 200 decisiones o más (con datos reales es casi imposible), o si su puntuación sube de forma anómala.
  - El autor lo revisa con un comando y puede sacar esa cuenta de los rankings y las competiciones.
- **Todo lo calcula el servidor.**

### 7.2 Apodos y privacidad

- **Apodo:**
  - de 3 a 20 caracteres (letras, números y guion bajo);
  - único, sin distinguir mayúsculas;
  - con filtro de palabras ofensivas en español e inglés;
  - sin nombres que suplanten a la app ni a su equipo («admin», «soporte», el nombre de la app);
  - se puede cambiar una vez cada 30 días.
- **Perfil público:** apodo, rango, liga y medallas. Nada más.
- **«Ocultarme de los rankings»,** en Ajustes: dejas de salir en las listas y no puedes entrar en el torneo, las ligas ni el fondeo competitivo. Los duelos siguen funcionando.
- **«Borrar mi cuenta»** lo borra todo. En las clasificaciones ya cerradas, su fila pasa a llamarse «Cuenta borrada».
- **Textos legales** (hito 11):
  - la privacidad explica los apodos públicos y las clasificaciones;
  - hay unas bases de las competiciones: sin premios, sin pago y con las reglas de esta sección.

## 8. Pantallas y navegación

- **Barra de navegación** (abajo en el móvil y a la izquierda en el ordenador): Inicio · Entrenar · Competir · Rankings · Perfil. Llega en el hito 5 con Inicio, Entrenar y Perfil; Rankings se añade en el hito 8 y Competir en el 9.
- **Inicio:** rango y puntuación, más tarjetas del reto de hoy, el torneo de la semana, tu puesto en la liga y los duelos pendientes.
- **Competir:** torneo, liga, fondeo competitivo y duelos, con el botón «Retar a alguien».
- **Rankings:** las cuatro pestañas, el periodo actual y el anterior, los 100 primeros y tu fila.
- **Perfil:**
  - apodo, rango y gráfica, medallas y liga;
  - el progreso del hito 5;
  - el acceso a Ajustes.
- **Perfil público:** se abre al tocar un apodo.
- **Enlace de duelo:** «{apodo del retador} te reta a 10 setups. ¿Le ganas?», con el botón para jugar sin registrarse.
- **Primera visita a Rankings o Competir sin apodo:** pide registrarse y elegir apodo.
- **Notificaciones,** dentro del máximo de 2 al día del hito 6:
  - resultados del torneo o del fondeo competitivo listos;
  - has subido de liga;
  - tu rival ha terminado el duelo.

## 9. Datos y API

Aquí va solo un resumen; el esquema exacto lo pone el plan de cada hito.

### 9.1 Tablas nuevas (D1)

| Tabla | Contenido |
|---|---|
| `puntuaciones` | usuario, puntuación, margen, volatilidad, partidas y fecha de la última partida |
| `puntuaciones_setups` | setup, nivel, puntuación, margen, volatilidad y partidas |
| `puntuaciones_dias` | usuario, fecha y puntuación: un punto por día, para la gráfica |
| `estadisticas_mes` | usuario, mes, ganadores vistos y cogidos, perdedores vistos y evitados, y suma del % de fondeo |
| `competiciones` | id, tipo (torneo o fondeo), inicio, fin, configuración, setups y estado |
| `participaciones` | competición, usuario, sesión, resultado y puesto |
| `ligas` | semana, grupo, liga, usuario y puntos |
| `duelos` | código, retador, invitado, setups, creado, caduca y estado |
| `medallas` | usuario, competición y puesto |

La tabla de usuarios suma tres columnas: apodo (único), fecha del último cambio de apodo y «oculto».

### 9.2 Peticiones nuevas

| Petición | Qué hace |
|---|---|
| `GET /api/yo/rango` | Tu puntuación, rango, división, calibración y gráfica. |
| `PUT /api/yo/apodo`, `PUT /api/yo/oculto` | Elegir el apodo y ocultarte. |
| `GET /api/rankings/{tipo}?periodo=` | Los 100 primeros y tu fila. |
| `GET /api/perfiles/{apodo}` | El perfil público. |
| `GET /api/competiciones/actuales` | El torneo, tu liga y el fondeo competitivo en curso. |
| `POST /api/duelos`, `GET /api/duelos/{código}`, `POST /api/duelos/{código}/aceptar` | Crear, ver y aceptar un duelo. |

Las respuestas siguen entrando por `POST /api/respuestas`. La API actualiza en ese momento la puntuación, la estadística del mes y los puntos de liga, o los deja pendientes hasta el cierre si el resultado es oculto.

### 9.3 Tareas programadas

- **Lunes a las 00:00 UTC:** cierre del torneo, de las ligas y del ranking del reto diario.
- **Día 1 a las 00:00 UTC:** cierre del fondeo competitivo y de los rankings mensuales.
- **Cada hora:** caducar duelos y cerrar los retos de fondeo que llevan 30 días sin jugarse.

### 9.4 Coste

- Cada respuesta añade unas 3 o 4 escrituras en D1: tu puntuación, la del setup, la estadística del mes y los puntos de liga.
- Con el plan gratuito (100.000 escrituras al día) llega para unas 20.000 respuestas diarias, de sobra para la beta.
- Si se acercara al límite, entra en el plan de pago de Workers (5 $/mes), como ya prevé la sección 14 del spec de fase 1.

## 10. Pruebas

- **Núcleo:**
  - Glicko-2 comparado con el ejemplo publicado por Glickman;
  - % de aciertos equilibrado («siempre No entraría» da 50 %);
  - rangos y divisiones en todos los cortes;
  - simulación: un jugador al azar acaba en Intermedio o por debajo al menos el 95 % de las veces; «siempre No entraría» tampoco pasa de Intermedio; un jugador con ventaja sube.
- **API:**
  - cada setup puntúa una sola vez;
  - antichivatos ampliada: ningún resultado del torneo, del fondeo competitivo ni de un duelo sale antes del cierre, por ninguna ruta;
  - los ocultos y los que no tienen apodo no salen en las listas;
  - apodo único, filtro de palabras y cambio cada 30 días;
  - cierres semanal y mensual: ascensos, descensos y medallas;
  - la reserva de competiciones no sale en los demás modos;
  - duelos caducados;
  - solo un reto de fondeo abierto a la vez.
- **App y de extremo a extremo:**
  - el «+12» y la subida de rango;
  - rankings con tu fila;
  - un torneo completo;
  - un duelo por enlace con un invitado sin registro;
  - accesibilidad y capturas de cada pantalla nueva.

## 11. Cambios en otros documentos

- **Spec de fase 1:**
  - §3: los rankings entran en la fase 1, y la fase 5 pierde «rankings y dificultad calculada por puntuación tipo ajedrez». La dificultad de cada setup ya la da su puntuación (4.1).
  - §5: se quitan «rankings» y «dificultad por puntuación».
  - §16: se añaden los hitos 8 y 9, y los antiguos 8, 9 y 10 pasan a ser 10, 11 y 12. El hito 12 incluye repetir la simulación de los cortes con los datos de la beta.
- **Hito 5:** añade la barra de navegación con Inicio, Entrenar y Perfil.
- **Hito 6:** los setups del reto diario salen de la reserva de competiciones, para que nadie los haya visto antes en Entrenamiento.
- **Hito 7:** solo un reto de fondeo abierto a la vez, y cierre automático tras 30 días sin jugarse (5.3).
- **Documentos anteriores** (spec del hito 2, spec del hito 3 y plan del hito 1): conservan la numeración antigua de los hitos. Manda la de §16 del spec de fase 1.
