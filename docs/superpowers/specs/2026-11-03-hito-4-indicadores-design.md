# Hito 4: más indicadores

- **Fecha:** 2026-11-03
- **Estado:** aprobado por el autor el 2026-11-03 y hecho (rama `hito-4`); resultado en §17
- **Parte de:** `2026-09-21-fase-1-app-entrenamiento-design.md` (§4.4 y hito 4 de §16). Donde choquen, manda este documento. Sustituye el hito 4 de la fase 1: de «gráficos de nivel TradingView» queda solo el catálogo de indicadores.

## 1. Para qué

Que quien entrena encuentre los indicadores que usa en TradingView, para leer el setup como lo leería allí. Hoy hay 7 (SMA, EMA, Bollinger, RSI, MACD, ATR y volumen); con cuenta ya se ponen con cualquier período y varias copias (adelantado el 2026-10-14, spec del hito 3). Este hito añade los más importantes que faltan.

En palabras del autor: «que haya más selección de indicadores». El dibujo no: «al final es un examen, no estás operando realmente».

## 2. Objetivos, no objetivos y lo que lo estropearía

**Objetivos**

- Pasar de 7 a 18 indicadores, con las fórmulas de TradingView y sus valores por defecto.
- Un menú «+ Indicador» que siga siendo cómodo con 18: agrupado y con buscador, en el móvil y en el ordenador.
- Lo que ya funciona con los 7 vale para los nuevos: cualquier parámetro y varias copias con cuenta, uno con sus valores por defecto como invitado, colores fijos, se recuerdan entre setups.

**No objetivos**

- Herramientas de dibujo (decisión del autor).
- Tipos de gráfico (Heikin Ashi, barras, línea, área), colores y grosor a mano, plantillas: el autor no los pidió (decisión de Claude, ver §3).
- Volumen en los activos de HistData (decisión del autor, §8).

**Lo que lo estropearía**

- Un indicador que no dé lo mismo que en TradingView: quien lo compare dejará de fiarse de la app.
- Un indicador que «adivine» el futuro (chivato): ninguno puede usar velas posteriores a la que pinta.
- Un menú largo y plano en el que no se encuentra nada, o un gráfico aplastado por paneles en el móvil.

## 3. Decisiones

| Fecha | Decisión | Quién | Por qué |
|---|---|---|---|
| 2026-11-03 | **Solo indicadores.** Sin dibujo. | Autor | En un examen no se opera: dibujar no aporta. |
| 2026-11-03 | **El volumen se queda como está:** solo Bitcoin y Ethereum lo traen; en los otros 20, «Volumen» sigue sin poder elegirse, con su aviso. | Autor | Se valoraron los ticks de HistData (los tiene para los 20, pero son decenas de GB y regenerar el catálogo) y el volumen de Dukascopy (otra fuente, unas 50.000 peticiones con límite). Ver §5. |
| 2026-11-03 | **«Los más importantes que veas»:** la lista de §6 la elige Claude. | Autor | Delegado: «ya decide tú el diseño». |
| 2026-11-03 | **Sin indicadores de volumen nuevos** (VWAP, OBV, MFI, Chaikin, A/D). | Claude | Solo servirían en 2 de los 22 activos. |
| 2026-11-03 | **Fuera también los tipos de gráfico, los colores y el grosor a mano y las plantillas.** | Claude | No los pidió; añaden pantallas y ajustes sin acercarse a lo que quiere. Quedan para cuando se pidan (§13). |

## 4. Restricciones

- **Los precios van como distancia a la entrada** (sin precios reales, §4.6 de la fase 1). Solo valen indicadores que no dependen del nivel absoluto del precio: las Envolventes (un % del precio) o el ROC saldrían mal. Los 11 nuevos no dependen de él.
- **Cada setup trae 400 velas por temporalidad** (hito 10), de M1 a D1. Los indicadores se calculan en la app con esas velas y crecen con el «después» al revelar, como ahora.
- **El «día» es la vela D1 del setup** (cierre de las 17:00 de Nueva York, como los brokers). La última D1 del «antes» está a medio formar, así que «el día anterior» es siempre una vela ya cerrada: sin chivato.
- **Preferencias:** la API guarda las de la cuenta tal cual (hasta 8 KB); la app las valida al leerlas y descarta lo desconocido. No hace falta tocar la API ni la base de datos.
- **La paleta de líneas tiene 8 colores**, sobrios, ni verdes ni rojos (2026-10-14).

## 5. Enfoques

**Volumen** (decidido por el autor):

1. Contar los ticks de HistData por minuto (volumen de ticks, como MT5, de la misma fuente que los precios). Decenas de GB de descarga y regenerar los 20 activos.
2. Tomar el volumen de Dukascopy. Otra fuente con sus unidades; unas 50.000 peticiones con límite (más de 40 horas, riesgo de bloqueo).
3. **Dejarlo como está. Elegido por el autor.**

**Cómo construir los indicadores** (decisión de Claude, delegada):

1. **Cada indicador, descrito una vez y en un solo sitio** (su tipo, sus campos con mínimos y máximos, sus valores por defecto, sus períodos habituales, su grupo, dónde se dibuja, cuántas líneas tiene y sus niveles), y de esa descripción salen el menú, la clave, el nombre, la validación de las preferencias y las series del gráfico. Las fórmulas, en `nucleo/` como las de ahora. **Elegido.** Con 18 indicadores, repetir un `switch` por cada sitio (como ahora en `datos.ts`, `tipos.ts` y `preferencias.ts`) haría que cualquier olvido rompa un indicador sin avisar.
2. Seguir con un `switch` por sitio, como ahora. Menos cambios hoy, pero 11 indicadores nuevos en 5 o 6 sitios cada uno.
3. Una librería de indicadores (technicalindicators, trading-signals…). Descartada: sus fórmulas no siempre son las de TradingView (el suavizado del estocástico, la media del CCI, el arranque del SAR), añade una dependencia, y `nucleo/` ya tiene las piezas (SMA, EMA, media de Wilder, ATR).

## 6. Los indicadores

Los valores por defecto son los de TradingView (salvo SMA, EMA y WMA, que siguen en 20 como las de ahora). «Habituales» son los chips que se ponen de un toque; «Otro» abre los campos.

| Grupo | Indicador | Por defecto | Habituales | Campos (mín.-máx.) | Dónde | Líneas |
|---|---|---|---|---|---|---|
| Medias | SMA | 20 | 9, 20, 50, 100, 200 | período 2-500 | precio | 1 |
| | EMA | 20 | 9, 20, 50, 100, 200 | período 2-500 | precio | 1 |
| | **WMA** (nuevo) | 20 | 9, 20, 50, 100, 200 | período 2-500 | precio | 1 |
| Bandas y canales | Bollinger | 20-2 | 20-2 | período 2-500, desviaciones 0,5-5 | precio | 3 |
| | **Keltner** | 20-2-10 | 20-2-10 | período 2-500, multiplicador 0,5-5 (1 decimal), período del ATR 2-500 | precio | 3 |
| | **Donchian** | 20 | 20, 55 | período 2-500 | precio | 3 |
| Tendencia | **Parabolic SAR** | 0,02-0,02-0,2 | 0,02-0,02-0,2 | inicio 0,001-0,5, paso 0,001-0,5, máximo 0,01-1 (3 decimales; inicio ≤ máximo) | precio, en puntos | 1 |
| | **Supertrend** | 10-3 | 10-3, 7-3 | período del ATR 2-500, factor 0,5-10 (1 decimal) | precio, verde o rojo según el lado | 0 (colores de las velas) |
| | **ADX/DMI** | 14-14 | 14-14 | período de los DI 2-500, suavizado del ADX 2-500 | panel | 3 (+DI, −DI, ADX) |
| Osciladores | RSI | 14 | 7, 14, 21 | período 2-500 | panel, niveles 30 y 70 | 1 |
| | **Estocástico** | 14-1-3 | 14-1-3, 14-3-3 | %K 2-500, suavizado de %K 1-100, %D 1-100 | panel, niveles 20 y 80 | 2 (%K, %D) |
| | **Stoch RSI** | 3-3-14-14 | 3-3-14-14 | K 1-100, D 1-100, período del RSI 2-500, período del estocástico 2-500 | panel, niveles 20 y 80 | 2 (K, D) |
| | MACD | 12-26-9 | 12-26-9 | como ahora | panel | 3 |
| | **CCI** | 20 | 14, 20 | período 2-500 | panel, niveles −100 y 100 | 1 |
| Volatilidad | ATR | 14 | 7, 14, 21 | período 2-500 | panel | 1 |
| Volumen | Volumen | — | — | — | precio, abajo | 0 (como ahora) |
| Niveles | **Puntos pivote** (clásicos) | — | — | — | precio | 1 color para todos |
| | **Día anterior** (máximo y mínimo) | — | — | — | precio | 1 color para los dos |

**Por qué estos:** son los más usados de la lista de la fase 1 (§4.4) que caben con las restricciones de §4: los osciladores clásicos (estocástico, Stoch RSI, CCI), la fuerza de la tendencia (ADX/DMI), los dos seguidores de tendencia más populares en TradingView (SAR y Supertrend), los canales (Keltner, Donchian), la WMA y los niveles del día, que cualquier trader intradía mira.

**El nombre en el chip** sigue la regla de ahora (guion entre valores, coma decimal): «WMA 20», «Keltner 20-2-10», «SAR 0,02-0,02-0,2», «Supertrend 10-3», «ADX 14-14», «Estocástico 14-1-3», «Stoch RSI 3-3-14-14», «CCI 20», «Pivotes», «Día anterior».

## 7. Fórmulas

Las de TradingView. Donde la documentación de Pine trae el código de referencia de la función (`ta.sar`, `ta.supertrend`, `ta.dmi`, `ta.stoch`, `ta.cci`, `ta.wma`), se sigue ese código, incluido cómo arranca. Las medias exponenciales y de Wilder arrancan con la media simple, como ahora.

- **WMA:** pesos 1…n, el mayor en la vela más reciente.
- **Keltner:** media = EMA del cierre; bandas = media ± multiplicador × ATR (media de Wilder del rango verdadero) de su período.
- **Donchian:** máximo de los máximos y mínimo de los mínimos de las n últimas velas (incluida la actual); la media, su punto medio.
- **Parabolic SAR:** el de Wilder, como `ta.sar`.
- **Supertrend:** sobre (máximo + mínimo) / 2 y el ATR, como `ta.supertrend`. La línea va del color de las velas alcistas cuando está por debajo del precio y del de las bajistas cuando está por encima (los colores del tema, también el de daltónicos).
- **ADX/DMI:** +DI, −DI y ADX con medias de Wilder, como `ta.dmi`.
- **Estocástico:** %K = SMA (de su suavizado) de 100 × (cierre − mínimo) / (máximo − mínimo) de n velas; %D = SMA de %K.
- **Stoch RSI:** el estocástico aplicado al RSI (sobre el propio RSI, no sobre máximos y mínimos), con K y D como SMA.
- **CCI:** sobre (máximo + mínimo + cierre) / 3: (precio típico − su SMA) / (0,015 × desviación media).
- **Puntos pivote clásicos:** con el máximo, el mínimo y el cierre del día anterior: PP = (H + L + C) / 3; R1 = 2·PP − L; S1 = 2·PP − H; R2 = PP + (H − L); S2 = PP − (H − L); R3 = PP + 2·(H − L); S3 = PP − 2·(H − L). Cambian al empezar cada día.
- **Día anterior:** el máximo y el mínimo de la vela D1 anterior a la de cada vela.

**Niveles del día en D1:** en la temporalidad D1, «Pivotes» y «Día anterior» no se dibujan (en TradingView pasarían a semanales; aquí no compensa). Si el gráfico es D1, su chip sigue puesto y el menú lo dice en una línea («En D1 no se dibuja»). *(Decisión de Claude.)*

Si en un tramo no hay velas suficientes (el comienzo de la serie), la línea empieza más tarde, como ahora.

## 8. Volumen

Se queda como está (decisión del autor): «Volumen» solo se puede elegir en Bitcoin y Ethereum; en los demás activos sale desactivado con «Este activo no trae datos de volumen.». La nota de la fase 1 (§4.4, «Volumen») sigue valiendo.

## 9. El menú «+ Indicador»

- **Por grupos**, en el orden de §6, con el nombre del grupo encima de sus filas. Cada fila es como ahora: el nombre, sus chips habituales, los puestos de otro valor (pulsados) y «Otro» con sus campos y «Añadir».
- **Buscador** arriba, siempre visible: filtra por el nombre y por nombres alternativos, sin distinguir mayúsculas ni tildes («estocastico», «stochastic», «sar», «parabolic», «pivot», «adx», «dmi», «canal», «maximo»…). Los grupos sin resultados no salen. Sin ninguno: «Ningún indicador se llama así.».
- **Los campos con decimales** admiten la coma, como ahora, y comprueban sus relaciones (MACD: rápida menor que la lenta; SAR: inicio no mayor que el máximo).
- **En el móvil** es la misma hoja de ahora (`PanelDesplegable`), que ya se desplaza; el buscador no debe abrir el teclado solo al abrir la hoja.
- Los chips de los indicadores puestos, debajo del gráfico, no cambian.

## 10. En el gráfico

- **Sobre el precio:** medias, bandas, canales, SAR, Supertrend y niveles. **En su panel, debajo:** RSI, estocástico, Stoch RSI, MACD, CCI, ADX/DMI y ATR, cada uno en el suyo, como ahora.
- **Alto de los paneles:** hoy cada uno ocupa el 27 % del gráfico. Con varios, entre todos ocupan como mucho la mitad (cada uno, el 27 % o la mitad repartida, lo que sea menor), para que el precio siempre se lea. *(Decisión de Claude.)*
- **Colores:** cada línea toma un color de la paleta, seguidos, calculados con la lista entera, como ahora (quitar uno no cambia los demás). Los pivotes y el día anterior usan un solo color para todas sus líneas, con la PP más marcada y una etiqueta corta en el eje («PP», «R1», «S1»…, «Máx. día ant.», «Mín. día ant.») si la librería lo permite sin tapar las velas; si no, la leyenda del chip basta. El Supertrend usa los colores de las velas.
- **Gráficos pequeños:** enseñan solo lo que va sobre el precio, como ahora.

## 11. Invitado

La misma regla de ahora para los 18: un indicador en cada setup, el de su estrategia o el que elija para ese setup, solo con sus valores por defecto; los demás chips y «Otro», con candado. Pivotes y Día anterior no tienen valores: el invitado los puede elegir.

## 12. Pruebas

- **Núcleo:** cada fórmula nueva con una serie fija y sus valores esperados, calculados aparte (a mano en las cortas, y con un script de Python en `fabrica/scripts/`, como los valores de referencia de ahora, escrito desde el código de referencia de Pine sin tocar la fábrica). Casos de borde: velas insuficientes, series planas (máximo = mínimo en el estocástico, desviación cero en el CCI), el cambio de lado del SAR y del Supertrend.
- **Comprobación con TradingView:** en 2 setups reales (con el comando de comparación de la fábrica, §12.4 del hito 3), ver que 4 de los nuevos (estocástico, ADX, SAR y Supertrend) coinciden con los de TradingView en el mismo activo y la misma fecha. Se apunta el resultado.
- **App:** el buscador (nombres, alternativos, tildes, sin resultados), los grupos, «Otro» con decimales y relaciones entre campos, el candado del invitado, la validación de las preferencias (lo desconocido o fuera de rango se descarta), el alto de los paneles y los niveles del día (no en D1, cambio de día).
- **Extremo a extremo:** añadir y quitar dos de los nuevos en el móvil (393 × 852) y en el ordenador; accesibilidad del menú; capturas nuevas del menú abierto y del gráfico con paneles.

## 13. Fuera de este hito

- **Dibujo** (decisión del autor). La columna `dibujos` de `respuestas` (§6 de la fase 1) no se crea.
- **Tipos de gráfico, colores y grosor a mano, plantillas:** cuando se pidan.
- **Indicadores de volumen** (VWAP, OBV, MFI, Chaikin, A/D): con volumen en más activos.
- **Ichimoku:** su nube se adelanta 26 velas, justo en el hueco donde entra el «después»; dibujarla sin adelantar no sería la de TradingView.
- **ZigZag y fractales:** necesitan velas posteriores para confirmarse; al revelar, el último tramo cambiaría y confundiría.
- **Envolventes y ROC:** dependen del precio real (§4).
- **El resto de la lista de la fase 1** (HMA, VWMA, DEMA, TEMA, Williams %R, Momentum, Awesome, Aroon, desviación típica, ancho de Bollinger): según los pidan los usuarios.

## 14. Cambios en otros documentos

- **Fase 1, §4.4:** nota de que el catálogo de este hito son 18 indicadores (este documento); dibujo y tipos de gráfico pasan a «fuera de la fase 1, según se pidan».
- **Fase 1, §16, hito 4:** «Más indicadores» (este documento). El orden que queda: **11 → 3b → 12**.
- **Spec del hito 3, «No incluye»:** apuntar que el hito 4 se quedó en indicadores.

## 15. Lo que queda al constructor

- Cómo se escribe la descripción única de cada indicador (§5) y cómo la usan el menú, las claves, la validación y el gráfico.
- La lista exacta de nombres alternativos del buscador.
- Cómo se dibujan los puntos del SAR y las etiquetas de los niveles con Lightweight Charts 5.
- Cómo se obtienen los valores de referencia de las pruebas.
- Los textos nuevos, en `textos.ts`, con el estilo de los de ahora.

## 16. Orden

1. Núcleo: las 11 fórmulas con sus pruebas.
2. La descripción única de los 18 y la validación de las preferencias.
3. El gráfico: series, paneles, colores, niveles del día.
4. El menú: grupos, buscador, campos nuevos, invitado.
5. Extremo a extremo, capturas y la comprobación con TradingView.
6. Documentos (§14).

## 17. Resultado (2026-11-03)

Hecho en la rama `hito-4` con el plan `docs/superpowers/plans/2026-11-03-hito-4-indicadores.md` (8 tareas, en la sesión principal y con un revisor al final).

**Lo hecho**

- **Núcleo:** las 11 fórmulas (`nucleo/src/indicadores.ts`), comparadas en 9 casos reales con un script de Python aparte escrito desde el código de referencia de Pine (`fabrica/scripts/referencias_indicadores_nuevos.py` → `nucleo/test/referencias/indicadores-nuevos.json`), más casos a mano: tramos planos, precios negativos, cambios de lado, días sin D1.
- **La descripción única** de los 18 (`app/src/graficos/tipos.ts`): de ella salen clave, nombre, panel, líneas, niveles, decimales, validación de las preferencias y menú. Un tipo nuevo sin describir o sin dibujar no compila; el orden del menú (`TIPOS_INDICADOR`) es una lista aparte y hay que añadirlo a mano.
- **El gráfico:** SAR en puntos; Supertrend en dos tramos (el alcista con el color de las velas que suben, el bajista con el de las que bajan) y un hueco al cambiar de lado; pivotes y día anterior con su etiqueta en el eje.
- **El menú:** por grupos, con buscador (nombre, alias y grupo, sin tildes) y las notas de D1 y del volumen bajo su grupo.
- **Pruebas:** de extremo a extremo en móvil y ordenador (`app/e2e/indicadores.spec.ts`), de accesibilidad del menú, y capturas en `docs/capturas/hito-4/`.

**Decisiones tomadas al construirlo** (no estaban en este documento)

- **Los niveles del día no mueven la escala del precio.** Visto en el navegador: en M1 un R3 lejano dejaba las velas en una franja. Un nivel que cae lejos queda fuera de la vista.
- **El Supertrend son dos series con huecos**, no una con color por punto. Con una sola, al cambiar de lado una línea cruzaba el precio. Así lo pinta TradingView.
- **Los paneles se reparten por proporciones** (`setStretchFactor`), no por píxeles. Fijando píxeles panel a panel, el primero se quedaba en 12 px.
- **Cuándo no hay día anterior:** una vela intradía va sin niveles si queda más allá de las 24 horas de la última D1 conocida. Una D1 con otra detrás vale hasta que empieza la siguiente, por los días de 23 o 25 horas del cambio de hora de Nueva York.
- **El buscador también busca por el grupo:** «osc» da los osciladores.

**Arreglos tras la revisión final** (un revisor, toda la rama)

- **Tramos planos:** el CCI y el Stoch RSI daban valores falsos (±66,67, saltos de 0 a 100) con precios que no son exactos en coma flotante. Ahora el tramo plano se mira en los precios de la ventana y con un margen para el ruido.
- **En el móvil, los niveles del día van sin su nombre junto al eje** (taparía las últimas velas, como pasaba con entrada, stop y objetivo). El valor sigue en el eje.
- **El buscador se queda fijo arriba** al desplazar la lista (§9, «siempre visible»).

**Aplazado (menores de la revisión)**

- El buscador da resultados de más con búsquedas cortas («di» saca 8 filas). Se arreglaría buscando al principio de cada palabra.
- El chip del Supertrend no lleva puntos de color.
- El orden del menú, escrito a mano (ver arriba).
- Algunos nombres de líneas («(alcista)», «(+DI)», «Puntos pivote») están fuera de `textos.ts`, como los de antes («(media)»).
- La etiqueta accesible «Otro período de Parabolic SAR» (el SAR no tiene período).
- La búsqueda no se borra si el invitado cierra el menú con «Crea tu cuenta gratis».
- El extremo a extremo quita uno de los dos indicadores nuevos, no los dos.
- La regla de las 24 horas cuenta desde el primer minuto de la D1; hoy no se llega a ese caso, porque las D1 del «después» cubren el intradía.
- Visto de paso, de antes del hito: en pantallas bajas (iPhone 14 de Playwright, 390 × 664) el panel de indicador del móvil queda medio tapado por la barra de abajo.

**No se hace**

- **Comprobación con TradingView (§12):** decisión del autor (2026-11-03). Las fórmulas siguen el código de referencia de Pine; el revisor las comparó línea a línea, y el Supertrend con una versión literal de Pine aparte. Si algún día se compara: los pivotes de TradingView van en «Traditional» y «Auto» por defecto; aquí son «Classic» y diarios.
