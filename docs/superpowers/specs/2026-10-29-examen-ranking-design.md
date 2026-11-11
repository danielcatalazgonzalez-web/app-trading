# Los rankings salen solo del examen · diseño

- **Fecha:** 2026-10-29
- **Viene de:** la auditoría del 2026-10-28, opción (c): el reto diario se podía jugar antes con un invitado para saber los resultados, y eso movía la puntuación. La conversación con el autor fue más allá.
- **Manda sobre:** el spec del hito 8 donde choque (§2, §4, §7, la tabla de rankings y §18).

## 1. Para qué

Separar practicar de demostrar:

- **Entrenar** sirve para entrenar. Eliges el activo, la dificultad, el nivel y los indicadores. Tiene sus estadísticas y se pueden compartir, pero no cuenta para ningún ranking.
- **El examen** es lo único que cuenta para los rankings. Es igual para todos, para que el ranking sea justo, y no se puede chivar.
- **El reto diario** queda para jugar: resultados al momento, racha y tarjeta para compartir. No puntúa ni tiene ranking.

## 2. Objetivos, no objetivos y lo que lo estropearía

**Nota (02-11-2026, hito 9, §6):** el torneo semanal también puntúa y cuenta para el % de aciertos, como el examen.

**Objetivos**

- La puntuación (Glicko, rango y Leyenda) y el % de aciertos salen solo de las respuestas de examen.
- Todos hacen el examen con las mismas reglas.
- Al acabar una sesión de Entrenar, una tarjeta detallada y profesional para compartir como imagen.

**No objetivos**

- El mismo examen con los mismos setups para todos: cada uno recibe los suyos al azar.
- Medidas contra trampas basadas en el dispositivo o la IP.
- Las competiciones del hito 9.
- Compartir el resumen de Progreso: se eligió solo la tarjeta de sesión.

**Lo que lo estropearía aunque funcione**

- Que algo que no sea un examen mueva la puntuación o el % de aciertos.
- Que el examen deje elegir algo que dé ventaja: activo, dificultad, tamaño o nivel.
- Que la tarjeta de Entrenar se publique en una dirección de internet.

## 3. Restricciones

- **D1:** unas 50 consultas por petición en el plan gratuito, y cada sentencia de un lote cuenta como una. Como mucho 100 parámetros por consulta.
- **CPU del Worker:** 10 ms en el plan gratuito. Nada de dibujar imágenes en el servidor.
- **CSP de la app:** `img-src 'self' data: blob:` y sin orígenes de fuera. La imagen se hace en el navegador.
- **Sin datos de producción:** no hace falta convertir nada. Los datos locales de prueba pueden rehacerse.

## 4. Cómo se construye (decidido con el autor)

### 4.1 Enfoques considerados

- **Examen.**
  - El examen actual pasa a ser el que puntúa, con reglas fijas. **Elegido.**
  - Dos exámenes, uno libre y otro que puntúa: descartado, porque para practicar con filtros ya está Entrenar, y dos exámenes confundirían.
- **Tarjeta.**
  - Imagen generada en el propio navegador, compartida con el botón de compartir del móvil y descargada en el ordenador. **Elegido.**
  - Imagen generada en el servidor, con enlace: descartado por el límite de CPU y porque publicaría la tarjeta.
  - Solo texto, como la del reto: descartado, porque el autor la quiere detallada y profesional.

### 4.2 Qué puntúa

- **Solo las respuestas de examen juegan partida de Glicko.** Las de Entrenar, del fondeo (libre y competitivo) y del reto diario se guardan como «no puntúa» y no mueven ni la puntuación del usuario ni la del setup.
- **El competitivo sigue con su propio ranking** (puntos = rentabilidad − ½ peor caída). No depende de Glicko.
- **Calibración:** las 20 primeras partidas son, ahora, los 20 primeros setups de examen. Un examen de 30 ya calibra.
- **Ranking de puntuación:** el mismo requisito de siempre (calibración terminada y haber jugado en los últimos 30 días); «jugar» es responder un examen.
- **Nota (02-11-2026, hito 9, §6):** las respuestas del torneo semanal también juegan partida y cuentan para el % de aciertos; se puntúan al cerrar la semana.
- **Leyenda:** sin cambios.

### 4.3 El examen

- **Siempre igual:** 30 setups, nivel 2, dificultad difícil, de todos los activos al azar.
  - No se elige activo, estilo, estrategia, dificultad, tamaño ni nivel.
  - Los indicadores siguen libres, como ahora.
- **Elección de setups.**
  - *(Cambiado el 2026-11-11, decisión del autor: todos salen del grupo de competición, `reserva = 1`, la antigua reserva del certificado, que Entrenar, el reto libre y los duelos no sirven: con una segunda cuenta se podía buscar en Entrenar el mismo setup y ver cómo acaba. El examen va por fecha, y el «antes» de un setup espera mientras quede sin contestar uno anterior del mismo activo.)*
  - Primero, difíciles que el usuario no haya visto nunca, ni en uno de sus exámenes o retos abiertos.
  - Si no llegan a 30 (difíciles agotados): se completa con medios que no haya visto, mezclados al azar. *(Cambiado el 2026-10-31 tras la revisión final: ya no vuelven los difíciles vistos hace 6 meses o más, porque su resultado se puede consultar en Progreso.)*
  - Si aun así no llegan a 30: el 422 «sin_setups» de siempre.
- **Sin repetidos:** un setup visto nunca vuelve a salir en un examen, y cada setup solo puntúa la primera vez. *(Cambiado el 2026-10-31; antes, un difícil volvía tras 6 meses y puntuaba otra vez.)*
- **Sin contestar = fallado** *(decidido el 2026-10-31 tras la revisión final)*: al cerrar un examen (con «Terminar ahora»), cada setup sin contestar cuenta como decisión fallada en el % de aciertos y como partida perdida, con el peso medio del catálogo; no sale en Progreso ni en el repaso, y no vuelve a salir. Así saltarse los setups con peor pinta no compensa.
- **Sin cambios:** un solo examen abierto (índice `sesiones_examen_abierto`), resultados al cerrarlo, «Terminar ahora» y el repaso.

### 4.4 El % de aciertos (nivel 2)

- **Respuesta buena de cada setup:** compra si la compra ganaba (R > 0), venta si la venta ganaba, y «no operar» si ninguna ganaba.
- **El %:** respuestas buenas ÷ respuestas del mes, de exámenes.
- **Referencia:** al azar se acierta un 33 %. El ranking y su «?» lo explican, para que se entienda que un 50 % es muy bueno.
- **Requisito:** 90 decisiones de examen en el mes (3 exámenes).
- Sustituye al % equilibrado del nivel 1, que solo sabía contar «entrar o no entrar».

### 4.5 El reto diario

- **No puntúa:** ni Glicko ni total semanal. Al acabar ya no enseña puntos.
- **Se quita su ranking semanal.** Rankings queda con tres pestañas: Puntuación, Competitivo y % de aciertos. El perfil público deja de enseñar ese ranking.
- **Sigue igual:** resultados al momento, lo que hicieron los demás, racha, historial, tarjeta y avisos.
- **`diario_semanas`** deja de escribirse. La tabla se queda, sin uso, para no tocar la migración del hito 8.

### 4.6 Entrenar

- **No enseña puntos** al responder.
- **Mantiene sus estadísticas** en Progreso, que ya cuenta todas las decisiones reveladas sin importar si puntúan.
- **Tarjeta de cada sesión** (diseño A, elegido en la maqueta). Sale al terminar una sesión, con un botón «Compartir». Muestra:
  - la fecha y lo elegido: activo o activos, estilo, dificultad y nivel;
  - los aciertos de la sesión (por ejemplo, «13 de 20») y su % frente al azar (50 % en nivel 1, 33 % en nivel 2);
  - las R totales y en cuántas entradas;
  - en nivel 1, los ganadores cogidos y los perdedores evitados; en nivel 2, las compras, ventas y «no operar» acertadas;
  - una casilla por setup: verde si acertaste, rojo si fallaste, gris si marcaste «Dudo»;
  - la mejor racha de aciertos seguidos y el nombre de la app.
- **Cómo se genera:** se dibuja en el navegador y se convierte en un PNG.
  - Con el botón de compartir del sistema si puede compartir ficheros.
  - Si no, se descarga.
  - Nunca se sube a ningún sitio.

## 5. Lo que queda al constructor

- Cómo se dibuja la imagen (SVG a canvas, o canvas directo) y su tamaño. Que se lea bien en un móvil y en historias de Instagram. Fondo oscuro como en la maqueta, con las letras de la app.
- Los textos nuevos: las reglas del examen en su pantalla, «Haz tu primer examen para tener rango» y la explicación del % frente al 33 %.
- Actualizar la semilla local de rankings (`sembrar-rankings`) para que solo haya exámenes, y las pruebas que dan por hecho que Entrenar o el reto puntúan.
- La posición del examen frente a los demás (el percentil) sigue comparando exámenes iguales; con todos de 30 y nivel 2 compara con todos.

## 6. Orden

Tres partes, cada una con sus commits, antes del hito 9:

1. **Rankings solo del examen:** qué puntúa, el % de aciertos en nivel 2, el reto sin puntos ni ranking semanal y Entrenar sin puntos.
2. **El examen igual para todos:** reglas fijas y la elección de setups (sin repetidos, y lo no contestado como fallado: 2026-10-31).
3. **La tarjeta de Entrenar.**
