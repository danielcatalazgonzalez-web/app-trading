# Fugas de información entre setups (antes del hito 3b)

Fecha: 2026-11-20. Rama `fugas-setups`, desde main 7a6fe4d.

## 1. Por qué

Antes de publicar (hito 3b) había cinco fugas conocidas por las que un jugador puede saber cómo acaba un setup antes de
contestarlo. Daniel quería medirlas de verdad, saber cuánto se saca con cada una y decidir una a una qué se cierra y qué
se acepta como límite.

## 2. Cómo se ha medido

`fabrica/scripts/medir_fugas.py` hace de atacante con un programa de correlación de formas:

- **Lo que usa el atacante:** solo lo que entrega la app, es decir, los «antes» de los setups que ve: velas en
  segundos respecto al momento, precios como distancia a la entrada multiplicada por la escala del setup, stop,
  objetivo, estilo y etiquetas. Nunca usa fechas ni precios reales.
- **Cómo busca:** compara las 24 últimas velas completas de cada temporalidad con todas las ventanas de 24 velas de
  los otros «antes» del mismo activo (correlación ≥ 0,9995). Luego comprueba el ajuste exacto `y = a·x + b` de las
  OHLC, con el error del redondeo, y que coincidan los huecos entre velas.
- **Cómo decide:** con lo que ese otro «antes» enseña después del momento, simula los dos lados (compra y venta). Usa
  la temporalidad más fina que lo decide y, si el stop y el objetivo caen en la misma vela, no decide.
- **Lo que no ve el atacante:** las fechas reales (`privado/tiempos.json`) solo sirven para montar el escenario como
  lo monta la API (qué setups públicos van al reto diario y al torneo) y para corregir la fuga 3. Los resultados
  (`privado/despues/`) solo sirven para corregir al atacante.
- **La fuga 3** usa además el histórico público (HistData, Binance), que tiene cualquiera: aquí, `datos/crudos`.

Resultado con el catálogo del 1 de octubre (22 activos, 132.000 setups, 13.200 de competición):

| Fuga | Lo que saca el atacante |
|---|---|
| 1. Un gráfico de competición enseña el futuro de otro anterior del mismo activo | Con los «antes» de toda la reserva: decide el 99,6 % y acierta el 99,2 % (R media +1,06; la óptima, +1,07). Una cuenta sola, solo con sus exámenes: decide el 22 % del 2.º examen, el 55 % del 6.º y el 67 % del 12.º, con casi un 100 % de acierto. Tras jugar 200 setups del Competitivo: el 60 % de su primer examen y el 81 % del 12.º |
| 2. Los gráficos de competición llegan al reto diario y al torneo semanal | Peor caso: el 74 % del torneo (nivel 2) y el 46 % del reto diario (nivel 1), con un 99,7 % de acierto. Tras 1 examen: el 27 % del torneo; tras 3, el 48 %; tras 10, el 58 %. Si solo llegasen las D1: el 11 % del torneo y el 13 % del diario |
| 3. Datos reales exactos en el «antes» | 125 de 125 setups (eurusd, xauusd, ger40, jp225, btcusd) encontrados en su fecha real en el histórico público, sin ninguna duda, en 1 ms cada uno. El catálogo generado es anterior al arreglo del 6 de noviembre: aún lleva el día real y los precios sin escalar (la escala no frena la correlación) |
| 4. Mirar el reto diario con un invitado | No hace falta medirlo: el invitado ve los 5 resultados al contestar el 5.º y la cuenta lo juega después |
| 5. Cosecha de ids con una cuenta de usar y tirar | 4.224 difíciles en la reserva: 141 exámenes, 22 días a 200 respuestas al día con una cuenta (55 con los medios) |

Qué temporalidad decide (peor caso, difíciles y torneo, la más fina que decide los dos lados): M1 1.520, M5 2.442,
M15 511, M30 250, H1 367, H4 65 y D1 5.

Alcance de los gráficos (400 velas): las H1 llegan unos 25 días atrás, las H4 unos 95 (67 en cripto) y las D1 unos 560
(400 en cripto).

**Lo que más pesa:** la fuga 3 hace de la 1 y de la 2 el mismo ataque con algo más de trabajo. Quien escriba este
buscador (~300 líneas) puede descargar HistData o Binance y saber cómo acaba cualquier setup, público o de
competición. Por eso se cierra lo que sale barato y lo demás se documenta como límite de usar datos reales.

## 3. Decisiones de Daniel (2026-11-20)

| Fuga | Opciones que hubo | Elegida |
|---|---|---|
| 1 | Aceptar; línea de tiempo por cuenta y activo (1-2 días en examen y Competitivo, la reserva por cuenta dura menos y la cosecha de la fuga 5 pasa de 22 días a horas); vigilar aciertos anómalos | **Aceptar como límite** |
| 2 | Colchón del alcance D1; colchón del alcance H4 (quedan el 11 % del torneo y el 13 % del diario); aceptar | **Colchón del alcance D1** |
| 3 | Regenerar con el código actual y aceptar la forma; además quitar la hora (no frena la búsqueda y la hora se deduce de los huecos) | **Regenerar y aceptar la forma** |
| 4 | Aceptar; enseñar los resultados al cerrar la fecha (el reto pierde el resultado al momento); solo con cuenta | **Aceptar** |
| 5 | Límite aceptado; vigilar aciertos anómalos; rotar la reserva con datos nuevos más adelante | **Límite aceptado** |

## 4. El colchón (fuga 2)

**Qué:** ningún setup público (Entrenar, reto libre, duelos y, al final de la lista, el reto diario y el torneo
semanal) puede resolverse dentro de lo que enseña algún gráfico de competición.

**Dónde:** en la fábrica (`generar_activo`), después de calcular el corte de la reserva y sin moverlo: la reserva
sigue siendo la misma, con los mismos setups y los mismos ids.

- `inicio_alcance` es la vela más antigua que enseña el «antes» de un setup en el momento del corte (la D1 número 400
  hacia atrás). Los «antes» de los setups de la reserva, que son todos del corte en adelante, empiezan siempre
  después.
- Un candidato anterior al corte solo sigue en el catálogo si su «después» entero (el fin del más lento de sus dos
  lados más las 20 velas de margen, como `MARGEN_VELAS_DESPUES` en `_generar_en`) acaba antes de `inicio_alcance`. Los
  demás se descartan y se cuentan en el informe como `colchon` en su grupo. El informe del activo apunta también
  `inicio_alcance` (es local, como `inicio_reserva`).
- La muestra pública (`_muestra`) se elige después, entre los que quedan. Sale con 450 por grupo si hay candidatos, y
  con los que haya si no: tras regenerar, el swing del DAX se queda en 428 y 409 (§9).
- El alcance usa la misma constante que los gráficos (`VELAS_ANTES`): si cambia una, cambia la otra.

**Lo que no cambia:** la API. El reto diario sigue siendo el bloque de los 220 públicos más recientes de cada activo y
el torneo, sus 60 últimos; simplemente ese bloque queda ahora unos 18 meses antes del corte (13 en cripto). Entrenar,
el reto libre y los duelos salen de 2020 a mediados de 2024 en vez de hasta finales de 2025, con el mismo número de
setups.

## 5. Regenerar (fuga 3) y cargar en local

- Se regenera todo el catálogo con el código actual: día fijo, precios escalados por setup, volumen relativo y el
  colchón. Lleva ~1 h y unos 5 GB en `fabrica/salida/` (sin subir: eso es del hito 3b).
- Después se carga en la D1 y el R2 locales (`npm run cargar:local -w @app/api`; los lotes cambian, así que es una
  carga completa que vacía la base local) y se vuelven a sembrar los datos que usan las pruebas e2e
  (`sembrar-rankings`, `sembrar-competir`).

## 6. Comprobación

Se vuelve a pasar `medir_fugas.py` con el catálogo nuevo:

- **Fuga 2:** 0 % decididos del reto diario y del torneo, también en el peor caso (todos los «antes» de competición).
- **Fugas 1 y 3:** se apuntan sus cifras con el catálogo nuevo, como límites aceptados.
- **Fuga 5:** se apuntan sus cifras con el catálogo nuevo.

## 7. Límites aceptados (para el hito 3b y el futuro)

1. **Fuga 1:** con un buscador de formas, los exámenes y el Competitivo de una misma cuenta acaban enseñando cómo
   acaban otros setups de competición. Solo lo cerraría una línea de tiempo por cuenta y activo, que encarece mucho la
   reserva y abarata la fuga 5.
2. **Fuga 3:** cualquier gráfico real se encuentra en el histórico público. Solo lo cerrarían datos sintéticos.
3. **Fuga 4:** el reto diario no tiene ranking desde el 2026-10-29; mirarlo antes con un invitado solo infla la racha
   propia y la R del perfil.
4. **Fuga 5:** una cuenta de usar y tirar ve los 4.224 difíciles en 22 días. Ocultar el id no sirve: el «antes» es el
   mismo para todos y él mismo es la clave.
5. Las tres dependen de un programa. Si hace falta más adelante, la herramienta común es vigilar los aciertos
   anómalos. Calibrarla necesita jugadores reales, así que tiene más sentido en la beta (hito 12).

## 8. Fuera de esta sesión (apuntado, no se toca)

Los límites de D1 del plan gratuito, el mapa del ojo, los puntos del examen incompleto, el formato de dólares y el
hito 3b.

## 9. Resultado (catálogo regenerado el 2026-11-20)

Mismo script y mismos parámetros (`fabrica/scripts/medir_fugas.py`, L = 24, umbral 0,9995), los 22 activos.

| | Antes | Después |
|---|---|---|
| Fuga 2, torneo semanal (peor caso) | 74,0 % decididos, 99,6 % aciertos | **0 localizados** de 1.320 |
| Fuga 2, reto diario (peor caso) | 46,0 % decididos, 99,8 % aciertos | **0 localizados** de 3.520 |
| Fuga 2, solo D1 / solo H4 y D1 | 11–13 % / 43–46 % | 0 / 0 |
| Fuga 2 tras 1, 3 y 10 exámenes | semanal 27 %, 48 %, 58 % | 0, 0, 0 |
| Fuga 1, peor caso | 99,6 % decididos, 99,2 % aciertos | 99,4 %, 99,3 % (límite aceptado) |
| Fuga 1, una cuenta: exámenes 2, 6 y 12 | 22 %, 55 %, 67 % | 22 %, 56 %, 67 % |
| Fuga 1, tras 200 del Competitivo: examen 1 y 12 | 60 %, 81 % | 60 %, 81 % |
| Fuga 3 | 125 de 125, únicos, 1 ms | igual (límite aceptado) |
| Fuga 5 | 4.224 difíciles, 22 días | igual (límite aceptado) |

- La reserva tiene los mismos 600 ids por activo que antes. Los públicos siguen en 450 por grupo salvo el swing del DAX
  (428 y 409), y el catálogo pasa de 132.000 a 131.937 setups.
- Las decisiones que quedan (todas de la fuga 1) salen casi siempre de M1–M15: H1, H4 y D1 deciden 7 de 4.191, frente
  a 437 de 5.160 antes. Las de esas temporalidades largas eran casi todas de la fuga 2.
