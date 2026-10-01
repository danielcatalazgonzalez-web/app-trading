# Hito 10 — Fábrica con 22 activos (documento de diseño)

- **Fecha:** 2026-10-01
- **Estado:** pendiente de revisión por el autor
- **Parte de:** `docs/superpowers/specs/2026-09-21-fase-1-app-entrenamiento-design.md` (hito 10 de §16). Se adelanta: el orden pasa a ser **5 → 10 → 7 → 6 → 8 → 9 → 4 → 11**, luego 3b y 12. Concreta su §4.1 y cambia el tamaño del catálogo fijado en el hito 1 (`2026-09-21-hito-1-fabrica-de-setups.md`). Donde este documento y los anteriores difieran, manda este.

## 1. Objetivo

Pasar de 3 activos (oro, EUR/USD y Bitcoin) a **22** (eran 24; el WTI y el Euro Stoxx 50 se aplazan, ver §2), antes del reto de fondeo, para que Entrenar, el examen y los retos tengan variedad desde el principio. El catálogo nuevo tiene que caber en el plan gratuito de R2 con los 6 activos que se añadirán al final (28), y cargarse en local en minutos, no en horas.

**Éxito:** con la fábrica se descargan y generan los 22 activos; la carga local los deja listos en menos de 30 minutos; en la app aparecen agrupados en seis familias, en el orden de la configuración, y se encuentran por su nombre o por sus alias («us500», «crudo»…). Una sesión con activos nuevos funciona igual que con los de ahora.

## 2. Decisiones

| Fecha | Decisión | Por qué |
|---|---|---|
| 2026-09-27 | **Antes del reto de fondeo.** | El reto se juega sobre activos reales; con 3 se repetirían enseguida. |
| 2026-09-27 | **24 activos de HistData y Binance ahora; platino, paladio, Dow Jones e IBEX 35 al final, con Dukascopy.** Se añaden el petróleo WTI y el Brent (familia nueva «Materias primas»). | HistData los tiene gratis desde 2010 y ya funciona; Dukascopy bloquea las descargas masivas. |
| 2026-09-27 | **6.000 setups por activo** (500 por cada estilo × estrategia, 10 % de reserva) **y 400 velas por temporalidad.** | 28 activos caben en unos 7,7 GB, dentro del límite de 8 GB (R2 gratis llega a 10). |
| 2026-09-27 | **Se regeneran los 24 con las reglas nuevas** (enfoque A), también oro, EUR/USD y Bitcoin. | Un catálogo uniforme. Los ids son estables: los tres activos de ahora conservan la mitad de sus setups. |
| 2026-10-01 | **Sin relleno con Dukascopy.** Los huecos de HistData se quedan: la fábrica descarta los setups con huecos y el informe dice cuántos. | Evita mezclar fuentes con cortes distintos. |
| 2026-10-01 | **La fábrica genera por activo:** cada uno en su carpeta, y solo se sustituye el que se genera. | Con 29 GB libres, regenerar todo en una carpeta aparte pediría espacio doble; y añadir los 4 del final solo genera esos 4. |
| 2026-10-01 | **Carga local completa o solo de activos nuevos.** Si un activo ya cargado cambia, carga completa. | Sustituir setups a medias rompería las sesiones que los usan. Cómo actualizar en producción sin borrar nada se decide en 3b. |
| 2026-10-01 | **La carga completa vacía la base local** (como recién creada), también usuarios y respuestas. | La app aún no está publicada; no hay datos que conservar. |
| 2026-10-01 | **El WTI se aplaza al final, con Dukascopy** (quedan 23 activos ahora; 28 al final con el WTI y los otros 4). | Al descargar, HistData no tiene el WTI (WTIUSD) después de 2023, y la regla de la §4.1 de la fase 1 dice que un activo sin datos gratuitos se aplaza sin bloquear al resto. El Brent sí está y queda en «Materias primas». |
| 2026-10-01 | **El Euro Stoxx 50 también se aplaza al final, con Dukascopy** (quedan 22 activos ahora; 28 al final). | HistData solo tiene el Euro Stoxx 50 (ETXEUR) hasta 2019; misma regla que el WTI. |
| 2026-10-01 | **Con filtro de activos, la API busca por activo** (índice nuevo, migración 0003). | La API mira como mucho 2.000 filas al azar por sesión: con 4 veces más setups, «Oro + una estrategia» daría unos 14 de 20, y un examen de 60 con esos filtros fallaría. |

## 3. Alcance

**Incluye:** los 22 activos en la configuración de la fábrica; la salida por activo con su informe y la lista de activos; la carga local rápida; la búsqueda por activo en la API; las familias, el orden y los alias en la app; la comprobación de la hora de los activos nuevos; descargar, generar y cargar los 22 en local.

**No incluye:** platino, paladio, Dow Jones e IBEX 35 (al final de la fase, con Dukascopy); la subida a producción (3b); actualizar el catálogo cada mes; volumen en los activos nuevos (ni HistData ni el precio de Binance que usamos lo dan útil, igual que el oro ahora).

## 4. Los 22 activos

Spread típico en unidades (en % del precio en cripto). Zona: la del mercado, que la fábrica usa para el horario habitual y los huecos. H4 y D1 siguen alineados con el cierre de las 17:00 de Nueva York en todos, como en los brokers (§4.2 de la fase 1).

| id | Nombre | Familia | Fuente · símbolo | Unidad (tamaño) | Decimales | Spread | Zona | Alias de búsqueda | TradingView |
|---|---|---|---|---|---|---|---|---|---|
| eurusd | EUR/USD | divisas | HistData · EURUSD | pips (0,0001) | 1 | 1,0 | Nueva York | euro, fiber | OANDA:EURUSD |
| gbpusd | GBP/USD | divisas | HistData · GBPUSD | pips (0,0001) | 1 | 1,4 | Nueva York | libra, cable | OANDA:GBPUSD |
| usdjpy | USD/JPY | divisas | HistData · USDJPY | pips (0,01) | 1 | 1,2 | Nueva York | yen | OANDA:USDJPY |
| usdchf | USD/CHF | divisas | HistData · USDCHF | pips (0,0001) | 1 | 1,5 | Nueva York | franco, swissy | OANDA:USDCHF |
| audusd | AUD/USD | divisas | HistData · AUDUSD | pips (0,0001) | 1 | 1,2 | Nueva York | aussie | OANDA:AUDUSD |
| usdcad | USD/CAD | divisas | HistData · USDCAD | pips (0,0001) | 1 | 1,6 | Nueva York | loonie | OANDA:USDCAD |
| nzdusd | NZD/USD | divisas | HistData · NZDUSD | pips (0,0001) | 1 | 1,8 | Nueva York | kiwi | OANDA:NZDUSD |
| eurgbp | EUR/GBP | cruces | HistData · EURGBP | pips (0,0001) | 1 | 1,5 | Nueva York | | OANDA:EURGBP |
| eurjpy | EUR/JPY | cruces | HistData · EURJPY | pips (0,01) | 1 | 1,8 | Nueva York | | OANDA:EURJPY |
| gbpjpy | GBP/JPY | cruces | HistData · GBPJPY | pips (0,01) | 1 | 2,5 | Nueva York | | OANDA:GBPJPY |
| eurchf | EUR/CHF | cruces | HistData · EURCHF | pips (0,0001) | 1 | 2,0 | Nueva York | | OANDA:EURCHF |
| audjpy | AUD/JPY | cruces | HistData · AUDJPY | pips (0,01) | 1 | 2,0 | Nueva York | | OANDA:AUDJPY |
| xauusd | Oro | metales | HistData · XAUUSD | $ (1) | 2 | 0,30 | Nueva York | gold, xau | OANDA:XAUUSD |
| xagusd | Plata | metales | HistData · XAGUSD | $ (1) | 3 | 0,03 | Nueva York | silver, xag | OANDA:XAGUSD |
| brentusd | Petróleo Brent | materias_primas | HistData · BCOUSD | $ (1) | 2 | 0,04 | Nueva York | crudo, oil, ukoil | OANDA:BCOUSD |
| spx500 | S&P 500 | indices | HistData · SPXUSD | puntos (1) | 1 | 0,5 | Nueva York | spx, us500, sp500 | OANDA:SPX500USD |
| nas100 | Nasdaq 100 | indices | HistData · NSXUSD | puntos (1) | 1 | 1,5 | Nueva York | ndx, us100, ustec | OANDA:NAS100USD |
| ger40 | DAX 40 | indices | HistData · GRXEUR | puntos (1) | 1 | 1,5 | Berlín | dax, de40, alemania | OANDA:DE30EUR |
| uk100 | FTSE 100 | indices | HistData · UKXGBP | puntos (1) | 1 | 1,5 | Londres | ftse | OANDA:UK100GBP |
| jp225 | Nikkei 225 | indices | HistData · JPXJPY | puntos (1) | 0 | 10 | Nueva York (*) | nikkei, n225 | OANDA:JP225YJPY |
| btcusd | Bitcoin | cripto | Binance · BTCUSDT | $ (1) | 2 | 0,05 % | Nueva York | btc | BINANCE:BTCUSDT |
| ethusd | Ethereum | cripto | Binance · ETHUSDT | $ (1) | 2 | 0,06 % | Nueva York | eth, ether | BINANCE:ETHUSDT |

- (*) **El Nikkei, con la zona de Nueva York** (2026-10-01): al comprobar la hora (§9), su pausa cae de 16:00 a 18:00 de Nueva York todo el año desde 2021 (el CFD sigue el horario de los futuros de Estados Unidos) y se mueve una hora en la de Tokio. La conversión a UTC es correcta; lo que cambia es la zona que marca su horario habitual.
- **Familias, en este orden:** `divisas` «Divisas», `cruces` «Cruces», `metales` «Metales», `materias_primas` «Materias primas», `indices` «Índices», `cripto` «Cripto». Dentro de cada familia, el orden de la tabla.
- **Aplazado:** `wtiusd` «Petróleo WTI» (materias_primas, $ con 2 decimales, spread 0,04, alias crudo, oil, usoil; TradingView OANDA:WTICOUSD). Sus datos de HistData de 2018 a 2023 se quedan descargados; falta 2024-2026.
- **Aplazado:** `eu50` «Euro Stoxx 50» (indices, puntos con 1 decimal, spread 2,0, zona Berlín, alias stoxx, sx5e; TradingView OANDA:EU50EUR). HistData solo lo tiene hasta 2019.
- **Los ids de oro, EUR/USD y Bitcoin no cambian.** El nombre, la familia y la unidad que ya ve la app tampoco.
- **`Activo`** (fábrica) gana `alias: tuple[str, ...]` y `tradingview: str`. La auditoría (`fabrica auditar`) usa `tradingview` en vez de su tabla de tres símbolos.
- **Periodo:** los setups van del 1 de enero de 2020 al 1 de septiembre de 2026 (sin incluirlo); los datos se descargan desde enero de 2018, para que los indicadores largos y el contexto diario arranquen bien calculados.

## 5. El catálogo

- **500 setups por grupo** (estilo × estrategia, 12 grupos): `--max-por-grupo` pasa a 500 por defecto. De cada grupo, el 10 % es reserva (50) y el resto público (450). Un grupo con menos candidatos los usa todos y el informe lo muestra.
- **400 velas por temporalidad** en el «antes» (`VELAS_ANTES = 400`). El «después» no cambia.
- **Tamaño, medido con la salida actual:** el «antes» pesa 47,2 KB con 500 velas (unos 38 con 400) y el «después» 10,3 KB, unos 48 KB por setup. 22 activos son 132.000 setups y unos **6,0 GB**; 28 activos, 168.000 y unos **7,7 GB**.
- **El informe estima el catálogo completo:** `kb_medio_por_setup × 28 × 6.000`, y avisa si pasa de 8 GB (sustituye a la estimación sobre 100.000 setups).
- **Reserva, dificultad y prueba antichivatos,** como ahora: la reserva es el tramo más reciente de cada activo; el informe avisa si una dificultad baja del 15 %.
- **Para el fondeo** salen unos 75 setups al mes por activo entre los dos estilos (unos 37 en intradía). La spec del hito 7 se revisa con esto (§10).

## 6. La fábrica por activo

- **Carpeta de cada activo:** `salida/<id>/` con `publico/antes/`, `publico/catalogo/<id>-<estilo>.json.gz`, `privado/despues/`, `privado/reserva/antes/`, `privado/reserva.json`, `auditoria.csv` e `informe.json`.
- **Informe del activo:** lo de ahora (velas, recuentos por estilo y estrategia, inicio de la reserva) más `lote` (16 caracteres hexadecimales al azar, nuevo en cada generación), `generado` (fecha UTC), `desde`, `hasta`, `max_por_grupo` y `velas_antes`.
- **Sustitución segura por activo:** se genera en `salida/<id>.nueva/` y, si sale bien, sustituye a `salida/<id>/`. Si un activo falla, su carpeta anterior se queda como estaba y el error va al informe general; los demás siguen.
- **Ficheros generales,** que se reescriben al final de cada `generar` a partir de las carpetas que haya:
  - `salida/activos.json`: `{ v: 1, activos: [{ id, nombre, familia, unidad, alias }] }`, en el orden de la configuración, solo con los activos que tienen carpeta;
  - `salida/informe.json`: el informe de cada activo, el total, la dificultad, el tamaño y los avisos. Avisa también si hay activos generados con parámetros distintos (`desde`, `hasta`, `max_por_grupo` o `velas_antes`) y de las carpetas de activos que ya no están en la configuración (no entran en `activos.json`).
- **`--activos todos`** genera (o descarga) todos los de la configuración.
- **La salida antigua** (todo junto en `salida/publico`…) no se mezcla: `generar` se niega con «La salida tiene el formato antiguo: bórrala y genera de nuevo». Sigue la marca `.salida-fabrica` para no borrar nunca una carpeta ajena.
- **Disco:** antes de cada activo, `generar` comprueba que quede al menos 1 GB libre; si no, para con un mensaje claro (lo ya generado se queda).
- **`descargar`:** si un activo falla, se informa y se sigue con los demás; al final, código de salida 1 si alguno falló.
- **Auditoría:** `fabrica auditar --id` busca el setup en el `auditoria.csv` de todos los activos.

## 7. La carga local

`npm run cargar:local -w api` (reescrito) lee `salida/activos.json` y el `lote` de cada activo, y lo compara con lo que ya cargó, apuntado en `api/.wrangler/state/catalogo-cargado.json` (`{ v: 1, activos: { id: lote } }`). Como vive dentro del estado local, se borra con él.

- **Qué hace** (`planCarga(cargado, salida)`, función pura):
  - **completa:** no hay apunte, o un activo cargado ya no está en la salida, o su `lote` ha cambiado; o se pide con `--completa`;
  - **añadir:** solo hay activos nuevos; se cargan esos;
  - **nada:** todo está al día.
- **Carga completa:** borra `.wrangler/state/v3/d1` y `.wrangler/state/v3/r2`, vuelve a aplicar las migraciones (`wrangler d1 migrations apply entrenamiento --local`) y carga todos los activos. Si los ficheros están en uso (la API local en marcha), para con «Para la API local ("npm run dev:local") y vuelve a cargar».
- **Por activo, primero los ficheros y luego las filas,** para que un setup nunca esté en D1 sin sus ficheros:
  - **R2:** el «antes» y el «después» de cada setup, **32 subidas a la vez**, con el progreso cada 5.000 ficheros;
  - **D1:** sentencias `INSERT … ON CONFLICT (id) DO NOTHING` de 400 filas cada una, con los valores escritos y escapados (sin parámetros, que D1 limita a 100), enviadas por la misma conexión local que R2. Las filas salen de `filaDeCatalogo` y `valoresFila` (las mismas de ahora). En 3b, esas mismas sentencias irán a un fichero para `wrangler d1 execute --remote --file`;
  - el apunte del activo se escribe al terminar los dos. Si la carga se corta, repetirla es seguro: las subidas se sobrescriben y las filas repetidas se ignoran.
- **Al final** escribe el resumen de la app (`app/public/catalogo-resumen.json`, lo mismo que `npm run resumen`) y muestra setups, ficheros y minutos.
- **Objetivo:** los 22 activos en menos de 30 minutos. Se mide al hacerlo y el tiempo queda en el informe final del hito.
- **Disco:** antes de empezar comprueba que quepa lo que va a subir más 1 GB.

## 8. La app y el resumen

- **`ActivoResumen`** (núcleo) gana `alias: string[]`. `construirResumen` ya respeta el orden de la lista de activos que recibe.
- **`npm run resumen`** lee `salida/activos.json` (en vez de abrir el primer «antes» de cada catálogo) y los catálogos de `salida/<id>/publico/catalogo/`.
- **Panel de activos:** las familias salen en el orden de la lista de activos, que es el de la configuración. `T.filtros.familias` gana «Cruces» y «Materias primas».
- **Buscador:** encuentra por nombre, id o alias, sin mayúsculas ni tildes: «petroleo» o «crudo» encuentran el Brent, «us500» el S&P 500, «gold» el oro.
- **La prueba real de la API** (`npm run prueba:real -w api`) lee los catálogos de las carpetas de cada activo.
- **Aviso de sesión corta** (Entrenar): la cuenta usa el total de los activos elegidos (o el catálogo entero si no se eligen), porque la API recorre ahora solo esos activos (§8 bis).
- Ni la app ni la API tienen activos escritos a mano: no cambia nada más. Se comprueba con capturas que Entrenar, el panel de activos y Progreso se ven bien con 22.

## 8 bis. La búsqueda por activo en la API

Hoy la API elige los setups recorriendo el índice `(reserva, azar)` desde un punto al azar: como mucho 2 tramos de 1.000 filas por sesión y 6 por examen (diseño del hito 2), filtrando lo que no cumple. Con 144.000 setups, los filtros estrechos dejan sesiones cortas y exámenes imposibles.

- **Migración 0003:** `CREATE INDEX setups_activo_azar ON setups (reserva, activo, azar)`. La del hito 7 pasa a ser la 0004.
- **Si los filtros eligen activos,** cada tramo recorre el índice nuevo: las 1.000 filas del tramo se reparten entre los activos elegidos (`ceil(1000 / k)` cada uno), en una sola llamada a D1 (`db.batch`), cada activo desde el mismo punto al azar y dando la vuelta al llegar al final. Sin filtro de activos, como ahora.
- **Se mantiene todo lo demás:** nunca la reserva; en Entrenar, primero los no respondidos; en el examen, solo no vistos; el mismo tope de filas leídas por petición.
- **Entrenar** sigue filtrando dentro de la consulta, que para en cuanto tiene bastantes (así lee pocas filas); **el examen** sigue filtrando en el Worker, tramo a tramo, ahora con un punto de avance por activo.

## 9. La hora de los activos nuevos

HistData da las horas en Nueva York sin cambio de hora hasta 2018, y desde 2019 en UTC−5 con el horario de verano europeo; la fábrica lo corrige (comprobado con el oro y el EUR/USD). Los índices y el petróleo de HistData podrían seguir otra regla, así que se comprueba una vez, antes de generar:

- un script (`fabrica/scripts/comprobar_horario.py`) muestra, para cada activo y en la hora local de su zona, dónde caen las pausas diarias en una semana de enero y otra de julio de 2019, 2022 y 2025;
- **bien:** la pausa cae a la misma hora local en enero y en julio y coincide, con una hora de margen, con el horario conocido del mercado (S&P, Nasdaq, oro, plata y WTI paran de 17:00 a 18:00 en Nueva York; el DAX y el Euro Stoxx, de 22:00 a 01:15 en Berlín, aprox.; el FTSE, de 21:00 a 01:00 en Londres, aprox.; el Nikkei y el Brent tienen pausas propias, que se apuntan tal como salgan si no se mueven entre enero y julio);
- **mal:** si la pausa se mueve una hora entre enero y julio, la conversión no vale para ese activo: se corrige su conversión en la fábrica antes de generarlo, con su prueba.

El resultado se apunta en el informe final del hito.

## 10. Cambios en otros documentos

- **Fase 1, §4.1:** pasa a «Activos (28)»: añade «Materias primas: petróleo WTI y Brent (HistData)»; las divisas, cruces, oro, plata y los seis índices vienen de HistData; platino, paladio, Dow Jones e IBEX 35 quedan para el final con Dukascopy. **§16:** el orden nuevo (5 → 10 → 7 → 6 → 8 → 9 → 4 → 11) y el hito 10 como «Fábrica con 24 activos (los 4 de Dukascopy, al final)». (Luego, 22: ver las decisiones del 2026-10-01 en §2.)
- **Hito 7:**
  - las cifras de «Saltar solapes» (60 setups al mes en intradía y 28 en swing) se midieron con 12.000 setups por activo; con 6.000 serán más o menos la mitad. Se miden de nuevo al empezar el hito 7: si un solo activo en swing no llega a los 20 setups por mes que pide el reto, se baja ese mínimo o se piden al menos dos activos en swing;
  - `tiempos.json` va en la carpeta de cada activo (`salida/<id>/privado/tiempos.json`), y el hito 7 amplía el cargador de este hito para que rellene `momento` y `cierre` en la misma carga, en vez de un script aparte.

## 11. Errores

- **HistData no tiene un mes:** el error de ahora («HistData todavía no tiene … prueba dentro de unos días»); el activo falla y los demás siguen.
- **Un activo falla al generar:** su carpeta anterior se queda; el informe general lo dice.
- **Poco disco:** la fábrica y el cargador paran antes de empezar el activo (o la carga) con el espacio que falta.
- **La API local en marcha durante una carga completa:** mensaje para pararla.
- **Carga cortada:** se repite y sigue (§7).

## 12. Pruebas

- **Fábrica:**
  - configuración: 22 activos con ids únicos, familias de la lista, zonas válidas, spread positivo, alias en minúsculas y símbolo de TradingView; los pares con yen, con pip de 0,01;
  - generar un activo no toca la carpeta de otro;
  - un activo que falla conserva su carpeta anterior;
  - `activos.json` sale en el orden de la configuración y solo con los activos generados;
  - el informe general junta los de cada activo y avisa de parámetros distintos;
  - el `lote` cambia en cada generación;
  - la salida antigua se rechaza;
  - el «antes» trae como mucho 400 velas por temporalidad;
  - la auditoría encuentra un setup en la carpeta de su activo;
  - `descargar` sigue con los demás cuando falla un activo;
  - la prueba antichivatos, con la salida nueva.
- **API:**
  - con 24 activos de 500 setups, «un activo + una estrategia» da una sesión de 20 completa y un examen de 60, y con dos activos el examen mezcla los dos, leyendo como mucho las filas de siempre; sin filtro de activos, igual que ahora;
  - la migración 0003 crea el índice;
  - `planCarga`: sin apunte, completa; activo nuevo, añadir; lote cambiado o activo que desaparece, completa; todo igual, nada; `--completa` manda;
  - el SQL de la carga escapa las comillas y repetirlo no duplica filas;
  - la prueba real con la salida nueva.
- **App:**
  - `buscarActivos` encuentra por alias y sin tildes;
  - el panel de activos muestra las familias en el orden de la lista, con «Cruces» y «Materias primas»;
  - la suite entera y las e2e, en verde.
- **Con los datos reales:** la comprobación de la hora (§9), el informe de la generación (setups por activo, huecos descartados, tamaño), el tiempo de la carga y una sesión de prueba en la app con activos nuevos.

## 13. En local, paso a paso

1. Borrar la salida antigua (`fabrica/salida`, regenerable) y comprobar el disco libre.
2. `fabrica descargar --activos todos --desde 2018-01 --hasta 2026-08`.
3. `python fabrica/scripts/comprobar_horario.py` y revisar las pausas (§9).
4. `fabrica generar --activos todos --hasta 2026-09-01`.
5. Parar la API local y `npm run cargar:local -w api` (carga completa y resumen).
6. Arrancar la app y probar una sesión con activos nuevos.

La descarga y la generación tardan horas; se dejan en marcha en segundo plano.

## 14. Resultado (2026-10-01)

- **Datos:** 22 activos de enero de 2018 a agosto de 2026 (104 meses cada uno). Al descargar salió que HistData no tiene el WTI después de 2023 ni el Euro Stoxx 50 después de 2019: los dos se aplazan (§2).
- **Hora** (`scripts/comprobar_horario.py`, pausas diarias en la hora del mercado, enero frente a julio):
  - divisas, cruces y cripto: sin pausa entre semana;
  - oro y plata: de 17:00 a 18:00 de Nueva York; Brent: de 17:00 a 20:00; S&P 500 y Nasdaq 100: de 16:00 a 18:00;
  - FTSE 100: de 21:00 a 23:00 de Londres;
  - DAX 40: de 22:00 a 00:00 de Berlín en 2019 y de 2024 a 2026; de mediados de 2020 a 2023, HistData no tiene sesión de noche (pausa de 22:00 a 08:00). Por eso el horario habitual se calcula por año;
  - Nikkei 225: de 16:00 a 18:00 de Nueva York desde 2021 (en 2019, de 05:00 a 08:00 de Tokio). Se juzga con la zona de Nueva York (§4).
  - Ninguna pausa se mueve una hora entre invierno y verano en su zona: la conversión a UTC es correcta en todos.
- **Generación:** 132.000 setups, 6.000 por activo; los 264 grupos (22 × 12) llenos con 500. Dificultad: fácil 23.349 (17,7 %), media 68.822 (52,1 %) y difícil 39.829 (30,2 %). Ningún aviso. Descartados por huecos en los datos: del 0,0 % (cripto) al 4,7 % (Nikkei) de las señales; DAX 3,7 %, FTSE 2,3 %, el resto entre 0,3 % y 1,7 %. La reserva empieza entre finales de diciembre de 2025 y enero de 2026 (el DAX, en abril de 2026). Unos 6 minutos por activo; los 22, en unos 35 minutos con 4 procesos a la vez.
- **Tamaño:** 37,5 KB por setup de media, 4,8 GB en total (5,4 GB en disco). El catálogo completo (28 × 6.000) ocuparía unos 6,0 GB.
- **Carga local:** 132.000 filas (13.200 de reserva) y 264.000 ficheros en unos 33 minutos (1 a 1,7 por activo). No llega a los 30 del objetivo: en Windows, el simulador local abre una conexión por fichero y se agotan los puertos locales; el cargador espera y reintenta (antes, la carga se paraba). La primera carga se cortó así y la segunda siguió sola con «añadir», sin rehacer lo cargado. Una tercera dijo «nada».
- **Resumen de la app:** 368 KB, con 118.800 setups públicos.
- **Encontrado al probarlo en la app:** con 22 activos, el panel de activos se salía por arriba de la pantalla en un portátil y no se veía el buscador. Ahora mide como mucho lo que queda libre y se desplaza por dentro (prueba de extremo a extremo nueva).
- **Sesión de prueba** (invitado): «crudo» encuentra el Brent en «Materias primas»; con el Brent elegido, «Unos 5400 setups» y sin aviso de sesión corta; sesión de 10 completa (gráficos de 400 velas, resultado y resumen). Capturas en `docs/capturas/hito-10/`.
