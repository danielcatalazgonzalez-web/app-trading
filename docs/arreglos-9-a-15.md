# Arreglos 9 a 15 de la prueba en el navegador (2026-12-08)

Los siete arreglos de «Cuando haya hueco» del [informe de la prueba en el navegador](simulacion-en-navegador.md): **9, 10, 11,
12, 13, 14 y 15**. Rama `worktree-arreglos-9-a-15`, desde main 8396d58, en una copia aparte (la carpeta principal se quedó
en main por la subida nocturna). Sin migraciones y sin tocar el servidor (`api/src`). Plan:
[docs/superpowers/plans/2026-12-08-arreglos-9-a-15.md](superpowers/plans/2026-12-08-arreglos-9-a-15.md).

## En pocas palabras

- **9. Ningún botón se queda gris sin decir por qué.** «Entrar sin cuenta», y en la hoja de registro «Continuar con Google»
  y «Continuar con email», ya responden siempre: si falta «Tengo 18 años o más», sale debajo «Marca que tienes 18 años o
  más», la casilla se marca en color de aviso y recibe el foco. Si falta el email, «Escribe un email válido». Mientras la
  cuenta se prepara, Google dice «Preparando…».
- **10. Google en dos toques.** La casilla de la edad sale una sola vez en la bienvenida, encima de los dos caminos.
  Marcarla y pulsar «Continuar con Google» ya entra, sin la hoja de antes (eran tres toques). El texto de aceptar las
  condiciones está a la vista, debajo de los botones. Y la hoja de registro sale ya marcada si el invitado confirmó la
  edad (o si la marcó en la bienvenida).
- **11. El invitado sin setups de prueba** ve «Crea tu cuenta gratis» como botón principal del resumen, en vez de «Otra
  sesión». Y la frase del veredicto ya no le promete «el modo Examen», que no tiene: «…regístrate gratis para hacer el
  examen».
- **12. Progreso de una cuenta nueva.** Abre en el nivel con más decisiones. Mientras ninguna categoría tiene veredicto,
  una sola línea («Aún ninguna categoría tiene veredicto: cada una necesita 20 decisiones, y la que más tiene lleva 6.») y
  las categorías plegadas en «Ver las categorías», en vez de 25 filas de «Faltan 19 decisiones».
- **13. El enlace del duelo, siempre a la vista**, en un recuadro con «Copiar» (y «Compartir» en el móvil), en la página
  del duelo de quien reta y en la espera del invitado. Si el navegador no deja copiar, el enlace queda seleccionado para
  copiarlo a mano, sin avisos que se van solos.
- **14. Las dos frases.** «Por qué salió» pasa a «La señal, en el gráfico de 5 minutos (M5)» y «Contexto» a «El
  contexto, en el gráfico de 1 hora (H1)» (en swing: 1 hora y diario). Así se ve que son gráficos distintos.
- **15. Las preferencias al crear la cuenta.** Lo que vio la prueba del día 7 **no era un fallo**: el segundo guardado
  era el de un cambio de verdad en Entrenar justo después de registrarse. Investigándolo salió otro caso real, raro, que
  sí guardaba dos veces (un «yo» de invitado que llegaba tarde y devolvía la cuenta a invitado un momento): arreglado.
- **De regalo: una prueba de la API que fallaba según el día.** La de «cada intento lee como mucho 15» del reto diario
  (del arreglo 1b de ayer) fallaba siempre con la fecha de hoy. Ya usa fechas fijas; las demás del fichero, medidas 121 días
  seguidos, no dependen de la fecha.

Pruebas, al final: núcleo 308, API 580 y app 818 (eran 777), todas bien; e2e: 173 bien y 13 omitidas (las de solo móvil
o solo portátil), ninguna falla, en las dos vueltas (antes y después de la última tanda de arreglos). Cada arreglo tuvo su
implementador y su revisor, y al final un revisor de toda la rama.

## Antes y después

Capturas en el móvil (393×852) y en el portátil (1280×800), con el mismo guion (`app/e2e/capturas-9-a-15.spec.ts`), antes
y después de los arreglos. Están todas en [capturas/arreglos-9-a-15-2026-12-08](capturas/arreglos-9-a-15-2026-12-08).

### 9. Pulsar sin «Tengo 18 años o más»

En la bienvenida, «Entrar sin cuenta» (antes estaba gris y no pasaba nada):

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/02-entrar-sin-casilla-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/02-entrar-sin-casilla-movil.jpg) |
| Portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/02-entrar-sin-casilla-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/02-entrar-sin-casilla-portatil.jpg) |

En la hoja de «Entrar», «Continuar con Google»:

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/03-hoja-entrar-sin-casilla-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/03-hoja-entrar-sin-casilla-movil.jpg) |
| Portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/03-hoja-entrar-sin-casilla-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/03-hoja-entrar-sin-casilla-portatil.jpg) |

### 10. La bienvenida y la hoja de un invitado que ya confirmó la edad

| | Antes | Después |
|---|---|---|
| Bienvenida, móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/01-bienvenida-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/01-bienvenida-movil.jpg) |
| Bienvenida, portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/01-bienvenida-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/01-bienvenida-portatil.jpg) |
| Hoja del invitado, móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/04-hoja-invitado-con-edad-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/04-hoja-invitado-con-edad-movil.jpg) |
| Hoja del invitado, portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/04-hoja-invitado-con-edad-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/04-hoja-invitado-con-edad-portatil.jpg) |

### 11. El resumen del invitado con 0 de 20

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/05-resumen-invitado-sin-setups-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/05-resumen-invitado-sin-setups-movil.jpg) |
| Portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/05-resumen-invitado-sin-setups-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/05-resumen-invitado-sin-setups-portatil.jpg) |

### 12. El Progreso de una cuenta que solo ha jugado 10 en Nivel 2

Tal como abre (12a) y tras pulsar «Nivel 2» (12b; después ya abre ahí):

| | Antes | Después |
|---|---|---|
| Al abrir, móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/06a-progreso-al-abrir-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/06a-progreso-al-abrir-movil.jpg) |
| Nivel 2, móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/06b-progreso-nivel-2-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/06b-progreso-nivel-2-movil.jpg) |
| Nivel 2, portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/06b-progreso-nivel-2-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/06b-progreso-nivel-2-portatil.jpg) |

### 13. El duelo en un navegador que no deja compartir ni copiar

Recién creado (0,9 s) y pasados 6 s (antes, el aviso con el enlace ya se había ido):

| | Antes | Después |
|---|---|---|
| Al crear, móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/07a-duelo-al-crear-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/07a-duelo-al-crear-movil.jpg) |
| A los 6 s, móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/07b-duelo-pasados-6-s-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/07b-duelo-pasados-6-s-movil.jpg) |
| A los 6 s, portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/07b-duelo-pasados-6-s-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/07b-duelo-pasados-6-s-portatil.jpg) |

El invitado que ya jugó sus 10 y espera al otro (solo después: antes tenía un botón «Copiar el enlace» en ese sitio):

| | Después |
|---|---|
| Móvil | ![](capturas/arreglos-9-a-15-2026-12-08/despues/09-duelo-invitado-espera-movil.jpg) |
| Portátil | ![](capturas/arreglos-9-a-15-2026-12-08/despues/09-duelo-invitado-espera-portatil.jpg) |

### 14. La tarjeta del resultado

Primer setup intradía de una sesión en Nivel 2 (sale uno distinto en cada corrida):

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/08-tarjeta-resultado-movil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/08-tarjeta-resultado-movil.jpg) |
| Portátil | ![](capturas/arreglos-9-a-15-2026-12-08/antes/08-tarjeta-resultado-portatil.jpg) | ![](capturas/arreglos-9-a-15-2026-12-08/despues/08-tarjeta-resultado-portatil.jpg) |

## El 15, con detalle

**Lo que vio la prueba del día 7.** Dos `PUT /api/yo/preferencias` al registrarse, en las dos cuentas. Releyendo el registro
de red de aquella sesión: antes de los dos PUT hay **una sola** lectura de las preferencias. La sincronización de la cuenta
siempre lee antes de subir, así que el segundo PUT no era otra sincronización: era el guardado a los 2 s de un cambio de
verdad. Los dos jugadores tocaron Entrenar justo después de registrarse (entonces el modo, el tamaño y el nivel se guardaban
como preferencias). No era un fallo.

**Lo que se midió hoy**, registrándose con Google desde la bienvenida en un Chromium automático: **un solo PUT** por cuenta,
antes y después (10 de 10 cuentas antes; las de después, igual). Con el arreglo 10, además, la cuenta queda creada mucho
antes: unos 0,45 s desde «Continuar con Google» en local, porque se preparó al marcar la casilla.

**El caso real que sí guardaba dos veces** (salió al investigar): un invitado en una pantalla con el contador de la
cabecera (Perfil, Entrenar, Inicio, el resumen) se registra mientras el contador aún espera su «yo» de invitado. Si esa
respuesta llega después de la de la cuenta nueva, la app volvía a creer un momento que era invitado: reaparecía el contador
y la sincronización empezaba otra vez, con un segundo PUT si la primera subida aún no había llegado. Ahora una respuesta
vieja nunca pisa a una más nueva. Es raro (hace falta un servidor lento justo en ese momento), pero también quita ese
parpadeo.

## Decisiones que he tomado por el camino

Cada una, con lo que cuesta si no te gusta.

1. **Marcar la casilla de la bienvenida prepara la cuenta.** Es un toque (la regla del arreglo 8 lo permite), y es lo que
   deja que la ventana de Google salga del mismo toque, como exigen los navegadores. Una visita que solo mira sigue sin
   pedir nada. Lo que cuesta: quien marca la casilla y se va deja un invitado (el alta y sus filas, y en producción un
   usuario anónimo de Firebase), y como ese dispositivo ya «tiene cuenta», sus visitas siguientes la preparan al abrir (un
   `GET /api/yo` y su visita del día). Sin conexión, marcarla lleva a «Reintentar» y la casilla vuelve sin marcar. Si no te
   gusta: Google tendría que volver a la hoja (tres toques).
2. **Tras registrarse desde la bienvenida, a donde iba.** Si llegó por un enlace (un duelo, por ejemplo), vuelve allí; si
   no, a Inicio. Antes, la hoja iba siempre a Inicio.
3. **El email ya no espera a que la cuenta esté lista** para dejarse pulsar: no abre ninguna ventana, así que espera él
   solo (con el botón ocupado). Y comprueba el email él mismo («Escribe un email válido») en vez de la burbuja del navegador.
4. **La casilla, resaltada sin franja de fondo**: el texto y un anillo en color de aviso. Con franja sobresalía de las
   tarjetas; así, en reposo, la bienvenida queda exactamente alineada.
5. **«¿Ya tienes cuenta? Entrar» espera** mientras Google registra o mientras dice «Entrando…», como los demás botones.
6. **La frase del veredicto del resumen cambia para cualquier invitado**, no solo con 0 de 20: ninguno tiene el modo Examen.
   Y la hoja que abre «Crea tu cuenta gratis» lleva el mismo texto del muro («…lo que has jugado se conserva»).
7. **Progreso**: con empate de decisiones, Nivel 1; lo que elijas a mano se respeta. Las categorías, plegadas con el mismo
   estilo que el «¿Qué es?» de Rankings.
8. **El recuadro del duelo sale a quien reta (mientras no hay rival) y al invitado que espera**; «Compartir» solo en móviles
   y tabletas con el botón del sistema. «Copiar» prueba también el método antiguo del navegador, que funciona en más
   navegadores dentro de otras apps (justo el caso del 13). El aviso de «no se pudo copiar» ya no lleva el enlace: está en
   el recuadro.
9. **Los títulos de la tarjeta llevan el código del gráfico** (M5, H1, D1), porque los botones de los gráficos se llaman así
   y el M5 de la señal intradía no está entre los gráficos por defecto (M1, M15, H1).
10. **La espera del invitado en un duelo solo tiene foto de «después»**: la de «antes» pedía compilar main otra vez. El
    problema del informe (el aviso que se iba) sí tiene antes y después.

## Lo que queda para más adelante

- **Una cosa del servidor, para una tarea aparte** (no se ha tocado `api/src`): cada petición marca la cuenta como invitado
  o registrada según el pase con que llega. Si una petición con el pase viejo de invitado se procesara después de las del
  pase nuevo, la cuenta volvería a «invitado» hasta la siguiente petición, y la medición contaría el registro dos veces (en
  teoría, si fuera la última petición de esa cuenta, la limpieza de invitados de los 90 días la borraría). Hace falta un
  orden de llegada rarísimo; el arreglo es que el servidor no baje nunca una cuenta de registrada a invitada por un pase.
  **Hecho el 2026-12-08** (`docs/superpowers/plans/2026-12-08-pase-viejo-invitado.md`): el servidor ya no baja una cuenta
  de registrada a invitada por un pase, y la fusión tampoco acepta el pase viejo de una cuenta ya registrada. El registro
  doble no llegaba a pasar: lo impedía el índice único de los eventos.
- **Las capturas antiguas de los hitos 5 y 11** (`npm run capturas`) esperan la hoja tras el Google de la bienvenida: ya no
  reproducen sus fotos. No afecta a las pruebas.
- Detalles que vieron los revisores y no hacen falta ahora: la regla «invitado sin setups de prueba» está en tres pantallas
  (Entrenar, el ejercicio y el resumen); el final del intento de registro se parece en la bienvenida y en la hoja (el final de
  verdad ya es uno); un invitado con la edad pendiente de enviar (sin conexión) abre la hoja sin marcar; algunas pruebas que
  faltan (el nivel que se conserva tras «Reintentar» en Progreso, la rama del límite del motor en el resumen).

## Cómo repetir las capturas

1. `npm run build:local -w @app/app` y el servidor local en marcha (`npm run dev:local -w @app/api`).
2. Desde `app/`: `$env:CAPTURAS_FASE="despues"; npx playwright test -c playwright.capturas-9-a-15.config.ts` (o `antes`).
   Tarda unos 3-5 minutos. La escena 15 no hace foto: escribe en `app/test-results/capturas-9-a-15/` las peticiones al
   registrarse.
3. Desde una copia aparte, `api/.wrangler/state` de la copia tiene que ser un enlace (junction) al de la carpeta principal,
   y hay que quitar el enlace (`cmd /c rmdir`) antes de borrar la copia.
