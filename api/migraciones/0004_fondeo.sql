-- Hito 7: reto de fondeo. Fecha y cierre de cada setup (privados), sesiones de tipo «fondeo», el estado de cada reto
-- y el riesgo de cada respuesta. Como en la 0002, SQLite no deja cambiar un CHECK: se reconstruyen «sesiones» y
-- «sesion_setups». Las comprobaciones de claves ajenas se aplazan hasta el final de la migración.
PRAGMA defer_foreign_keys = true;

ALTER TABLE setups ADD COLUMN momento TEXT;      -- "YYYY-MM-DDTHH:MM:SSZ"; nunca sale de la API
ALTER TABLE setups ADD COLUMN cierre INTEGER;    -- minutos hasta que se resuelve la operación de la estrategia
-- Con «reserva» delante: el reto busca en los públicos (reserva = 0) y el hito 9 buscará en la reserva.
CREATE INDEX setups_fondeo ON setups (reserva, activo, estilo, momento);

CREATE TABLE sesiones_nueva (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrenamiento', 'examen', 'fondeo')),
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
INSERT INTO sesiones_nueva (id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, terminada, revision, ventaja)
  SELECT id, usuario, tipo, nivel, filtros, creada, tamano, estado, completa, terminada, revision, ventaja FROM sesiones;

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

-- Estado de cada reto (importes en céntimos). La ventana [desde, hasta) se revela al terminar.
CREATE TABLE retos_fondeo (
  sesion TEXT PRIMARY KEY REFERENCES sesiones(id),
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  capital INTEGER NOT NULL,
  estilo TEXT NOT NULL,
  activos TEXT NOT NULL,
  saldo INTEGER NOT NULL,
  saldo_dia INTEGER NOT NULL,
  dia TEXT,
  respondidos INTEGER NOT NULL DEFAULT 0,
  desde TEXT NOT NULL,
  hasta TEXT NOT NULL,
  ultima TEXT NOT NULL,
  motivo TEXT CHECK (motivo IN ('superado', 'limite_total', 'limite_diario', 'fin_mes', 'abandonado')),
  pct REAL,
  terminada TEXT
);
-- Un reto abierto por usuario también ante dos creaciones a la vez (un reintento del cliente que se adelanta).
CREATE UNIQUE INDEX retos_fondeo_abierto ON retos_fondeo (usuario) WHERE motivo IS NULL;

ALTER TABLE respuestas ADD COLUMN riesgo REAL;   -- % del saldo arriesgado en el reto; nulo fuera de él
