-- Auditoría del 2026-10-28, §3.5: un solo examen abierto por usuario también si llegan dos peticiones a la vez (un
-- doble clic o el reintento de la app). La comprobación de crearExamen da el 409 de siempre; este índice lo garantiza
-- cuando las dos pasan la comprobación antes de que ninguna guarde.
CREATE UNIQUE INDEX sesiones_examen_abierto ON sesiones (usuario) WHERE tipo = 'examen' AND estado = 'en_curso';
