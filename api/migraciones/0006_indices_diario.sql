-- Hito 6 (revisión final): lo que el reto diario consulta en cada partida, sin recorrer todo el historial.
-- Lo que hicieron los demás en los 5 setups de un reto (GET /api/diario/:fecha/resultado).
CREATE INDEX respuestas_setup ON respuestas (setup);
-- Lo jugado de una sesión del reto, al responder.
CREATE INDEX diarios_jugados_sesion ON diarios_jugados (sesion);
