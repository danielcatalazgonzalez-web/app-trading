-- Hito 10 (§8 bis): con filtro de activos, la sesión y el examen recorren solo los activos elegidos.
-- Con 24 activos, recorrer el índice (reserva, azar) dejaba cortas las sesiones con filtros estrechos.
CREATE INDEX setups_activo_azar ON setups (reserva, activo, azar);
