-- Hito 6: reto diario, racha y avisos. Sesiones de tipo «diario», el reto de cada fecha, la cola de la reserva del
-- reto (setups con reserva = 2), lo jugado por cada usuario y las suscripciones push. Como en la 0002 y la 0004,
-- SQLite no deja cambiar un CHECK: se reconstruyen «sesiones» y «sesion_setups», y esta vez también «retos_fondeo»,
-- que la apunta: borrar «sesiones» con retos que la apuntan deja la clave ajena rota aunque las filas vuelvan con la
-- tabla nueva. Las comprobaciones de claves ajenas se aplazan hasta el final de la migración.
PRAGMA defer_foreign_keys = true;

CREATE TABLE sesiones_nueva (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrenamiento', 'examen', 'fondeo', 'diario')),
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

CREATE TABLE retos_fondeo_nueva (
  sesion TEXT PRIMARY KEY REFERENCES sesiones_nueva(id),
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
INSERT INTO retos_fondeo_nueva (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct, terminada)
  SELECT sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct, terminada FROM retos_fondeo;

DROP TABLE sesion_setups;
DROP TABLE retos_fondeo;
DROP TABLE sesiones;
ALTER TABLE sesiones_nueva RENAME TO sesiones;   -- también reescribe las referencias de sesion_setups_nueva y retos_fondeo_nueva
ALTER TABLE sesion_setups_nueva RENAME TO sesion_setups;
ALTER TABLE retos_fondeo_nueva RENAME TO retos_fondeo;

CREATE INDEX sesiones_usuario_fecha ON sesiones (usuario, creada);
CREATE INDEX sesiones_usuario_tipo_estado ON sesiones (usuario, tipo, estado);
CREATE INDEX sesiones_posicion ON sesiones (tipo, nivel, tamano, completa, ventaja);
CREATE UNIQUE INDEX retos_fondeo_abierto ON retos_fondeo (usuario) WHERE motivo IS NULL;

-- El reto de cada fecha, igual para todos. «intento»: el de la petición que lo creó (ante dos a la vez, solo la que
-- ganó escribe sus setups y gasta la cola).
CREATE TABLE retos_diarios (
  fecha TEXT PRIMARY KEY,   -- "YYYY-MM-DD"
  numero INTEGER NOT NULL,
  intento TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE TABLE retos_diarios_setups (
  fecha TEXT NOT NULL REFERENCES retos_diarios(fecha),
  orden INTEGER NOT NULL,   -- 0 a 4
  setup TEXT NOT NULL UNIQUE REFERENCES setups(id),
  PRIMARY KEY (fecha, orden)
) WITHOUT ROWID;

-- La cola de cada activo: el bloque final de setups públicos que pasó a reserva = 2, servido por orden de momento.
CREATE TABLE reserva_diario (
  setup TEXT PRIMARY KEY REFERENCES setups(id),
  activo TEXT NOT NULL,
  momento TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'libre' CHECK (estado IN ('libre', 'usado', 'quemado'))
) WITHOUT ROWID;
CREATE INDEX reserva_diario_cola ON reserva_diario (activo, estado, momento);

-- Lo jugado por cada usuario: una sesión por fecha; «completado», nulo hasta responder el 5.º (la racha sale de aquí).
CREATE TABLE diarios_jugados (
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  fecha TEXT NOT NULL,
  sesion TEXT NOT NULL REFERENCES sesiones(id),
  completado TEXT,
  PRIMARY KEY (usuario, fecha)
) WITHOUT ROWID;

-- Suscripciones push (Web Push con VAPID). Instantes en ms desde 1970 (UTC); «envios»: los del día local «envios_fecha».
CREATE TABLE suscripciones_push (
  endpoint TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  zona TEXT NOT NULL,
  hora_aviso TEXT NOT NULL,   -- "HH:MM"
  recordatorio INTEGER NOT NULL DEFAULT 1,
  proximo_aviso INTEGER NOT NULL,
  proximo_recordatorio INTEGER,
  envios_fecha TEXT,
  envios INTEGER NOT NULL DEFAULT 0,
  creada TEXT NOT NULL
);
CREATE INDEX suscripciones_aviso ON suscripciones_push (proximo_aviso);
CREATE INDEX suscripciones_recordatorio ON suscripciones_push (proximo_recordatorio);
CREATE INDEX suscripciones_usuario ON suscripciones_push (usuario, creada);
