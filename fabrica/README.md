# Fábrica de setups

Genera los setups de la app a partir del histórico de 1 minuto.

## Preparación (una sola vez)

    uv sync --directory fabrica
    npm install --prefix fabrica

## Uso

    uv run --directory fabrica fabrica descargar --activos todos --hasta 2026-08
    uv run --directory fabrica python scripts/comprobar_horario.py
    uv run --directory fabrica fabrica generar --activos todos --hasta 2026-09-01

`--activos` acepta una lista (`xauusd,eurusd`) o `todos` (los 22 de `config.py`, spec del hito 10). Si un activo falla al descargar, se sigue con los demás y al final se dice cuáles faltan.

- `datos/` guarda lo descargado (un fichero por mes). Si se corta, se relanza y continúa.
- `datos/secreto-ids.txt` es la clave con la que se calculan los ids de los setups. Se crea sola la primera vez. **Guarda una copia en un sitio seguro y no la subas a ningún sitio:** si se pierde, cambian todos los ids.
- Fuentes: el oro y el EUR/USD salen de HistData.com (gratis, sin cuenta, un zip por año; el año en curso, uno por mes). Sus horas no vienen en UTC: hasta 2018 son las de Nueva York y desde 2019 las de Londres menos 5 horas (cambian de hora con el calendario europeo). La fábrica las pasa a UTC. Los zips se guardan en `datos/cache-histdata/`. Bitcoin sale de Binance.
- HistData tiene un agujero de febrero a julio de 2023 (falta ~1 de cada 4 horas en oro y EUR/USD). Se completa con Dukascopy, que desde 2022 da los mismos precios:

      uv run --directory fabrica fabrica rellenar --activos xauusd,eurusd --desde 2023-02 --hasta 2023-07

  Solo añade los minutos que faltan (sin volumen) y no toca los que ya había.
- Dukascopy bloquea horas si se le hacen muchas peticiones seguidas. Úsalo solo para rellenar o comprobar tramos cortos.
- **Salida por activo:** cada activo va en `salida/<id>/` y `generar` solo sustituye las carpetas de los activos que genera (si uno falla, se queda la anterior). Antes de cada activo comprueba que quede al menos 1 GB libre.
  - `salida/<id>/publico/` y `salida/<id>/privado/` son lo que se subirá al almacén. **Todo irá a buckets privados** (también `publico/`): la API entrega cada fichero solo cuando corresponde (spec §6 y §11.1).
  - `salida/<id>/privado/tiempos.json` tiene el momento (UTC) y el cierre (minutos hasta que se resuelve la operación de la estrategia) de cada setup, también de los de la reserva. Lo usa el reto de fondeo; la API nunca lo entrega.
  - `salida/<id>/auditoria.csv` y los `informe.json` se quedan en este ordenador: contienen fechas y precios reales. El informe de cada activo lleva un `lote` nuevo en cada generación, que el cargador de la API usa para saber qué ha cambiado.
  - `salida/activos.json` (lista de activos para la app, con sus alias) y `salida/informe.json` (el resumen de todos, con avisos) se reescriben al final de cada `generar`.
- **Comprobar la hora** (`scripts/comprobar_horario.py`): muestra las pausas diarias de cada activo en la hora de su mercado, en enero y en julio. Si la pausa se mueve una hora entre invierno y verano, la conversión a UTC de ese activo está mal.

## Pruebas

    uv run --directory fabrica pytest

## Primera ejecución (22 de septiembre de 2026)

- **Datos:** enero de 2018 a agosto de 2026. Oro 3.065.899 velas de 1 minuto y EUR/USD 3.221.195, de HistData. Bitcoin 4.549.535, de Binance.
- **Reparaciones de HistData:**
  - Desde 2019 su reloj cambia de hora con el calendario europeo; la fábrica lo corrige.
  - Entre febrero y julio de 2023 le faltaba ~1 de cada 4 horas; se completó con `fabrica rellenar`.
- **Setups:** 35.988 en total, con setups desde enero de 2020. Por activo:
  - Oro: 11.997, de ellos 1.197 de reserva.
  - EUR/USD: 11.991, de ellos 1.191 de reserva.
  - Bitcoin: 12.000, de ellos 1.200 de reserva.

  Todos los grupos de estrategia y estilo tienen al menos 991 setups.
- **Dificultad:** fácil 6.370 (17,7 %), media 18.391 (51,1 %) y difícil 11.227 (31,2 %).
- **Descartes por datos defectuosos:** como mucho el 5,8 % de las señales de un grupo (límite: 30 %).
- **Tamaño:** 57,5 KB por setup de media, 2,0 GB en total y 5,49 GB estimados por cada 100.000 setups (límite: 8).
- **Avisos:** ninguno.
- **Comprobaciones con otras fuentes.** Sustituyen a la manual con TradingView, cuyo plan gratuito solo muestra 5.000 velas.
  - **Bitcoin:** 50 setups iguales a la API de Binance. Frente a Coinbase, diferencia mediana del 0,04 % y máxima del 0,37 %.
  - **Oro y EUR/USD frente a Dukascopy:**
    - 130 setups de 2023 con el mismo precio de entrada exacto: 50 al azar de febrero a julio y 80 de la semana de marzo en que EE. UU. y Europa no coinciden.
    - Días sueltos de 2018 con la hora correcta: diferencia mediana de 0,06 $ en el oro y 0,1 pip en el EUR/USD.
  - **Estructura, en todos los años:**
    - La pausa diaria del oro termina a las 18:00 de Nueva York en el 99,5 % de los días.
    - El EUR/USD abre el domingo a las 17:00 de Nueva York en el 99,3 % de las semanas.
  - **Frente a Binance:** PAXG en el oro y EUR/USDT en el EUR/USD, con diferencias medianas del 0,33 % y el 0,09 %. Es solo una referencia: esos pares se separan del precio real.
- **Pendiente:** comparar con Dukascopy algunos setups de 2019 a 2021, cuando levante el bloqueo por exceso de peticiones.

## Comparar un setup con TradingView

    uv run fabrica auditar --id <id del setup>

Imprime el activo, la fecha y hora reales (UTC) del cierre de la vela de señal, el símbolo que hay que abrir en TradingView y los precios de entrada, stop y objetivo. Sale de los registros privados `salida/<id>/auditoria.csv`, que nunca se suben.
