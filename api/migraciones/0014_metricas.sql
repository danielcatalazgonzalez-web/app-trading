-- Hito 11: medición propia (spec del hito 11, §7). «eventos» guarda lo que hace cada usuario (apertura, visita, primer
-- ejercicio, reto diario completado y registro), con el día UTC; se borra con su cuenta y, en cualquier caso, a los 30
-- días. «metricas_dia» guarda las cifras de cada día ya cerrado, sin usuario: una vez escritas no cambian.
--
-- AVISO: «primer_ejercicio» y «reto_diario» los apuntan dos disparadores sobre «respuestas» y «diarios_jugados». Una
-- migración futura que rehaga una de esas tablas (crear la nueva, copiar, borrar la vieja y renombrar, como la 0005 o
-- la 0013) borra su disparador con ella: tiene que volver a crearlo.

CREATE TABLE eventos (
  usuario TEXT NOT NULL,   -- sin clave ajena: se borra a mano con la cuenta (sentenciasBorrarUsuarios y fusionar)
  tipo TEXT NOT NULL CHECK (tipo IN ('apertura', 'visita', 'primer_ejercicio', 'reto_diario', 'registro')),
  dia TEXT NOT NULL,       -- AAAA-MM-DD, UTC
  creado TEXT NOT NULL
);
-- uno por usuario de los que pasan una vez; uno por usuario y día de los diarios
CREATE UNIQUE INDEX eventos_una_vez ON eventos (usuario, tipo) WHERE tipo IN ('apertura', 'primer_ejercicio', 'registro');
CREATE UNIQUE INDEX eventos_por_dia ON eventos (usuario, tipo, dia) WHERE tipo IN ('visita', 'reto_diario');
CREATE INDEX eventos_dia ON eventos (dia, tipo);

CREATE TABLE metricas_dia (
  fecha TEXT PRIMARY KEY,
  nuevos INTEGER NOT NULL,
  jugaron INTEGER NOT NULL,
  se_registraron INTEGER NOT NULL,
  registros INTEGER NOT NULL,
  retos INTEGER NOT NULL,
  activos INTEGER NOT NULL,
  vuelven_1 INTEGER NOT NULL,
  vuelven_7 INTEGER NOT NULL
) WITHOUT ROWID;

-- La primera respuesta de un usuario, en cualquier modo: un único punto para todos los caminos que guardan respuestas.
-- La fusión pasa respuestas de un invitado con UPDATE, así que no lo dispara.
CREATE TRIGGER eventos_primer_ejercicio AFTER INSERT ON respuestas
WHEN NOT EXISTS (SELECT 1 FROM respuestas WHERE usuario = NEW.usuario AND id <> NEW.id)
BEGIN
  INSERT OR IGNORE INTO eventos (usuario, tipo, dia, creado) VALUES (NEW.usuario, 'primer_ejercicio', substr(NEW.creada, 1, 10), NEW.creada);
END;

-- El reto diario completado (la 5.ª respuesta lo apunta en «completado»), el día en que se completa. La fusión cambia
-- «usuario» y «fusionado», no «completado», así que tampoco lo dispara.
CREATE TRIGGER eventos_reto_diario AFTER UPDATE OF completado ON diarios_jugados
WHEN OLD.completado IS NULL AND NEW.completado IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO eventos (usuario, tipo, dia, creado) VALUES (NEW.usuario, 'reto_diario', substr(NEW.completado, 1, 10), NEW.completado);
END;
