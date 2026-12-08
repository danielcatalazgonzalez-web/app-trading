# Simulación en el navegador: tres jugadores de prueba (2026-12-07)

El paso 4 de la [simulación de carga](simulacion-de-carga.md): jugadores de prueba que usan la app como gente nueva, en un
navegador de verdad y contra el servidor local.

## En pocas palabras

- **Funciona de punta a punta y sin un solo error.** Un principiante en el móvil sin cuenta, un habitual con cuenta en el
  portátil y uno con prisa en el móvil entraron, se registraron, entrenaron, hicieron el reto diario, un examen, el
  torneo semanal y un duelo entre ellos. Ni un fallo del servidor ni de la app.
- **Va rápida.** En un móvil medio simulado, la bienvenida sale en 1,2 s, el primer gráfico 0,7 s después de «Empezar»
  y cada setup siguiente en 0,2-0,3 s.
- **Lo que hay que arreglar es sobre todo lo que no se entiende.** Lo más serio: (1) el spread puede ser más grande que
  el stop, y entonces «Stop −69 €» acaba en −186 €; (2) el resumen de Entrenar puede decir a la vez «+585 €» y
  «−0,14 R»; (3) la revisión del examen dice «+0,13 R frente al azar» pero no cuánto sacó el azar, y al lado pone
  «R media −0,17 R».
- Son 15 puntos, por orden de importancia, cada uno con su arreglo propuesto. **No se ha cambiado nada de la app**:
  cada arreglo espera tu sí. Lo que haría yo, al final.

## Cómo se ha hecho

- Servidor local con el catálogo completo (`npm run dev:local -w @app/api`) y la app compilada para local
  (`npm run build:local -w @app/app`). Nada de producción ni de Firebase: el registro usa el «Google de mentira» del
  servidor local.
- El navegador integrado de Claude, cada jugador en su propia dirección (`principiante.localhost:8787`,
  `habitual.localhost:8787`, `prisa.localhost:8787`): así cada uno empieza limpio, como un móvil recién estrenado. El
  principiante y el de prisa, a tamaño de móvil (393×852); el habitual, a tamaño de portátil (1280×800).
- La base local se copió antes, con el servidor parado, y se devolvió al acabar (comprobado byte a byte): no queda
  ningún jugador de prueba. Las dos cuentas del «Google de mentira» también se borraron.
- La velocidad se midió aparte, con un Chromium automático, porque el panel del navegador, oculto, frena los relojes y
  las animaciones y no sirve para medir.

## Lo que hizo cada jugador

| Jugador | Dónde | Qué hizo | Cómo le fue |
|---|---|---|---|
| Principiante | Móvil, sin cuenta | Confirmó la edad, dos sesiones de Entrenar (sus 20 setups de prueba) y el reto diario | Llegó bien al muro «Has usado tus 20 setups de prueba». Se quedó con dudas sobre el dinero (puntos 1, 2 y 4) |
| Habitual | Portátil, con cuenta | Entró con Google; reto diario, una sesión de 10 en nivel Dirección, rankings (eligió apodo), progreso, perfil y ajustes (puso el tema claro) | Todo bien. Al volver a abrir la app no se reenviaron las preferencias (el recorte de escrituras de esta tarde funciona). En el portátil, la barra de decisión le tapó el stop (punto 5) |
| Con prisa | Móvil, con cuenta | Se registró sin leer; examen de 30 a una respuesta cada medio segundo, torneo semanal de 20 y un duelo que aceptó el habitual | Los dobles toques no cuelan respuestas de más; examen y torneo guardados enteros. Se perdió buscando dónde poner el apodo (punto 7) y Entrenar se le quedó en modo Examen (punto 6) |

## Lo que hay que arreglar, por importancia

### 1. El spread puede ser mayor que el stop (alta)

**Qué pasa.** La tarjeta del setup dice «Stop −69 €» y «Sin contar el spread: al cerrar, el resultado lo descuenta». El
primer setup del principiante (plata, intradía, sesión de Asia, volatilidad baja) tocó el stop y perdió **−186 €
(−2,70 R)**: el spread se llevó 116 €, 1,7 veces el stop. Para alguien nuevo no tiene sentido («¿no arriesgaba 69 €?»).
Y el reto diario de hoy, el mismo para todos, empieza con un EUR/CHF con **stop de 1,3 pips**, cuando el spread del
EUR/CHF es de 2 pips: quien entra pierde −2,37 R si toca el stop y, aunque tocara el objetivo, perdería (−0,17 R).

**Cuánto pasa.** En una muestra de 4.000 setups del catálogo, al **6 %** el spread se come más de medio stop y a casi
el **1 %**, más que el stop entero. Casi todo en intradía: plata (de media, 0,64 R de spread; el 64 % pasa de medio
stop), EUR/CHF (0,51 R), EUR/GBP (0,48 R), NZD/USD y USD/CHF (0,40 R). En swing, ninguno llega a 0,5 R.

**Por qué.** La fábrica pone el stop a 1,5 veces el ATR de 5 minutos. Con el mercado parado, eso son 1 o 2 pips (o
0,016 $ en la plata), menos que el spread de esos activos, y ninguna regla descarta esos setups.

**Cómo repetirlo.** Entrenar con Activos: Plata y Estilo: Intradía, y responder «Entraría» hasta que salga uno de
volatilidad baja. O abrir en local el reto diario del 7 de diciembre (#57) y entrar en el primero.

**Arreglo propuesto** (a y b juntos):
- a) Enseñar el spread antes de decidir, en la tarjeta: «Spread ≈ −116 € (1,7 R) al cerrar», en color de aviso si
  pasa de medio stop. La app ya tiene el stop; le falta una tabla con el spread de cada activo, copiada de
  `fabrica/src/fabrica/config.py` y con la misma cuenta que hace la fábrica al simular. Así «No entraría» pasa a ser
  la respuesta lista, que es lo que haría un trader de verdad. Bitcoin y Ethereum llevan el spread en % del precio y la
  app no ve el precio: en esos dos, el texto de siempre. Esfuerzo pequeño, solo la app.
- b) Que el reto diario, el torneo, los duelos y el examen no elijan setups con el spread por encima de medio stop. El
  servidor puede mirarlo en el fichero del resultado al montar cada competición (una lectura de R2 por setup, solo
  entonces). Esfuerzo medio: servidor y pruebas.
- c) Para el futuro, solo si algún día se regenera el catálogo: que la fábrica los descarte. Ahora no, porque
  obligaría a subirlo todo otra vez.

![Plata antes: stop −69 €](capturas/navegador-2026-12-07/01a-plata-antes-stop-69.jpg)
![Plata después: −186 €, −2,70 R, el spread −116 €](capturas/navegador-2026-12-07/01b-plata-resultado-186.jpg)
![Reto diario #57: EUR/CHF con stop de 1,3 pips](capturas/navegador-2026-12-07/01c-reto-diario-eurchf-stop-1-3-pips.jpg)

### 2. El resumen de Entrenar puede decir «gané» y «perdí» a la vez (alta)

**Qué pasa.** Tras su primera sesión, el principiante vio **«Total +585 €»** con «−0,14 R» debajo y, al lado,
«R por operación −0,03 R». No es un error de cuentas: con 1 lote, cada activo arriesga una cantidad distinta (el stop
de la plata eran 69 €; el del Brent, 370 €; el del Nasdaq, 1.041 €), así que una ganancia en un activo «caro» tapa
varias pérdidas en activos «baratos». Pero alguien nuevo no sabe si ha ganado o ha perdido.

**Cómo repetirlo.** Como invitado, una sesión de 10 de activos variados, hasta que el total en euros y en R salgan con
signo distinto (pasa a menudo).

**Arreglo propuesto.** Que la cifra grande sea la R (la medida honesta, la misma del examen) y los euros vayan debajo,
en pequeño: «Con 1 lote en cada uno: +585 €». La otra opción, calcular los euros como si cada operación arriesgara lo
mismo (por ejemplo, 100 €), haría que € y R fueran siempre del mismo signo, pero cambia los importes de todas las
pantallas; me quedo con la primera. Esfuerzo pequeño (el resumen y su tarjeta para compartir).

![Resumen: +585 € y −0,14 R](capturas/navegador-2026-12-07/02-resumen-euros-contra-r.jpg)

### 3. La revisión del examen no dice cuánto sacó el azar (media-alta)

**Qué pasa.** El de prisa cerró su examen y leyó «Aún no se distingue del azar · +0,13 R por operación frente al
azar», «Puntos de este examen: +126» y, más abajo, «R media: −0,17 R». Perdió de media, pero ganó puntos y «le ganó al
azar». Es coherente (el azar, en esos mismos setups, sacó unos −0,30 R), pero esa cifra no sale en ningún sitio. El
duelo sí lo hace bien: pone «El azar −2,0 R» en la clasificación. Además, en el repaso, cada setup lleva un número sin
unidad («+238», «−76»): son puntos.

**Arreglo propuesto.** Junto a la R media, la línea «El azar, en estos 30 setups: −0,30 R por operación», como en el
duelo; y «pts» detrás de los números del repaso. Esfuerzo pequeño.

![Revisión del examen](capturas/navegador-2026-12-07/03-revision-examen-sin-azar.jpg)

### 4. El resultado del reto diario pinta como tuyo lo que no jugaste (media)

**Qué pasa.** En la lista de los 5 setups, los que no entraste llevan la R del setup en verde o en rojo, como si fuera
tuya. En el móvil: «Setup 2 · No entraría · +0,97 R» en verde, con el cuadradito naranja (te lo perdiste). En el
portátil: «Setup 1 · No entraría · −2,37 R» en rojo, con el cuadradito verde (acertaste al no entrar). El color del
número y el del cuadradito se contradicen. Y la barra de cada setup dice «100 % · 2 jugadores» sin decir de qué (es el
% que entró).

**Arreglo propuesto.** En los que no entraste, «0 R» y debajo, en gris, «te perdiste +0,97 R» o «te libraste de
−2,37 R» (Entrenar ya dice «Te has perdido +1.531 €»). En la barra, «Entró el 100 % · 2 jugadores». Esfuerzo pequeño.

![Reto diario en el móvil](capturas/navegador-2026-12-07/04a-reto-diario-movil-filas.jpg)
![Reto diario en el portátil](capturas/navegador-2026-12-07/04b-reto-diario-ordenador-filas.jpg)

### 5. En un portátil, la barra de decisión tapa el stop (media)

**Qué pasa.** A 1280×800, un portátil corriente, el gráfico ocupa de la altura 363 a la 829 de la pantalla, pero la
barra fija de decisión empieza en la 712: el último cuarto del gráfico (117 px) queda debajo. En el primer setup del
reto diario no se veía la línea del stop sin bajar la página; en nivel Dirección, la del objetivo de la venta. En el
móvil (393×852) sí cabe todo.

**Cómo repetirlo.** Ventana de 1280×800, reto diario o cualquier sesión, sin bajar la página.

**Arreglo propuesto.** En pantallas anchas, que la altura del gráfico salga de la ventana (el alto de la ventana menos
la cabecera, la tarjeta y la barra), para que acabe justo encima de la barra. Esfuerzo pequeño-medio: lo comparten
Entrenar, el reto, el torneo, el duelo y el examen.

![Portátil: la barra tapa el stop](capturas/navegador-2026-12-07/05-ordenador-barra-tapa-stop.jpg)

### 6. Después de un examen, Entrenar se abre en modo Examen (media)

**Qué pasa.** El modo (Entrenamiento o Examen) se guarda como preferencia de la cuenta. Desde que el de prisa entró por
«Haz un examen», cada vez que toca la pestaña Entrenar le sale «Empezar examen de 30» como botón grande. Un toque sin
leer empieza un examen que cuenta para la puntuación, y si lo deja a medias, «los que falten cuentan como fallados».
Además, cada cambio de modo se guarda en la cuenta: una escritura más.

**Arreglo propuesto.** Que Entrenar se abra siempre en Entrenamiento, y que «Haz un examen», en Inicio, llegue con el
modo Examen elegido sin guardarlo como preferencia. Esfuerzo pequeño.

![Entrenar abre en Examen](capturas/navegador-2026-12-07/06-entrenar-abre-en-examen.jpg)

### 7. «Elige un apodo para jugar el torneo» lleva a lo alto de Ajustes (media)

**Qué pasa.** En Competir y en Inicio, ese enlace abre Ajustes por arriba (tema, colores, gráficos, zona horaria). El
campo del apodo está más de pantalla y media más abajo. En Rankings, en cambio, sale una ventanita para elegirlo ahí
mismo.

**Arreglo propuesto.** Que el enlace abra la misma ventanita de Rankings y, al guardar, se quede en Competir con el
torneo listo para «Empezar». Esfuerzo pequeño.

![Ajustes, por arriba](capturas/navegador-2026-12-07/07-apodo-lleva-arriba-de-ajustes.jpg)

### 8. Cada visita crea un invitado aunque no toque nada (media, coste)

**Qué pasa.** Al abrir la app por primera vez, antes de elegir nada, ya se crea el invitado. Una visita que mira la
bienvenida y se va hace 3 peticiones y **escribe 11 filas** en la base (medido con los contadores del servidor local).
Si la app se comparte en un grupo grande, 1.000 curiosos que solo miran son 11.000 escrituras (el 11 % del día del
plan gratis) y, en producción, también 1.000 usuarios anónimos de Firebase, de los 3.000 al día que da gratis.

**Arreglo propuesto.** Crear el invitado solo al pulsar «Entrar sin cuenta» o al empezar a jugar. Esfuerzo medio: el
arranque de la app da por hecho que el usuario ya existe, así que hay que tocarlo con cuidado y con sus pruebas.

### 9. Botones grises que no dicen por qué (media-baja)

**Qué pasa.** «Entrar sin cuenta →» está gris hasta marcar «Tengo 18 años o más», y parece texto, no un botón. En la
hoja de registro pasa lo mismo con «Continuar con Google». El principiante y el de prisa los tocaron y no pasó nada,
sin ningún aviso.

**Arreglo propuesto.** Botones siempre activos; si falta la casilla, un aviso corto al lado («Marca que tienes 18 años
o más») y la casilla resaltada. Esfuerzo pequeño.

![Bienvenida: el botón gris](capturas/navegador-2026-12-07/08a-bienvenida-boton-gris.jpg)
![Hoja de registro: Google gris](capturas/navegador-2026-12-07/08b-hoja-registro-google-gris.jpg)

### 10. Registrarse con Google cuesta tres toques (baja)

**Qué pasa.** En la bienvenida, «Continuar con Google» no entra: abre una hoja con la casilla de edad y otro «Continuar
con Google». Y un invitado que ya confirmó la edad la vuelve a encontrar sin marcar al registrarse.

**Arreglo propuesto.** La casilla de edad, una sola vez en la bienvenida, encima de los dos caminos (cuenta e
invitado); y en la hoja, ya marcada si el invitado la confirmó. El texto de aceptar las condiciones tiene que seguir a
la vista. Esfuerzo pequeño.

### 11. El invitado sin setups de prueba: el resumen no le invita a registrarse (baja)

**Qué pasa.** Al gastar sus 20 setups, el resumen sigue ofreciendo «Otra sesión» como botón principal; solo al tocarlo
sale el muro «Has usado tus 20 setups de prueba», que está bien hecho. Y el resumen le promete «el veredicto… lo verás
en el modo Examen», que un invitado no tiene.

**Arreglo propuesto.** Con 0 setups de prueba, «Crea tu cuenta gratis» en lugar de «Otra sesión», y «Regístrate gratis
para hacer el examen» en lugar de esa frase. Esfuerzo pequeño.

![Resumen con 0 de 20](capturas/navegador-2026-12-07/09a-resumen-invitado-0-de-20.jpg)
![El muro del invitado](capturas/navegador-2026-12-07/09b-muro-registro.jpg)

### 12. Progreso de una cuenta nueva: una lista de «Faltan 19 decisiones» (baja)

**Qué pasa.** Con pocas decisiones, «Mapa de tu ojo» enseña 25 filas seguidas de «Faltan 17, 18 o 19 decisiones». Y
abre en Nivel 1 aunque lo último jugado sea Nivel 2.

**Arreglo propuesto.** Mientras ninguna casilla tenga datos, una sola línea que explique cuánto falta y las categorías
plegadas; y abrir en el nivel con más decisiones. Esfuerzo pequeño.

![Progreso de una cuenta nueva](capturas/navegador-2026-12-07/10-progreso-faltan-decisiones.jpg)

### 13. Si no se puede copiar el enlace del duelo, el aviso se va en unos segundos (baja)

**Qué pasa.** Al retar a alguien, si el navegador no deja compartir ni copiar (pasa en algunos navegadores dentro de
otras apps), sale «Copia este enlace: …» y desaparece en unos segundos. No da tiempo a copiarlo a mano.

**Arreglo propuesto.** Enseñar siempre el enlace en la página del duelo, en un recuadro con un botón «Copiar». Esfuerzo
pequeño.

![El aviso del enlace](capturas/navegador-2026-12-07/11-duelo-aviso-copia-enlace.jpg)

### 14. Dos frases que se leen mal (baja)

- «Por qué salió», justo debajo de «Tocó el stop», se lee como «por qué se cerró», y es por qué apareció el setup.
  Mejor «La señal» o «Por qué apareció».
- En nivel Dirección salió «Por qué salió: con la EMA 50 por debajo de la 200…» (bajista) y debajo «Contexto: tendencia
  alcista». No se contradicen (son gráficos distintos), pero lo parece: decir de cuál es cada uno («en el de 5
  minutos», «en el de 1 hora»).

Esfuerzo pequeño (textos).

### 15. Al crear la cuenta, las preferencias se guardan dos veces (baja, coste)

**Qué pasa.** Justo al registrarse salen dos `PUT /api/yo/preferencias` seguidos (pasó con las dos cuentas). El segundo
sobra: una petición más por cuenta nueva (la base no escribe si no cambia nada). Parece una carrera entre los dos
efectos de `app/src/cuenta/SincronizarPreferencias.tsx`.

**Arreglo propuesto.** Que el segundo efecto no guarde mientras el primero no haya acabado. Esfuerzo pequeño.

**Corrección (2026-12-08).** No era un doble guardado: en el registro de red de esta prueba hay una sola lectura de las
preferencias antes de los dos PUT, así que el segundo era el guardado (a los 2 s) de un cambio de verdad que los dos
jugadores hicieron en Entrenar justo después de registrarse. Al investigarlo salió otro caso real, raro, que sí subía dos
veces; está arreglado. Detalle en [arreglos-9-a-15.md](arreglos-9-a-15.md).

## Lo que funciona bien

- **Los dobles toques**: «Empezar examen» y «Empezar el torneo» crean uno solo; dos toques en los botones de decidir
  guardan una sola respuesta; dos en «Siguiente» pasan un solo setup.
- **Con prisa de verdad** (una respuesta cada medio segundo: 30 en el examen y 20 en el torneo): todo guardado, sin
  errores.
- El muro del invitado («Has usado tus 20 setups de prueba… lo que has jugado se conserva») y la invitación del reto
  diario («Regístrate gratis para no perder tu racha»).
- **El duelo entre dos cuentas**: el enlace, la página del retado («Prisa_Prueba te reta a 10 setups. ¿Le ganas?») y el
  resultado en los dos lados, con el azar en la clasificación.
- La ventanita del apodo en Rankings, el perfil, los ajustes y el tema claro.
- Las preferencias no se reenvían al volver a abrir la app con cuenta: el recorte de escrituras de esta tarde,
  comprobado en un navegador de verdad.
- La consola, limpia de errores de la app. Solo salen los 403 previstos: la primera consulta de un invitado nuevo y, en
  el examen, «responde antes el anterior de este activo».

![El resultado del duelo](capturas/navegador-2026-12-07/12-duelo-resultado-bien.jpg)

## La velocidad

En un Chromium automático a tamaño de móvil, con la CPU 4 veces más lenta (un móvil medio) y red 4G (100 ms, 5 Mbps),
contra el servidor local:

| Paso | Tiempo |
|---|---:|
| Abrir la app hasta ver la bienvenida | 1,2 s |
| «Entrar sin cuenta» hasta Inicio | 0,9 s |
| Inicio hasta Entrenar | 0,1 s |
| «Empezar» hasta el primer gráfico listo | 0,7 s |
| Decidir hasta ver el resultado | 0,5-0,7 s |
| «Siguiente» hasta el siguiente gráfico listo | 0,2-0,3 s |

Cada petición a la API tardó de 10 a 60 ms en local. En producción la base está en Europa y cada una tardará algo más:
se medirá al publicar.

## Lo que no se ha podido probar

- **Instalar la app y los avisos.** El navegador integrado no registra el service worker («An unknown error occurred
  when fetching the script»), aunque `sw.js` se sirve bien. No es un fallo de la app: las pruebas de extremo a extremo
  lo cubren en Chromium.
- **El Google y el email de verdad** (Firebase): en local es el «Google de mentira».
- **Un móvil de verdad, con el dedo**: los toques son de ratón, con el tamaño y la identidad de un Pixel 8.

## Qué haría yo

- **Antes de publicar**, porque son pequeños y es lo que más confunde: 1a, 2, 3, 4, 5, 6 y 7. Caben en una sesión,
  con sus pruebas. **Hechos el 2026-12-07**, con capturas de antes y después: [arreglos-en-navegador.md](arreglos-en-navegador.md).
- **Antes de compartirla en grupos grandes**: 8 y 1b. **Hechos el 2026-12-07**, con medidas de antes y después:
  [invitado-y-spread.md](invitado-y-spread.md).
- **Cuando haya hueco**: del 9 al 15. **Hechos el 2026-12-08**, con capturas de antes y después:
  [arreglos-9-a-15.md](arreglos-9-a-15.md).

## Cómo repetirla

1. Con el servidor parado, copiar la carpeta `api/.wrangler/state/v3/d1` a otro sitio.
2. `npm run build:local -w @app/app` y, en una terminal aparte, `npm run dev:local -w @app/api`.
3. Abrir cada jugador en su dirección: `http://principiante.localhost:8787`, `http://habitual.localhost:8787`… Cada
   `*.localhost` es un navegador limpio.
4. Para registrar una cuenta con un email concreto, antes de pulsar «Continuar con Google», en la consola:
   `localStorage.setItem("acceso-local-google", "nombre@prueba.local")`.
5. Al acabar: borrar esas cuentas del «Google de mentira» (`POST /api/dev/cuenta` con
   `{"accion": "olvidar", "email": "…"}`), parar el servidor y devolver la carpeta `d1`.
