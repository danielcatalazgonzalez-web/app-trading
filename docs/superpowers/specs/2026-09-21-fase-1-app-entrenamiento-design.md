# App de entrenamiento para traders — Fase 1: documento de diseño

- **Fecha:** 2026-09-21
- **Estado:** borrador para revisión
- **Nombre provisional:** «¿Tú entrarías?» (el definitivo se decide antes de comprar el dominio)

---

## 1. Qué es y para quién

Una app para **entrenar y medir el criterio de un trader** con setups reales del mercado mostrados a ciegas. El usuario no adivina la siguiente vela: decide sobre setups completos (dirección, stop y objetivo), y la app mide con estadística si sus decisiones superan al azar.

Nace del artefacto «¿Tú entrarías?» (120 entradas reales del bot de oro del autor, a ciegas y medidas contra el azar) y lo generaliza a 26 activos.

**Público (todos, por fases):**
- traders aficionados que practican en su tiempo libre;
- quienes preparan retos de prop firms;
- traders con bot o estrategia propia (fase 2);
- academias, formadores y empresas (fase 4).

**Qué la diferencia** de FX Replay, Forex Tester, TradingView Bar Replay, ChartGuessr, TradeDrill, Trading Game, StockTrak o AmplifyME: entrena decisiones sobre setups reales y da un veredicto estadístico honesto frente al azar. Además ofrece las herramientas de gráfico que un trader espera de las apps grandes: indicadores configurables y dibujo (4.4).

**Posicionamiento y eslogan.** Toda la app gira alrededor de una sola pregunta: **«¿Le ganas al azar?»**.
- **Variantes:**
  - «¿Eres capaz de ganar al azar?», para la bienvenida y los anuncios largos.
  - «Tu ojo contra el azar», como subtítulo.
  - «Demuestra que no es suerte», para el examen y el certificado.
- **El mismo lenguaje en toda la app:** el veredicto (🟢🟡🔴), la tarjeta del reto diario y la revisión hablan siempre «contra el azar».
- **Datos públicos en anuncios** del tipo «La mayoría no le gana al azar. ¿Y tú?»: solo se usan cuando los datos reales de la app lo demuestran (principio 3).

## 2. Principios del proyecto

1. **Cero euros hasta que sea inevitable.** Se usan planes gratuitos y un subdominio gratuito hasta el lanzamiento. El primer gasto es el dominio (10–15 €/año), justo antes de abrir al público.
2. **Datos reales siempre en los ejercicios.** Nunca precios inventados: invalidarían la medición frente al azar y el certificado. Los datos sintéticos solo se contemplan para futuras lecciones de ejemplo.
3. **Honestidad.** La app compara con el azar y con otros usuarios. Nunca afirma que alguien «es rentable» ni promete ganancias.
4. **Seria y segura.** El resultado de un setup nunca llega al dispositivo antes de que el usuario responda. Seguridad por defecto en todas las piezas (sección 11).
5. **Crecer por fases.** Cada fase tiene su propio diseño, plan y lanzamiento.
6. **Nivel de app grande.** Lo que un trader da por hecho en TradingView (indicadores con parámetros a su gusto, herramientas de dibujo, tipos de gráfico) no puede faltar.

## 3. Hoja de ruta

| Fase | Contenido |
|---|---|
| **1** | **Este documento.** App gratuita: catálogo de setups, ejercicios de nivel 1 y 2, modos Entrenamiento y Examen con revisión, reto de fondeo simulado (versión sencilla), reto diario con notificaciones, progreso, puntuación tipo ajedrez con rangos, rankings y competiciones (torneo semanal, ligas, fondeo competitivo y duelos; decisión del 26-09-2026, diseño en `2026-09-26-rangos-rankings-competiciones-design.md`), lista de espera Pro y preparación para anuncios. |
| 2 | Pro: cobros (Stripe), «Analiza tu bot» (subir historial, informe, sugerencias de filtros validadas, test a ciegas privado) y examen certificado a prueba de trampas. |
| 3 | Ejercicios avanzados: órdenes limit/stop, stop y objetivo propios, tamaño de posición libre, gestión vela a vela. Reto de fondeo completo. |
| 4 | Aulas y empresas: grupos, paquetes asignados, panel del profesor, setups elegidos a mano. |
| 5 | Apps en App Store y Google Play (mismo código) y más idiomas. Los rankings y la dificultad por puntuación tipo ajedrez pasaron a la fase 1 (26-09-2026). |

## 4. Alcance de la fase 1

### 4.1 Activos (28)

| Familia | Activos | Fuente |
|---|---|---|
| Divisas principales | EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD, NZD/USD | HistData |
| Cruces | EUR/GBP, EUR/JPY, GBP/JPY, EUR/CHF, AUD/JPY | HistData |
| Metales | Oro, plata (HistData); platino, paladio (Dukascopy, al final) | HistData / Dukascopy |
| Materias primas | Brent (HistData); petróleo WTI (al final) | HistData / Dukascopy |
| Índices | S&P 500, Nasdaq 100, DAX 40, FTSE 100, Nikkei 225 (HistData); Dow Jones, IBEX 35 y Euro Stoxx 50 (Dukascopy, al final) | HistData / Dukascopy |
| Cripto | Bitcoin, Ethereum | Binance (datos públicos) |

**Activos (2026-10-01):** 22 en el hito 10, que se adelanta (diseño en `2026-10-01-hito-10-activos-design.md`, con ids, unidades, spreads y alias). El petróleo WTI y el Brent se añaden (familia nueva «Materias primas»). Platino, paladio, Dow Jones e IBEX 35 se dejan para el final de la fase, con Dukascopy, y también el WTI y el Euro Stoxx 50: HistData no los tiene después de 2023 y de 2019.

**Oro y EUR/USD (2026-09-22):** se bajan de HistData.com (gratis y sin cuenta), porque Dukascopy bloquea las descargas masivas y OANDA pide verificar la identidad. Desde 2022 los precios de HistData coinciden con los de Dukascopy; antes vienen de otra fuente, con diferencias de céntimos. HistData no trae volumen, y desde 2019 su reloj cambia de hora con el calendario europeo (la fábrica lo corrige). Para los demás activos se decidirá la fuente en el hito 8.

**Regla:** un activo solo entra si hay datos gratuitos de 1 minuto desde enero de 2018 y sus condiciones de uso permiten usarlos en la app. Los setups empiezan en enero de 2020; los dos años anteriores sirven para que los indicadores largos arranquen bien calculados. Si no, se aplaza sin bloquear al resto. Revisar esas condiciones es un paso obligatorio antes del lanzamiento público.

### 4.2 Estilos y temporalidades

- **Temporalidades:** M1, M5, M15, M30, H1, H4 y D1, todas construidas a partir de datos de 1 minuto. El día de trading cierra a las 17:00 de Nueva York, como en la mayoría de brokers, y H4 y D1 se alinean con ese cierre.
- **Intradía:** el setup se detecta en M5. Gráficos por defecto: M1 · M15 · H1.
- **Swing:** el setup se detecta en H1. Gráficos por defecto: H1 · H4 · D1.
- **Duración máxima de una operación:** 8 horas en intradía y 10 días de trading en swing. Si no toca ni stop ni objetivo, se cierra al precio de ese momento.

### 4.3 Estrategias (6)

Todas se calculan en la temporalidad de entrada. El setup ocurre al cierre de la vela de señal. **Stop** = 1,5 × ATR(14) de la temporalidad de entrada. **Objetivo** = distancia del stop × ratio.

| Estrategia | Señal | Ratio beneficio:riesgo | Indicadores |
|---|---|---|---|
| Cruce de medias (inspirada en el bot del autor) | EMA 9 cruza EMA 21 a favor de la EMA 50 (precio por encima de ella en compras, por debajo en ventas) | 1,5 | EMA |
| Rebote de RSI | RSI 14 vuelve a cruzar 30 hacia arriba (compra) o 70 hacia abajo (venta) | 1,2 | RSI |
| Cruce de MACD | La línea MACD (12, 26, 9) cruza su línea de señal | 1,5 | MACD |
| Bollinger | Una vela cierra fuera de la banda (20, 2) y la siguiente cierra dentro: operación hacia la media | 1,2 | Bollinger |
| Ruptura de rango | Cierre por encima del máximo o por debajo del mínimo de las 20 velas anteriores | 2,0 | Solo precio |
| Retroceso en tendencia | EMA 50 por encima de la EMA 200 (por debajo en ventas); el precio toca la EMA 21 y cierra rebotando a favor de la tendencia | 1,5 | EMA |

**Control del tamaño del catálogo:**
- No se genera un setup nuevo del mismo activo, estilo y estrategia mientras el anterior sigue abierto.
- Objetivo: entre 50.000 y 100.000 setups, equilibrados por activo, estilo y estrategia. Si sobran, se muestrea.
- Un 10 % del catálogo queda **reservado** y nunca se usa en la fase 1, para el examen certificado de la fase 2. *(Cambiado el 2026-11-11, decisión del autor: de esa reserva salen ahora el examen y el Competitivo; el certificado tendrá que hacerse con un tramo de datos posterior.)*
  - La reserva es el **tramo más reciente** de cada activo, no una muestra al azar. Así ningún fichero público, que siempre termina en el momento de su setup, contiene velas posteriores al inicio de la reserva ni, por tanto, sus resultados.
  - Cuando se añadan meses nuevos, la reserva pasa al nuevo tramo final y la antigua puede publicarse.

### 4.4 Gráficos de nivel TradingView

**Hito 4 (03-11-2026):** se hizo solo con indicadores: los 18 de `2026-11-03-hito-4-indicadores-design.md` (manda ese documento). El dibujo y los tipos de gráfico quedan fuera de la fase 1, según se pidan (decisión del autor: en un examen no se opera).

**Indicadores configurables (unos 40, los más usados de TradingView):**

| Grupo | Indicadores |
|---|---|
| Medias | SMA, EMA, WMA, HMA, VWMA, DEMA, TEMA, VWAP |
| Bandas y canales | Bollinger, Keltner, Donchian, Envolventes, Ichimoku, Parabolic SAR, Supertrend |
| Osciladores | RSI, Estocástico, Stoch RSI, MACD, CCI, Williams %R, Momentum, ROC, Awesome Oscillator |
| Tendencia y fuerza | ADX/DMI, Aroon |
| Volatilidad | ATR, Desviación típica, Ancho de Bollinger |
| Volumen | Volumen, OBV, MFI, Chaikin Money Flow, Acumulación/Distribución |
| Niveles | Puntos pivote (clásicos, Fibonacci, Camarilla), máximos y mínimos del día anterior, ZigZag, Fractales |

- **Parámetros:** cualquier período y parámetro, y tantas copias como se quiera (por ejemplo, EMA 3, 6, 10 y 200 a la vez), con su color y grosor.
- **Posición:** cada indicador va sobre el precio o en su propio panel, como en TradingView.
- **Plantillas:** se pueden guardar conjuntos de indicadores (por ejemplo «Mi scalping») y ponerlos con un toque.
- **Cálculo en la app:** los indicadores se calculan en la propia app a partir de las velas del setup, con las fórmulas estándar de TradingView. Por eso el setup trae velas de sobra para que las medias largas salgan bien (7.1).
- **Crecimiento del catálogo:** se añadirán más indicadores según los pidan los usuarios. No habrá lenguaje de scripts propio tipo Pine (sección 5).
- **Volumen:** en cripto, volumen real; en Dukascopy, volumen de ticks. Los datos de HistData (oro y EUR/USD) no traen volumen, y la app no muestra ese panel cuando no lo hay.

**Herramientas de dibujo:**
- Línea de tendencia, línea horizontal, rayo horizontal, rectángulo (zonas), retroceso de Fibonacci, texto y regla de medir.
- Lo dibujado se guarda con la respuesta y se ve en la revisión: «esto es lo que analizaste».

**Tipos de gráfico y manejo:**
- Velas japonesas, Heikin Ashi, barras, línea y área.
- Cruz de precisión, zoom y desplazamiento hacia atrás por las velas del setup.
- Tema claro y oscuro.
- Colores de los gráficos personalizables en Ajustes: cuatro temas ya hechos (entre ellos uno para daltónicos) o a mano (decisión del 24-09-2026, hito 3).

**Librería de gráficos: TradingView Lightweight Charts** (licencia Apache 2.0, gratuita y válida también para uso comercial y de pago). Los indicadores y las herramientas de dibujo se construyen encima.
- **Se descartó TradingView Advanced Charts.** Trae más de 100 indicadores y 110 herramientas de dibujo, pero su licencia gratuita es solo para empresas, con la app pública y sin partes de pago. Eso choca con el Pro de la fase 2.
- **Cuándo reconsiderarla:** con empresa constituida e ingresos, se puede valorar su licencia comercial.

### 4.5 Etiquetas y filtros

Cada setup lleva estas etiquetas: activo, familia, estilo, estrategia, indicadores de la estrategia, contexto y dificultad. **Todas se calculan solo con información anterior a la entrada.**

**Filtro por indicadores:** elegir, por ejemplo, «RSI y MACD» muestra los setups cuya estrategia usa al menos uno de los indicadores elegidos y ninguno más (aquí: Rebote de RSI y Cruce de MACD). La app carga esos indicadores en los gráficos, y el usuario puede añadir o quitar los que quiera. La opción «Solo precio» da acceso a la Ruptura de rango.

**Contexto** (se mide en H1 para intradía y en D1 para swing):
- **Tendencia:** alcista si la EMA 50 está por encima de la EMA 200 y el precio por encima de la EMA 50; bajista si ocurre lo contrario; rango en cualquier otro caso.
- **Volatilidad:** ATR 14 comparado con sus propias últimas 100 velas. Baja por debajo del percentil 25, alta por encima del 75 y normal entre ambos.
- **Sesión** (hora de Londres): Asia 00:00–07:59, Londres 08:00–12:59, Nueva York 13:00–21:59 y cierre 22:00–23:59.

**Dificultad** (fase 1: por reglas, de 0 a 3 puntos):
- +1 si el contexto no acompaña: la tendencia va en contra de la dirección del setup, o el mercado está en rango;
- +1 si la volatilidad es **extrema**: el ATR está por debajo del percentil 10 o por encima del 90 de sus últimas 100 velas. La etiqueta de volatilidad para filtrar sigue usando los percentiles 25 y 75.
- +1 si RSI o MACD contradicen la dirección (RSI por encima de 70 en compras o por debajo de 30 en ventas, o histograma del MACD en contra). **No se aplica a las estrategias de rebote** (RSI y Bollinger): en un rebote es normal que los indicadores aún vayan en contra.

Fácil = 0 puntos · Media = 1 · Difícil = 2–3. Si al generar el catálogo alguna categoría queda con menos del 15 % de los setups, se revisa la regla y se documenta el cambio.

*Decisión del 21-09-2026:* con Bitcoin, la regla inicial daba solo un 6 % de setups fáciles y ninguno en las estrategias de rebote. Con la regla actual, la simulación da 16 % fácil, 50 % media y 33 % difícil.

### 4.6 Presentación de un setup

- **Tres gráficos** (los de la sección 4.2 por defecto), cada uno con pestañas M1…D1. La app recuerda la elección para cada estilo.
- **En ordenador** se ven los tres a la vez. **En el móvil**, el primero grande y los otros dos debajo.
- **Sin chivatos:** todas las temporalidades terminan en el momento del setup. La última vela de cada temporalidad superior se muestra a medio formar, tal como estaba en ese instante.
- **Sin fechas ni precios reales:** el precio aparece como distancia a la entrada en la unidad natural del activo (pips en divisas, puntos en índices, dólares en metales y cripto). Se muestran el día de la semana y la hora, en la zona horaria del usuario.
- Líneas de stop y objetivo dibujadas en el gráfico, y la vela del setup marcada.
- En el nivel 2 no se muestra la dirección, y el stop y el objetivo aparecen a ambos lados.
- En ordenador hay atajos de teclado, como en el artefacto.

### 4.7 Ejercicios

- **Nivel 1, «¿Entrarías?»:** Entraría / No entraría / Dudo. El setup muestra dirección, stop y objetivo.
- **Nivel 2, «Dirección»:** Comprar / Vender / No operar. Stop y objetivo a la misma distancia en los dos sentidos (la de la estrategia).
- **Las respuestas son definitivas:** no se pueden cambiar una vez enviadas.

### 4.8 Resultado de un setup

- Se recorre el precio minuto a minuto desde la entrada. Gana si toca el objetivo antes que el stop y pierde si toca antes el stop.
- Si en el mismo minuto toca los dos, cuenta como stop.
- Se descuenta a la entrada un **spread típico por activo**, definido en una tabla de configuración de la fábrica.
- Si se agota el tiempo máximo, se cierra al precio de ese minuto y el resultado es una fracción de R.
- **Resultado en R:** objetivo = +ratio, stop = −1, ambos con el spread descontado.
- La fábrica precalcula el resultado de comprar y el de vender, porque el nivel 2 los necesita.

### 4.9 Modos

- **Entrenamiento:** tras cada respuesta, las velas posteriores aparecen animadas en el gráfico principal. Se ve si tocó stop u objetivo, el resultado en R y la explicación (estrategia, contexto y qué indicaban los indicadores). Un aviso fijo recuerda que un buen criterio también pierde operaciones y que el veredicto sale de muchas decisiones.
- **Examen:** paquete de 30, 60 o 100 setups de nivel 1 o 2. El servidor los elige, con los filtros del usuario, entre setups que nunca ha visto. No se revela nada hasta terminar; al acabar llega la revisión (4.11) y se pueden repasar los setups con su resultado.
- **Reto de fondeo** (4.12) y **reto diario** (4.13).

### 4.10 Medición frente al azar

**Nivel 1**
- **Métrica:** media de R de los setups en los que entró. «Dudo» cuenta como no entrar.
- **Ventaja** = esa media − media de R de todos los setups que vio en la sesión, que es lo que da en promedio elegir al azar el mismo número de setups.
- **Probabilidad de que sea suerte (valor p):** probabilidad de que una selección al azar del mismo número de setups, entre los que vio, iguale o supere su media.
- Aparte se muestra cómo salieron los setups marcados como «Dudo».

**Nivel 2**
- **Métrica:** media de R de los setups en los que operó, con la dirección que eligió.
- **Referencia:** esos mismos setups con dirección al azar (50 % compra y 50 % venta).
- **Ventaja** = su media − media de la referencia. El valor p es la probabilidad de que la referencia iguale o supere su media.

**Cálculo (actualizado el 22-09-2026):** el valor p se obtiene siempre por simulación, con 10.000 repeticiones y semilla fija, y cuenta los empates. Así es reproducible y no da más verdes de la cuenta. La aproximación normal fallaba porque los resultados solo toman unos pocos valores. Las pruebas comparan la simulación con el cálculo exacto en casos pequeños. Detalle en el diseño del hito 2.

**Veredicto:** exige un mínimo de 30 decisiones y 10 operaciones; si no se alcanzan, muestra «Aún no hay datos suficientes». Si el usuario entró en todo o en nada, muestra «No has filtrado: prueba a descartar setups».
- 🟢 **Ventaja sólida:** ventaja > 0 y p < 0,05.
- 🟡 **Prometedor, pero puede ser suerte:** ventaja > 0 y p < 0,20.
- 🔴 **Aún no se distingue del azar:** cualquier otro caso.

**Mapa de tu ojo:** el mismo cálculo por categoría (activo, estrategia, contexto y dificultad), solo para categorías con al menos 20 decisiones. Aquí 🟢 exige p < 0,01, porque con muchas categorías alguna saldría verde por pura suerte.

### 4.11 Revisión tras un examen

- **Veredicto:** semáforo con su frase (4.10), expresado en R por operación, por ejemplo «+0,21 R por operación frente al azar; probabilidad de que sea suerte: 8 %».
- **Posición:** «Mejor que el X % de los exámenes del mismo tamaño y nivel». Se muestra cuando hay al menos 50 exámenes comparables.
- **Puntos fuertes y débiles:** las categorías con mayor y menor ventaja, con un mínimo de 8 decisiones cada una. Se presentan como indicios, no como veredicto.
- **Plan:** botón «Practicar esto», que abre Entrenamiento con los filtros de su punto débil.
- **Frases prohibidas:** «eres rentable», porcentajes de traders rentables del mundo y cualquier promesa de ganancias.

### 4.12 Reto de fondeo simulado (versión sencilla)

- **Capital virtual:** 10.000, 25.000, 50.000, 100.000 o 200.000 $.
- **Reglas:** objetivo +10 %; pérdida máxima diaria del 5 % del saldo al inicio del día; pérdida máxima total del 10 % del capital inicial.
- **Periodo:** el usuario elige estilo y de 1 a 3 activos. El servidor elige al azar un periodo real de 30 días naturales, que queda oculto, priorizando el que tenga menos setups ya vistos por el usuario.
- **Orden:** los setups del periodo aparecen en orden cronológico, con un máximo de 5 por día de trading. Si hay más, se eligen 5 al azar sin alterar el orden.
- **Decisión en cada setup:** No entrar, o Entrar con un riesgo del 0,25 %, 0,5 %, 1 % o 2 % del saldo actual (el 0,25 % se añadió el 26-09-2026). Resultado = R × riesgo × saldo.
- Las operaciones se resuelven una a una; en esta fase no se tienen en cuenta los solapes.
- **Final:** el reto termina al alcanzar el objetivo (superado), al romper un límite (no superado) o al acabar el periodo sin llegar (no superado, sin romper reglas).
- Se puede pausar y continuar otro día, desde cualquier dispositivo con la misma cuenta.
- **Al terminar:** curva del saldo, «Si hubieras operado así ese mes, habrías ganado o perdido X $», revisión (4.11) y el aviso de que en real influyen además la psicología y la ejecución.

### 4.13 Reto diario

- **Setups:** 5 de nivel 1, iguales para todos en cada fecha: 1 fácil, 3 medios y 1 difícil, de 5 activos distintos. El servidor los prepara con 7 días de antelación.
- **Fecha:** cada usuario juega el reto de su fecha local, que cambia a medianoche.
- **Resultados:** al completar los 5, se ve el resultado de cada uno y el porcentaje de usuarios que entró.
- **Tarjeta para compartir** (texto e imagen) sin destripar nada: «¿Tú entrarías? · Reto #123 🟩🟥🟩⬜🟩 +2,4 R».
  - 🟩 = acierto: entró y el setup ganó, o no entró y el setup perdía.
  - 🟥 = fallo.
  - ⬜ = dudó.
- **Racha:** días locales seguidos con el reto completado.
- **Notificaciones:**
  - Aviso a la hora que elija el usuario.
  - Recordatorio a las 20:00 locales si no ha jugado y tiene una racha de 2 días o más.
  - Como máximo 2 al día, siempre con permiso explícito. Si el usuario las rechaza, la app no insiste.
- **Entrega:** web push desde la PWA. En Android funciona sin más. En iPhone solo si la app está añadida a la pantalla de inicio (iOS 16.4 o posterior), así que la app incluye una guía de instalación. Las apps nativas llegan en la fase 5.

### 4.14 Progreso

Mapa de tu ojo (4.10), historial de exámenes y retos, y racha.

### 4.15 Cuentas

- **Primera apertura:** se crea una sesión anónima, sin datos personales, protegida con una verificación anti-bots invisible (Cloudflare Turnstile).
- **Registro opcional** (hito 5): con enlace mágico por email o con Google. Conserva todo el progreso anónimo. La app no gestiona contraseñas propias.
- **Invitado y registrado (26-09-2026, diseño del hito 5):** la primera vez, una bienvenida ofrece crear la cuenta gratis o probar como invitado. El invitado tiene 15 setups de prueba en total, solo nivel 1 y filtros básicos (una opción en activo, estilo y dificultad, sin «Difícil»); examen, progreso, rankings y competiciones son para registrados. Si se entra en una cuenta existente desde un dispositivo donde se jugó como invitado, lo jugado allí se suma a la cuenta (cuenta la primera respuesta a cada setup).
- **Preferencias guardadas:** gráficos por defecto, indicadores visibles, zona horaria y hora del aviso.
- **«Borrar mi cuenta»** elimina todos sus datos.
- **Invitados inactivos (03-11-2026, hito 11):** se borran solos, con todo lo suyo, tras **90 días** sin actividad (antes, 30). La limpieza de cuentas anónimas de Firebase se deja apagada (§16, 3b).
- Solo mayores de 18 años; se confirma al registrarse.

### 4.16 Pro: lista de espera

> **Aplazada (03-11-2026, spec del hito 11):** la lista de espera y la pantalla Pro salen del hito 11. Vuelven cuando esté terminada la app gratuita.

- El botón «Pro» abre una pantalla con lo que incluirá: «Analiza tu bot», examen certificado, uso ilimitado y descarga de sesiones enteras para usar sin conexión (la versión gratuita guarda como mucho 5 setups; decisión del 24-09-2026).
- Formulario: email, plan de interés (mensual o anual), cuánto pagaría (5, 8 o 12 € al mes) y consentimiento. Se anuncia un «precio de fundador de por vida».
- **No hay cobros en la fase 1.** Las respuestas sirven para fijar el precio en la fase 2.

### 4.17 Preparación para anuncios y medición

- **Bienvenida (03-11-2026, hito 11):** se queda como está. Para usar la app hay que elegir entre crear la cuenta y entrar como invitado; desaparece «el reto de hoy como demo». El invitado ya juega el reto diario desde Inicio.
- **Aviso de cookies** en el que rechazar sea tan fácil como aceptar. Los píxeles de Meta y TikTok solo se cargan con consentimiento.
- **Analítica sin cookies** (Cloudflare Web Analytics) más eventos propios en la base de datos: primera apertura, primer ejercicio, reto diario completado, registro y alta en la lista de espera. Con ellos se calcula la retención a 1 y a 7 días. **Hecho en el hito 11** según su spec (`2026-11-03-hito-11-cookies-medicion-legal-design.md`): eventos con un cierre diario que guarda las cifras sin usuario, y un comando, `npm run metricas -w @app/api`, sin pantalla en la app. El alta en la lista de espera llegará con Pro.
- **Ninguna campaña de pago** hasta cumplir las señales de la sección 15.

## 5. Fuera de la fase 1

Cobros, «Analiza tu bot», certificado, órdenes limit/stop, stop y objetivo propios, gestión de la operación, aulas, apps nativas, lecciones y otros idiomas. Los textos se preparan para traducción, pero solo habrá español.

Tampoco entran un lenguaje de scripts propio tipo Pine ni catálogos de indicadores de la comunidad. El catálogo de indicadores y de herramientas de dibujo crecerá por fases según lo que pidan los usuarios.

## 6. Arquitectura

```
[Fábrica de setups: Python, en el PC del autor]
        │ sube los ficheros
        ▼
[Cloudflare R2: todo privado]
   ├── «antes» de cada setup
   └── «después» de cada setup
                    ▲ solo lo lee la API
[App PWA: Cloudflare] ⇄ [API: Cloudflare Worker] ⇄ [Cloudflare D1: base de datos]
                                   └─ verifica tokens de [Firebase Auth: cuentas]
        ▲                          │
        └─ notificaciones ── [Firebase Cloud Messaging] ◄── tarea programada de la API
```

| Pieza | Qué hace | Depende de | Tecnología |
|---|---|---|---|
| **Fábrica** | Descarga datos, construye temporalidades, calcula indicadores, estrategias, resultados y etiquetas, normaliza, exporta y sube | Dukascopy, Binance, R2 | Python 3.12, pandas, pyarrow, pytest |
| **Almacén** | Guarda los setups | — | Cloudflare R2, solo buckets privados |
| **App** | Interfaz, gráficos con herramientas de dibujo, editor de indicadores y plantillas, filtros, sesiones y respuestas en cola sin conexión | API, Firebase Auth, núcleo | React + TypeScript + Vite, PWA, TradingView Lightweight Charts, Vitest, Playwright |
| **API** | Entrega setups y registra respuestas; revela resultados; crea y cierra exámenes, retos de fondeo y reto diario; calcula veredictos y progreso; envía notificaciones programadas | D1, R2 privado, claves públicas de Firebase Auth, FCM, núcleo | Cloudflare Worker (TypeScript) |
| **Núcleo** | Tipos del formato de setup, motor de indicadores (4.4), estadística frente al azar, reglas del fondeo, rachas y fechas locales | — | Paquete TypeScript sin dependencias externas |
| **Base de datos y cuentas** | Usuarios, respuestas, sesiones, retos, suscripciones push, lista de espera, reportes y eventos | — | Cloudflare D1 (base de datos, solo accesible desde la API) y Firebase Auth (cuentas). Decisión del 22-09-2026; ver el diseño del hito 2. |
| **Notificaciones** | Entrega de avisos push | — | Firebase Cloud Messaging |

**Regla de oro:** todo lo que cuenta (veredictos, saldos del fondeo, rachas y estadísticas globales) lo calcula la API con el núcleo. La app solo lo muestra.

**Servir los setups (decisión del 21-09-2026):** ningún fichero de setups es público. Los 500 velas de un «antes» contienen el futuro de setups anteriores, así que publicarlos todos permitiría deducir resultados cruzándolos. Por eso:
- Todo se guarda en buckets **privados** de R2.
- La API entrega el «antes» de un setup solo si pertenece a una sesión del usuario que lo pide, y el «después», solo tras su respuesta.
- La API sirve también los datos del catálogo que necesitan los filtros.

El diseño detallado se hace en el hito 2.

**App y API juntas (decisión del 24-09-2026):** un único Worker de Cloudflare sirve la app y la API en la misma dirección (`/` y `/api/…`), en lugar de Cloudflare Pages más un Worker aparte. Detalle en `2026-09-24-hito-3-app-design.md`.

**Estructura del repositorio:**
```
fabrica/    Python: generación de setups
app/        PWA en React
api/        Cloudflare Worker, con las migraciones de D1 en api/migraciones
nucleo/     TypeScript compartido: estadística, reglas y tipos
docs/       diseño y planes
```

## 7. Datos

### 7.1 Ficheros del almacén

- **`catalogo/{activo}-{estilo}.json.gz`** (se queda en el PC; el cargador lo pasa a la tabla `setups` de D1): lista de setups con su id y sus etiquetas, sin resultados.
- **`antes/{id}.json.gz`** (privado; la API lo entrega solo para setups de una sesión del usuario): activo, estilo, estrategia, dirección, distancias de stop y objetivo, día de la semana, hora (UTC) y etiquetas. Para cada temporalidad, 500 velas (apertura, máximo, mínimo, cierre y volumen). No incluye valores de indicadores: la app los calcula (4.4). Los indicadores que usan las estrategias y las etiquetas los calcula la fábrica internamente y no se exportan.
- **`despues/{id}.json.gz`** (privado): velas posteriores en todas las temporalidades hasta la resolución, más un margen de 20 velas de la temporalidad de entrada. Incluye el resultado de comprar y el de vender: R, qué tocó y minutos hasta resolverse.
- **Ids imposibles de adivinar pero estables.** Se calculan con una clave secreta local (HMAC) a partir de activo, estilo, estrategia y momento. Así el mismo setup conserva su id cuando se regenera el catálogo con más activos o meses, y las respuestas guardadas no se rompen.
  - La clave vive en `fabrica/datos/secreto-ids.txt`, nunca se sube y hay que guardar una copia: si se pierde, cambian todos los ids.
  - El catálogo va ordenado por id, no por fecha.
- Los precios de ambos ficheros se expresan como distancia a la entrada.
- **La fecha y el precio reales** se quedan en el PC del autor, en un registro de auditoría de la fábrica, y nunca se suben.
- **Tamaño estimado:** 40–60 KB comprimidos por setup, así que 100.000 setups ocupan unos 4–6 GB, por debajo de los 10 GB gratuitos. Si la medición real supera 8 GB, el catálogo se reduce hasta caber.

### 7.2 Tablas (D1; el esquema exacto de cada hito está en su documento de diseño)

| Tabla | Contenido |
|---|---|
| `perfiles` | id, creado, es_anonimo, zona_horaria, hora_aviso, preferencias, mayor_edad_confirmado |
| `sesiones` | id, usuario, tipo (entrenamiento, examen, fondeo, diario), configuración, setups, estado, resultado, creada, terminada |
| `respuestas` | id, usuario, sesión, setup, nivel, decisión, riesgo, R obtenido, dibujos (máximo 20 KB), creada. Una única respuesta por sesión y setup |
| `retos_diarios` | fecha, número, setups |
| `suscripciones_push` | usuario, token, creada |
| `lista_espera` | email, plan, precio dispuesto, consentimiento, creada |
| `reportes` | usuario, setup, motivo, creado |
| `setups_ocultos` | setup, motivo |
| `eventos` | usuario, tipo, creado |

### 7.3 API

| Petición | Qué hace |
|---|---|
| `POST /sesiones` | Crea una sesión (tipo, filtros y tamaño). El servidor elige los setups; en examen y fondeo, siempre no vistos. Devuelve sus ids. |
| `POST /respuestas` | Registra una respuesta. La rechaza si ya existe o si el setup no pertenece a la sesión. En Entrenamiento y fondeo devuelve el «después» y el resultado. En Examen y reto diario solo confirma la respuesta. |
| `POST /sesiones/{id}/terminar` | Cierra la sesión y devuelve la revisión (examen), los resultados (reto diario) o el estado final (fondeo). |
| `GET /progreso` | Devuelve el mapa de tu ojo. |
| `GET /reto-diario?fecha=` | Devuelve los setups del reto de esa fecha. Solo acepta fechas entre ayer y mañana, para cubrir las zonas horarias. |
| `POST /push/suscribir`, `POST /reportes`, `POST /lista-espera`, `DELETE /cuenta` | Lo que indica su nombre. |
| Tareas programadas | Cada 15 minutos, envío de avisos. Cada día, preparación de los retos diarios. |

## 8. Flujos principales

1. **Entrenamiento:**
   1. La app pide una sesión con filtros y recibe un lote de ids.
   2. Pide sus «antes» a la API, dejando los 3 siguientes precargados.
   3. El usuario responde y la API guarda la respuesta, lee el «después» privado y devuelve el resultado.
   4. La app anima las velas posteriores y muestra la explicación.
2. **Examen:** igual, pero no se revela nada hasta terminar. Al terminar, la API calcula el veredicto y la revisión.
3. **Reto de fondeo:** la API crea el periodo y la sesión. Cada respuesta devuelve el resultado y el saldo nuevo, y la API aplica las reglas y decide si el reto termina.
4. **Reto diario:** la app pide el reto de la fecha local. Las respuestas se guardan sin revelarse; al completar las 5, la API devuelve los resultados, las estadísticas globales y la racha.

## 9. Pantallas

- **Inicio:** reto de hoy, continuar donde lo dejaste y racha.
- **Practicar:** filtros, nivel y modo.
- **Ejercicio:** gráficos con pestañas, barra de herramientas de dibujo y barra de decisión, como en el artefacto.
- **Editor de indicadores:** buscador del catálogo, parámetros, colores, panel y plantillas guardadas.
- **Resultado y revisión.**
- **Reto de fondeo:** configuración, progreso con el saldo y final.
- **Progreso.**
- **Ajustes:** cuenta, notificaciones, zona horaria e indicadores.
- **Pro:** lista de espera (aplazada, §4.16).
- **Legal:** un índice con el aviso legal, la privacidad, las cookies, las condiciones de uso y las bases de las competiciones, más el descargo y las licencias. Desde el hito 11, como plantillas con los huecos resaltados.
- **Guía para instalar la app en el móvil.**

## 10. Qué pasa cuando algo falla

- **Sin conexión:** se pueden seguir respondiendo los setups ya descargados (como mucho 5 en la versión gratuita; más con Pro). Las respuestas quedan en cola y los resultados se muestran al reconectar. Un aviso visible indica «Sin conexión».
- **Exámenes y retos a medias:** su estado vive en el servidor, así que se continúan desde cualquier dispositivo con la misma cuenta.
- **API o base de datos caídas, o sin cuota:** la app muestra un mensaje claro, deja las respuestas en cola y reintenta con esperas crecientes. Cada servicio envía un aviso por email al acercarse a su límite gratuito.
- **Setups defectuosos:**
  - La fábrica descarta los setups con más de 5 minutos seguidos sin velas en horario de mercado dentro de su ventana y los que tienen velas anómalas (una vela de 1 minuto con un rango de más de 10 veces el ATR de la temporalidad de entrada).
  - En intradía descarta además los que tendrían un cierre de mercado (fin de semana o festivo, más de 2 horas sin velas) dentro de sus 8 horas máximas. En swing los fines de semana son normales.
  - Los usuarios tienen el botón «Reportar setup». Con 3 reportes, el setup se oculta hasta revisarlo.
- **Errores de la app y la API:** se registran automáticamente con Sentry (plan gratuito, desde el hito 10), sin datos personales.
- **Notificaciones rechazadas o token caducado:** se borra el token y la app no insiste.
- **Fábrica:** si falla un activo, continúa con los demás y deja un informe. Sube primero los setups y el catálogo al final, de modo que nunca queda publicado un catálogo a medias.

## 11. Seguridad

Objetivo: una app seria y difícil de atacar. Ninguna app es invulnerable al 100 %, pero se aplican desde el primer día las prácticas estándar del sector, todas con herramientas gratuitas.

### 11.1 Integridad de los resultados (antitrampas)

- El resultado de cada setup vive en un almacén privado. Solo la API lo lee, y solo después de registrar la respuesta.
- Los «antes» tampoco son públicos: la API los entrega solo para los setups de la sesión del usuario. Si alguien descargara todos, podría cruzarlos y deducir resultados (hallazgo de la revisión del hito 1).
- Las respuestas son definitivas: la base de datos impone una sola por sesión y setup.
- En Examen, fondeo y reto diario los setups los elige el servidor, y no se aceptan respuestas a setups que no pertenezcan a la sesión.
- Veredictos, rachas, saldos del fondeo y estadísticas globales se calculan en el servidor.
- Los ids son aleatorios y ningún fichero público contiene fechas ni precios reales.
- **Límites de ritmo:** como máximo 30 respuestas por minuto y 500 resultados revelados al día por usuario. Así se frena a los robots que intenten recorrer el catálogo para copiar resultados.
- **Reserva del 10 %** del catálogo, nunca revelada, para el examen certificado de la fase 2 (4.3).

### 11.2 Cuentas y acceso

- **Firebase Auth**, sin contraseñas propias: cuenta anónima, enlace mágico por email o Google. Los tokens caducan pronto y se renuevan solos, y la API los verifica con las claves públicas de Google.
- **Turnstile** (anti-bots) al crear sesiones anónimas y al registrarse.
- **Aislamiento en la API (decisión del 22-09-2026, sustituye a la seguridad por filas):** la app nunca habla con la base de datos. Cada consulta de la API lleva el id del usuario sacado del token verificado, y hay pruebas que comprueban que un usuario no puede leer ni escribir datos de otro.
- **No se puede averiguar quién está registrado:** se activa la protección de Firebase contra la enumeración de emails (hito 3), y la API responde igual (404) si algo no existe o si es de otro usuario.
- **No hay clave maestra de base de datos que proteger:** D1 solo es accesible desde el propio Worker. Los secretos que haya, como los de FCM, viven solo como secretos de Cloudflare, nunca en la app ni en GitHub.

### 11.3 Red y navegador

- **Todo por HTTPS**, con HSTS.
- **Cabeceras de seguridad:**
  - Una política de contenido (CSP) estricta que solo permite nuestros dominios, y los de Meta y TikTok tras el consentimiento.
  - `frame-ancestors`, para impedir que la app se incruste en otras webs.
  - `nosniff` y `referrer-policy`.
- **La API solo acepta peticiones** desde el dominio de la app (CORS).
- **Protección DDoS y cortafuegos básico de Cloudflare**, más límites de ritmo por usuario y por IP en todas las rutas de la API (cifras en el diseño del hito 2).
- **Validación estricta** de todo lo que recibe la API, con esquemas. Los mensajes de error no revelan detalles internos.

### 11.4 Secretos y código

- **Secretos** solo en los gestores de secretos (Cloudflare y GitHub Actions), nunca en el código. El escaneo de secretos de GitHub está activado.
- **Dependencias** con versiones fijadas y alertas automáticas de vulnerabilidades (Dependabot).
- **Revisión de seguridad del código** antes del lanzamiento, con la lista OWASP Top 10, y en cada cambio importante.
- **Repositorio privado.**
- **Clave de Cloudflare para publicar** (la que usan las tareas de GitHub): solo con los permisos de Workers, Pages, D1 y R2 que necesita este proyecto, nunca la clave global de la cuenta (hito 3).

### 11.5 Cuentas de los servicios

- **Verificación en dos pasos (2FA) obligatoria** en GitHub, Cloudflare, Google/Firebase y el registrador del dominio. La activa el autor, con la guía de Claude.
- **Accesos personales:** nada de accesos compartidos. Si en el futuro entra alguien más, tendrá su propio usuario con los permisos mínimos.

### 11.6 Datos y copias de seguridad

- **Datos mínimos:** el email (si se registra) y la actividad en la app. En la fase 1 no hay datos de pago; en la fase 2 los gestiona Stripe y nunca pasan por nuestros servidores.
- **Cifrado** en tránsito y en reposo, que D1 y R2 aplican por defecto.
- **Copias de la base de datos:**
  - D1 guarda un historial que permite volver a cualquier minuto de los últimos días (Time Travel).
  - Además, una copia diaria propia (`wrangler d1 export`), hecha por una tarea programada gratuita de GitHub.
  - Se guarda cifrada en un bucket privado de R2, con 30 días de retención.
  - Antes del lanzamiento se prueba a restaurarla.
- **Actividad sospechosa** (muchos accesos fallidos o ritmos anómalos): queda registrada desde el hito 2 y, desde el hito 10, genera un aviso por email.

### 11.7 Anotado para la fase 2

- **Ficheros de «Analiza tu bot»:** tamaño máximo, solo CSV (se rechaza cualquier otro tipo, mire la extensión o el contenido), nunca se ejecutan, se guardan cifrados y el usuario puede borrarlos.
- **Pagos con Stripe:**
  - la API comprueba la firma de cada aviso de Stripe (webhook) y descarta los repetidos, para que un pago nunca se aplique dos veces;
  - los precios los fija el servidor con los ids de precio de Stripe; la app nunca envía importes;
  - una sola suscripción activa por usuario, para evitar cobros duplicados.
- **Certificado:** usa la reserva de setups nunca revelados y cualquiera puede verificarlo públicamente con un código.
- **Reconocimiento de fechas:** 500 velas diarias son unos dos años de gráfico, y un movimiento famoso (por ejemplo, el desplome de marzo de 2020) podría reconocerse. En entrenamiento se acepta. Para el certificado, se limitará el histórico visible o se excluirán los periodos más famosos.

## 12. Pruebas

**Automáticas.** Se ejecutan en GitHub en cada cambio; si fallan, no se publica.
- **Fábrica:**
  - Construcción de temporalidades e indicadores, comparados con valores de referencia.
  - Cada estrategia con casos preparados.
  - Cálculo del resultado: objetivo, stop, ambos en el mismo minuto, tiempo máximo y spread.
  - Etiquetas y dificultad.
  - Normalización: ningún fichero público contiene fechas ni precios reales.
- **Antichivatos:** en una muestra de setups, ninguna vela ni valor de indicador del «antes» es posterior al momento del setup, en ninguna temporalidad. Además, la vela a medio formar coincide con su reconstrucción desde los datos de 1 minuto.
- **Núcleo:**
  - Cada indicador del catálogo se compara con valores de referencia calculados con TA-Lib, la librería de análisis técnico de referencia. Los que usan las estrategias se comprueban también contra la fábrica, para que Python y la app den lo mismo.
  - Estadística con jugadores simulados, en 1.000 exámenes de 60 setups:
    - Uno que responde al azar obtiene 🟢 en el 6 % de los exámenes o menos.
    - Uno que conoce el resultado obtiene 🟢 en el 99 % o más.
  - La aproximación del valor p coincide con 10.000 simulaciones.
  - Reglas del fondeo: objetivo, límite diario, límite total y pausa.
  - Rachas y zonas horarias.
- **API:** no revela nada antes de la respuesta; rechaza respuestas duplicadas o ajenas a la sesión; aplica los límites de ritmo.
- **Aislamiento:** pruebas de que, a través de la API, un usuario no puede leer ni escribir datos de otro, y de que nada del «después» sale antes de responder.
- **App:** pruebas de extremo a extremo (Playwright) de los flujos principales, en tamaño de móvil y de ordenador.

**Manuales:**
- Comparar 20 setups con los gráficos de TradingView.
- Revisión de seguridad (11.4) y prueba de restauración de la copia.
- Beta cerrada de 1–2 semanas con 10–20 traders, en Android, iPhone y ordenador.

## 13. Legal (España y UE)

- **Aviso legal (LSSI):** titular, NIF y contacto.
- **Privacidad (RGPD):**
  - Qué datos se guardan y para qué.
  - Servidores en la UE.
  - Derechos del usuario y botón para borrar la cuenta.
  - Proveedores que tratan datos: Cloudflare, Google (Firebase) y Sentry.
- **Cookies:** aviso con «Aceptar» y «Rechazar» al mismo nivel. Los píxeles solo se cargan con consentimiento.
- **Descargo visible** en la bienvenida y en cada revisión: «Formación con datos históricos. No es asesoramiento financiero. Los resultados simulados no garantizan resultados reales».
- **Solo mayores de 18 años.**
- **Atribución de TradingView Lightweight Charts** (licencia Apache 2.0 con aviso de atribución).
- **Condiciones de uso de HistData, Dukascopy y Binance,** revisadas antes del lanzamiento público.
- **Políticas de anuncios de Meta y TikTok,** revisadas antes de la primera campaña. Ninguna promesa de ganancias, ni en la app ni en los anuncios.
- **Marca:** comprobar que el nombre no está registrado (OEPM/EUIPO) antes de comprar el dominio.
- **Textos legales:** Claude los redacta con plantillas estándar, y una gestoría o un abogado los revisa antes de empezar a cobrar (fase 2). **Desde el hito 11** están en la app como plantilla: los datos que faltan van en `app/src/legal/huecos.ts`, y `npm run huecos-legales -w @app/app` lista los que quedan (en el 3b, la publicación se niega si queda alguno).

## 14. Costes

| Concepto | Fase 1 | Cuándo empezaría a costar |
|---|---|---|
| Cloudflare: web, Workers, R2, Turnstile y Web Analytics | 0 € | Workers de pago (5 $/mes) si se superan 100.000 peticiones al día o el límite de CPU; R2 por encima de 10 GB |
| Cloudflare D1 | 0 € | Por encima de 5 GB, 5 millones de lecturas o 100.000 escrituras al día (entra en Workers de pago, 5 $/mes) |
| Firebase Auth | 0 € | Por encima de 50.000 usuarios activos al mes |
| Firebase Cloud Messaging | 0 € | Gratuito |
| Sentry | 0 € | Por encima de 5.000 errores al mes |
| GitHub (repositorio privado y tareas) | 0 € | Por encima de 2.000 minutos de tareas al mes |
| Datos (HistData, Dukascopy y Binance) | 0 € | Datos de pago solo cuando haya ingresos |
| Dominio | 10–15 €/año | Justo antes del lanzamiento público |
| Apple Developer / Google Play | — | Fase 5 |

## 15. Criterios de éxito de la fase 1

- **Técnicos:** todas las pruebas automáticas pasan, incluidas la antichivatos y la estadística con jugadores simulados (12).
- **Beta:** entre 10 y 20 testers, cada uno con al menos 100 decisiones, sin fallos bloqueantes.
- **Gasto:** 0 € hasta el final de la beta, y solo el dominio para el lanzamiento.
- **Señales para empezar a pagar anuncios** (propuesta, a revisar tras el lanzamiento): retención a 7 días del 20 % o más y al menos 100 altas en la lista de espera Pro. *(03-11-2026: la de las 100 altas queda pendiente hasta que haya Pro, §4.16; la retención la da `npm run metricas`.)*

## 16. Orden de construcción (hitos)

Cada hito termina con algo que se puede probar y enseñar.

**Renumeración (26-09-2026):** al añadir los hitos 8 y 9, los antiguos 8 (26 activos), 9 (bienvenida y textos legales) y 10 (cierre de seguridad y beta) pasan a ser 10, 11 y 12. Los documentos anteriores conservan la numeración antigua; manda esta lista.

**Orden de construcción (26-09-2026, decisión del autor; el hito 10 se adelanta el 27-09-2026):** la app se termina entera en local antes de publicar. Se construye en este orden: **5 → 10 → 7 → 6 → 8 → 9 → 4 → 11**. Después va **3b** (cuentas y publicación) y, por último, la beta (12). Primero lo de juego, porque es lo que más interesa al autor y nada de ello depende del hito 4. Lo que exige una dirección https o servicios reales se construye y se prueba en local con los sustitutos, y se comprueba de verdad en 3b: instalar la app en el móvil, las notificaciones (en iPhone, solo con la app instalada) y el acceso real con Google o por email.

1. **Fábrica con 3 activos** (oro, EUR/USD y Bitcoin): datos, temporalidades, indicadores, estrategias, resultados, etiquetas y exportación, con sus pruebas y la prueba antichivatos.
2. **Núcleo, base de datos y API:** estadística frente al azar, respuestas con revelado seguro y aislamiento entre usuarios, con sus pruebas. Todo en local; diseño en `2026-09-22-hito-2-nucleo-bd-api-design.md`.
3. **App: ejercicio y Entrenamiento:** gráficos con pestañas, filtros y niveles 1 y 2, con los indicadores básicos. Primera versión usable en la dirección gratuita. Se divide en **3a** (la app completa, probada en local) y **3b** (cuentas y publicación); diseño en `2026-09-24-hito-3-app-design.md`. Requisitos añadidos el 23-09-2026 (lista de comprobación del autor):
   - pantallas de «cargando», «vacío» y error en cada vista;
   - tiempo máximo por petición con reintento, y aviso si la API no responde;
   - caché de la app y del catálogo (nunca de datos personales);
   - avisos de gasto en Cloudflare al activar R2, que pide tarjeta aunque sea gratis;
   - elegir la librería de componentes y animaciones (candidatas del autor: Kokonut UI y BKlit UI) y capturas automáticas de cada pantalla para revisar la evolución visual;
   - al crear las cuentas de los servicios (lista del autor del 24-09-2026): protección de Firebase contra la enumeración de emails, clave de Cloudflare con permisos mínimos para publicar, y comprobar que ningún bucket de R2 ni carpeta de la web se puede listar ni leer desde fuera.
4. **Más indicadores** (03-11-2026): de 7 a 18, con el menú por grupos y con buscador; sin dibujo ni tipos de gráfico. Diseño en `2026-11-03-hito-4-indicadores-design.md`. *(El 14-10-2026 se adelantó una parte: con cuenta, cualquier período y varias copias de los 7 indicadores que ya había; ver la spec del hito 3.)* Lo que queda: **11 → 3b → 12**.
5. **Examen, revisión y progreso.** Las listas largas (historial) se paginan. Incluye el registro opcional (Google o enlace por email), «Borrar mi cuenta» y guardar en la cuenta las preferencias, como los colores de los gráficos (decisión del 24-09-2026). También la barra de navegación con Inicio, Entrenar y Perfil (decisión del 26-09-2026).
6. **Reto diario y notificaciones.** Los setups del reto diario salen de la reserva de competiciones (decisión del 26-09-2026).
7. **Reto de fondeo simulado.** Solo un reto abierto a la vez; se cierra solo tras 30 días sin jugarse (decisión del 26-09-2026). Diseño en `2026-09-26-hito-7-reto-fondeo-design.md`, que concreta la §4.12.
8. **Puntuación, rangos y rankings** (nuevo, 26-09-2026): puntuación tipo ajedrez, seis rangos, apodos y cuatro rankings. Diseño en `2026-09-26-rangos-rankings-competiciones-design.md`, concretado en `2026-10-25-hito-8-puntuacion-rangos-rankings-design.md`, que añade el torneo de fondeo ranked de 2 meses (decisión del 25-10-2026).
9. **Competiciones** (nuevo, 26-09-2026): torneo semanal, ligas, duelos y medallas. Mismo documento de diseño. El fondeo competitivo mensual sale de este hito: lo sustituye el torneo de fondeo del hito 8. **Nota (02-11-2026):** se hace como temporadas de rango, torneo semanal, duelos y medallas, sin ligas; diseño en `2026-11-01-hito-9-competiciones-design.md`.
10. **Fábrica con 22 activos** (el WTI, el Euro Stoxx 50 y los 4 de Dukascopy, al final). Diseño en `2026-10-01-hito-10-activos-design.md`.
11. **Cookies, píxeles, medición y textos legales** (hecho; spec `2026-11-03-hito-11-cookies-medicion-legal-design.md`). Incluye explicar los apodos públicos y las bases de las competiciones. La bienvenida se queda como está y la lista de espera Pro pasa a después de la app gratuita (decisiones del autor del 03-11-2026).
12. **Cierre de seguridad** (revisión, copias y 2FA) **y beta cerrada.** Incluye además repetir con los datos de la beta la simulación que fija los cortes de los rangos, y:
    - vigilancia gratuita de que la web y la API estén activas;
    - prueba de carga con usuarios simultáneos;
    - limpieza de dependencias sin usar y búsqueda de secretos en el historial antes de subir el código a GitHub;
    - avisos por email de actividad sospechosa, a partir del registro de peticiones rechazadas;
    - Sentry para los errores de la app y de la API (decisión del 24-09-2026).

## 17. Decisiones pendientes (no bloquean la fase 1)

- **Nombre definitivo:** se decide antes de comprar el dominio. Hasta entonces se usa el provisional, «¿Tú entrarías?».
- **Precio Pro:** se decide en la fase 2, con los datos de la lista de espera.
- **Anuncios dentro de la app** para los usuarios gratuitos, con Pro sin anuncios: se decide en la fase 2. Implican un aviso de cookies más completo y cambios en la política de seguridad (propuesta del autor, 24-09-2026).
