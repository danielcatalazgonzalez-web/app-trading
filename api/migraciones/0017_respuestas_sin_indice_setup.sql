-- Simulación de carga del 2026-12-07: las escrituras de D1 (100.000 filas al día en el plan gratuito) son la primera
-- cuota que se acaba, y cada índice de «respuestas» es una escritura más en cada respuesta. «respuestas_setup» (0006)
-- servía para contar lo que hicieron todos en los setups del reto diario; desde la 0016 eso se suma al contestar
-- (retos_diarios_setups.jugadores y .entraron). Lo que aún busca respuestas por setup lo hace también por usuario
-- (respuestas_usuario_setup) o por sesión (la clave única sesión-setup). IF EXISTS: la subida del catálogo aplica las
-- migraciones antes de subir, y un esquema inesperado no debe pararla.
DROP INDEX IF EXISTS respuestas_setup;
