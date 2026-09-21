# Fábrica de setups

Genera los setups de la app a partir del histórico de 1 minuto.

## Preparación (una sola vez)

    uv sync --directory fabrica
    npm install --prefix fabrica

## Uso

    uv run --directory fabrica fabrica descargar --activos xauusd,eurusd,btcusd --hasta 2026-08
    uv run --directory fabrica fabrica generar --activos xauusd,eurusd,btcusd --hasta 2026-09-01

- `datos/` guarda lo descargado (un fichero por mes). Si se corta, se relanza y continúa.
- `salida/publico/` y `salida/privado/` son lo que se subirá al almacén.
- `salida/auditoria/` e `informe.json` se quedan en este ordenador: contienen fechas y precios reales.

## Pruebas

    uv run --directory fabrica pytest
