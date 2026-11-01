-- Hito 9: temporadas de rango, torneo semanal, duelos y medallas. Sesiones de tipo «semanal» y «duelo»: como en la 0005,
-- SQLite no deja cambiar un CHECK, así que se reconstruyen «sesiones» y las tres tablas que la apuntan («sesion_setups»,
-- «retos_fondeo» y «diarios_jugados»); borrar «sesiones» con filas que la apuntan dejaría la clave ajena rota aunque las
-- filas vuelvan con la tabla nueva. Las comprobaciones de claves ajenas se aplazan hasta el final de la migración.
PRAGMA defer_foreign_keys = true;

CREATE TABLE sesiones_nueva (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrenamiento', 'examen', 'fondeo', 'diario', 'semanal', 'duelo')),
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
  motivo TEXT CHECK (motivo IN ('superado', 'limite_total', 'limite_diario', 'fin_mes', 'abandonado', 'fin_temporada')),
  pct REAL,
  terminada TEXT,
  modo TEXT NOT NULL DEFAULT 'libre' CHECK (modo IN ('libre', 'torneo'))
);
INSERT INTO retos_fondeo_nueva (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct,
                                terminada, modo)
  SELECT sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct, terminada, modo
  FROM retos_fondeo;

CREATE TABLE diarios_jugados_nueva (
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  fecha TEXT NOT NULL,
  sesion TEXT NOT NULL REFERENCES sesiones_nueva(id),
  completado TEXT,
  fusionado INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (usuario, fecha)
) WITHOUT ROWID;
INSERT INTO diarios_jugados_nueva (usuario, fecha, sesion, completado, fusionado)
  SELECT usuario, fecha, sesion, completado, fusionado FROM diarios_jugados;

DROP TABLE sesion_setups;
DROP TABLE retos_fondeo;
DROP TABLE diarios_jugados;
DROP TABLE sesiones;
ALTER TABLE sesiones_nueva RENAME TO sesiones;   -- también reescribe las referencias de las tres tablas nuevas
ALTER TABLE sesion_setups_nueva RENAME TO sesion_setups;
ALTER TABLE retos_fondeo_nueva RENAME TO retos_fondeo;
ALTER TABLE diarios_jugados_nueva RENAME TO diarios_jugados;

CREATE INDEX sesiones_usuario_fecha ON sesiones (usuario, creada);
CREATE INDEX sesiones_usuario_tipo_estado ON sesiones (usuario, tipo, estado);
CREATE INDEX sesiones_posicion ON sesiones (tipo, nivel, tamano, completa, ventaja);
CREATE UNIQUE INDEX sesiones_examen_abierto ON sesiones (usuario) WHERE tipo = 'examen' AND estado = 'en_curso';
CREATE UNIQUE INDEX retos_fondeo_abierto ON retos_fondeo (usuario, modo) WHERE motivo IS NULL;
CREATE INDEX diarios_jugados_sesion ON diarios_jugados (sesion);

-- Temporadas de rango (spec del hito 9, §5): la temporada de cada fila («2026-T6») y la puntuación más alta que alcanzó en
-- ella con la calibración ya hecha (nula si no jugó en ella). Las filas que ya hay toman la temporada de su última partida.
ALTER TABLE puntuaciones ADD COLUMN temporada TEXT;
ALTER TABLE puntuaciones ADD COLUMN maxima REAL;
UPDATE puntuaciones SET temporada = strftime('%Y', ultima) || '-T' || ((CAST(strftime('%m', ultima) AS INTEGER) + 1) / 2),
                        maxima = CASE WHEN partidas >= 20 THEN puntuacion END;
CREATE INDEX puntuaciones_temporada ON puntuaciones (temporada, puntuacion DESC, alcanzado);

-- Lo guardado al cerrar cada temporada: la puntuación final (la del ranking de esa temporada) y la máxima (la insignia).
-- Sin clave ajena a «usuarios»: al borrar la cuenta, la fila se queda sin dueño, «Cuenta borrada».
CREATE TABLE temporadas_rango (
  id INTEGER PRIMARY KEY,
  usuario TEXT,
  temporada TEXT NOT NULL,
  puntuacion REAL NOT NULL,
  maxima REAL,
  partidas INTEGER NOT NULL,
  ultima TEXT NOT NULL,
  alcanzado TEXT NOT NULL
);
CREATE UNIQUE INDEX temporadas_rango_usuario ON temporadas_rango (usuario, temporada);
CREATE INDEX temporadas_rango_ranking ON temporadas_rango (temporada, puntuacion DESC, alcanzado);

-- Los cierres ya hechos por la tarea programada («rango:2026-T6», «competitivo:2026-T5»): así cada pasada lo sabe con una consulta.
CREATE TABLE cierres (
  clave TEXT PRIMARY KEY,
  hecho TEXT NOT NULL
) WITHOUT ROWID;

-- La reserva del torneo semanal (spec §7.4): el tramo más reciente de la reserva del reto diario, marcado con «uso».
ALTER TABLE reserva_diario ADD COLUMN uso TEXT NOT NULL DEFAULT 'diario' CHECK (uso IN ('diario', 'semanal'));
CREATE INDEX reserva_diario_uso ON reserva_diario (uso, activo, estado, momento);

-- El torneo de cada semana (la clave es su lunes): «intento», el de la petición que lo creó (como en retos_diarios); la
-- cifra del azar y «cerrado» se ponen al cerrarlo.
CREATE TABLE semanales (
  semana TEXT PRIMARY KEY,
  intento TEXT NOT NULL,
  creado TEXT NOT NULL,
  azar REAL,
  cerrado TEXT
) WITHOUT ROWID;
-- Sus setups, en orden, con sus R (las del primer «después» leído) y cuántos compraron, vendieron o no operaron.
CREATE TABLE semanal_setups (
  semana TEXT NOT NULL,
  orden INTEGER NOT NULL,
  setup TEXT NOT NULL,
  r_compra REAL,
  r_venta REAL,
  compras INTEGER NOT NULL DEFAULT 0,
  ventas INTEGER NOT NULL DEFAULT 0,
  no_operar INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (semana, orden)
) WITHOUT ROWID;
-- Quien juega cada torneo: su sesión, su suma de R y cuándo contestó el último (desempate); el puesto, al cerrar.
-- «puntuado» y «avisado»: lo que la tarea programada ya hizo con él. Sin clave ajena: «Cuenta borrada» en lo cerrado.
CREATE TABLE semanal_participantes (
  id INTEGER PRIMARY KEY,
  semana TEXT NOT NULL,
  usuario TEXT,
  sesion TEXT,
  r_total REAL NOT NULL DEFAULT 0,
  contestados INTEGER NOT NULL DEFAULT 0,
  ultima TEXT,
  puesto INTEGER,
  puntuado INTEGER NOT NULL DEFAULT 0,
  avisado INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX semanal_participantes_usuario ON semanal_participantes (semana, usuario);
CREATE INDEX semanal_participantes_puesto ON semanal_participantes (semana, puesto);
CREATE INDEX semanal_participantes_pendientes ON semanal_participantes (semana) WHERE puntuado = 0;

-- Duelos (spec §8): «para», el rival de una revancha (solo él puede aceptarla); «setups», los 10 en orden (JSON);
-- «anulados», los que el rival ya había visto. Sin claves ajenas: «Cuenta borrada» cuando uno borra la cuenta.
CREATE TABLE duelos (
  codigo TEXT PRIMARY KEY,
  retador TEXT,
  rival TEXT,
  para TEXT,
  sesion_retador TEXT,
  sesion_rival TEXT,
  setups TEXT NOT NULL,
  anulados TEXT NOT NULL DEFAULT '[]',
  creado TEXT NOT NULL,
  caduca TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'cerrado', 'sin_rival', 'vacio')),
  r_retador REAL,
  r_rival REAL,
  azar REAL,
  cerrado TEXT,
  avisado INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX duelos_retador ON duelos (retador, estado);
CREATE INDEX duelos_rival ON duelos (rival, estado);
CREATE INDEX duelos_para ON duelos (para, estado);
CREATE INDEX duelos_caduca ON duelos (estado, caduca);

-- Medallas (spec §10): del torneo semanal (periodo = la semana) y del Competitivo (periodo = la temporada). Se guardan al
-- cerrar y se borran con la cuenta.
CREATE TABLE medallas (
  id INTEGER PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('semanal', 'competitivo')),
  periodo TEXT NOT NULL,
  puesto INTEGER NOT NULL CHECK (puesto IN (1, 2, 3)),
  cifra REAL NOT NULL,
  participantes INTEGER NOT NULL,
  creada TEXT NOT NULL
);
CREATE UNIQUE INDEX medallas_puesto ON medallas (tipo, periodo, puesto);
CREATE INDEX medallas_usuario ON medallas (usuario);
