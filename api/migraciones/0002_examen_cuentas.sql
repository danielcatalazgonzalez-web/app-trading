-- Hito 5: examen (estado, tamaño y revisión de cada sesión), preferencias en la cuenta y fusión.
-- SQLite no deja cambiar un CHECK: se reconstruye «sesiones» (y sesion_setups, que la apunta). Las
-- comprobaciones de claves ajenas se aplazan hasta el final de la migración.
PRAGMA defer_foreign_keys = true;

CREATE TABLE sesiones_nueva (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrenamiento', 'examen')),
  nivel INTEGER NOT NULL CHECK (nivel IN (1, 2)),
  filtros TEXT NOT NULL,
  creada TEXT NOT NULL,
  tamano INTEGER NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'en_curso' CHECK (estado IN ('en_curso', 'terminada')),
  completa INTEGER NOT NULL DEFAULT 0,
  terminada TEXT,
  revision TEXT,
  ventaja REAL
);
INSERT INTO sesiones_nueva (id, usuario, tipo, nivel, filtros, creada)
  SELECT id, usuario, tipo, nivel, filtros, creada FROM sesiones;

-- sesion_setups también se reconstruye, apuntando ya a la tabla nueva: si se borrara «sesiones» con sus filas
-- aún apuntándola, SQLite las contaría como huérfanas aunque la copia tenga los mismos ids.
CREATE TABLE sesion_setups_nueva (
  sesion TEXT NOT NULL REFERENCES sesiones_nueva(id),
  setup TEXT NOT NULL REFERENCES setups(id),
  orden INTEGER NOT NULL,
  PRIMARY KEY (sesion, setup)
) WITHOUT ROWID;
INSERT INTO sesion_setups_nueva (sesion, setup, orden) SELECT sesion, setup, orden FROM sesion_setups;

DROP TABLE sesion_setups;
DROP TABLE sesiones;
ALTER TABLE sesiones_nueva RENAME TO sesiones;   -- también reescribe la referencia de sesion_setups_nueva
ALTER TABLE sesion_setups_nueva RENAME TO sesion_setups;

CREATE INDEX sesiones_usuario_fecha ON sesiones (usuario, creada);
CREATE INDEX sesiones_usuario_tipo_estado ON sesiones (usuario, tipo, estado);
CREATE INDEX sesiones_posicion ON sesiones (tipo, nivel, tamano, completa, ventaja);

ALTER TABLE usuarios ADD COLUMN mayor_edad TEXT;
ALTER TABLE usuarios ADD COLUMN preferencias TEXT;
ALTER TABLE usuarios ADD COLUMN progreso_version INTEGER NOT NULL DEFAULT 0;
