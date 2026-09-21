# Fábrica de setups

Genera los setups de la app a partir del histórico de 1 minuto.

## Preparación (una sola vez)

    uv sync --directory fabrica
    npm install --prefix fabrica

## Uso

    uv run --directory fabrica fabrica descargar --activos xauusd,eurusd,btcusd --hasta 2026-08
    uv run --directory fabrica fabrica generar --activos xauusd,eurusd,btcusd --hasta 2026-09-01

- `datos/` guarda lo descargado (un fichero por mes). Si se corta, se relanza y continúa.
- `datos/secreto-ids.txt` es la clave con la que se calculan los ids de los setups. Se crea sola la primera vez. **Guarda una copia en un sitio seguro y no la subas a ningún sitio:** si se pierde, cambian todos los ids.
- Dukascopy bloquea durante unos 30 minutos si se descarga deprisa (error 429). Por eso la descarga va a una petición cada 3 segundos y reintenta sola.
- `salida/publico/` y `salida/privado/` son lo que se subirá al almacén. **Todo irá a buckets privados** (también `publico/`): la API entrega cada fichero solo cuando corresponde (spec §6 y §11.1).
- `salida/auditoria/` e `informe.json` se quedan en este ordenador: contienen fechas y precios reales.

## Pruebas

    uv run --directory fabrica pytest
