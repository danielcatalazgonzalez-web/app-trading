-- Hito 8: puntuación, rangos, rankings, apodos y torneo de fondeo. El apodo y la visibilidad de cada cuenta, la
-- puntuación de cada usuario y de cada setup (Glicko-2), los totales por periodo de los rankings y el modo de cada
-- reto de fondeo. SQLite no deja cambiar un CHECK: como en la 0005, «retos_fondeo» se reconstruye (al final), con
-- las comprobaciones de claves ajenas aplazadas hasta el final de la migración.
PRAGMA defer_foreign_keys = true;

-- Apodo público: «apodo» como lo escribió, «apodo_normal» en su forma normalizada (única; UNIQUE admite varios NULL).
-- «apodo_cambiado»: cuándo lo eligió o cambió por última vez (un cambio cada 30 días). «oculto»: fuera de los
-- rankings; «publica»: perfil público.
ALTER TABLE usuarios ADD COLUMN apodo TEXT;
ALTER TABLE usuarios ADD COLUMN apodo_normal TEXT;
ALTER TABLE usuarios ADD COLUMN apodo_cambiado TEXT;
ALTER TABLE usuarios ADD COLUMN oculto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usuarios ADD COLUMN publica INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX usuarios_apodo ON usuarios (apodo_normal);
-- El apodo que se deja queda reservado para su dueño hasta «hasta».
CREATE TABLE apodos_retenidos (
  normal TEXT PRIMARY KEY,
  dueno TEXT,
  hasta TEXT NOT NULL
) WITHOUT ROWID;

-- Cada respuesta puntúa una sola vez: nulo = pendiente, 1 = puntuó (y «puntos» es el cambio), 0 = no puntúa
-- (ese setup ya se había puntuado antes).
ALTER TABLE respuestas ADD COLUMN puntua INTEGER;
ALTER TABLE respuestas ADD COLUMN puntos INTEGER;
CREATE INDEX respuestas_pendientes ON respuestas (usuario, creada, id) WHERE puntua IS NULL;

-- Puntuación (Glicko-2) de cada usuario y de cada setup en cada nivel, y la del usuario al final de cada día.
CREATE TABLE puntuaciones (
  usuario TEXT PRIMARY KEY REFERENCES usuarios(id),
  puntuacion REAL NOT NULL,
  margen REAL NOT NULL,
  volatilidad REAL NOT NULL,
  partidas INTEGER NOT NULL,
  ultima TEXT NOT NULL,
  alcanzado TEXT NOT NULL
);
CREATE INDEX puntuaciones_ranking ON puntuaciones (puntuacion DESC, alcanzado);
CREATE TABLE puntuaciones_setups (
  setup TEXT NOT NULL,
  nivel INTEGER NOT NULL,
  puntuacion REAL NOT NULL,
  margen REAL NOT NULL,
  volatilidad REAL NOT NULL,
  partidas INTEGER NOT NULL,
  PRIMARY KEY (setup, nivel)
) WITHOUT ROWID;
CREATE TABLE puntuaciones_dias (
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  fecha TEXT NOT NULL,
  puntuacion REAL NOT NULL,
  PRIMARY KEY (usuario, fecha)
) WITHOUT ROWID;

-- Totales por periodo. Sin clave ajena a «usuarios»: al borrar la cuenta, los periodos cerrados sobreviven con
-- «usuario» nulo y se muestran como «Cuenta borrada».
CREATE TABLE aciertos_mes (
  id INTEGER PRIMARY KEY,
  usuario TEXT,
  mes TEXT NOT NULL,
  gan_vistos INTEGER NOT NULL DEFAULT 0,
  gan_cogidos INTEGER NOT NULL DEFAULT 0,
  perd_vistos INTEGER NOT NULL DEFAULT 0,
  perd_evitados INTEGER NOT NULL DEFAULT 0,
  decisiones INTEGER NOT NULL DEFAULT 0,
  pct REAL,
  alcanzado TEXT NOT NULL
);
CREATE UNIQUE INDEX aciertos_mes_usuario ON aciertos_mes (usuario, mes);
CREATE INDEX aciertos_mes_ranking ON aciertos_mes (mes, pct DESC, alcanzado);
CREATE TABLE diario_semanas (
  id INTEGER PRIMARY KEY,
  usuario TEXT,
  semana TEXT NOT NULL,
  r_total REAL NOT NULL,
  retos INTEGER NOT NULL,
  alcanzado TEXT NOT NULL
);
CREATE UNIQUE INDEX diario_semanas_usuario ON diario_semanas (usuario, semana);
CREATE INDEX diario_semanas_ranking ON diario_semanas (semana, r_total DESC, alcanzado);
CREATE TABLE torneos_fondeo (
  id INTEGER PRIMARY KEY,
  temporada TEXT NOT NULL,
  usuario TEXT,
  sesion TEXT,
  zona TEXT NOT NULL,
  saldo INTEGER NOT NULL,
  dias INTEGER NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'en_curso' CHECK (estado IN ('en_curso', 'terminada', 'perdida')),
  alcanzado TEXT NOT NULL
);
CREATE UNIQUE INDEX torneos_fondeo_usuario ON torneos_fondeo (temporada, usuario);
CREATE INDEX torneos_fondeo_ranking ON torneos_fondeo (temporada, estado, saldo DESC, alcanzado);
-- Los días locales distintos con al menos una entrada de cada inscrito.
CREATE TABLE dias_torneo (
  temporada TEXT NOT NULL,
  usuario TEXT NOT NULL,
  fecha TEXT NOT NULL,
  PRIMARY KEY (temporada, usuario, fecha)
) WITHOUT ROWID;

-- retos_fondeo: «modo» (libre o torneo), el motivo nuevo «fin_temporada» y un reto abierto por usuario y modo.
CREATE TABLE retos_fondeo_nueva (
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
  motivo TEXT CHECK (motivo IN ('superado', 'limite_total', 'limite_diario', 'fin_mes', 'abandonado', 'fin_temporada')),
  pct REAL,
  terminada TEXT,
  modo TEXT NOT NULL DEFAULT 'libre' CHECK (modo IN ('libre', 'torneo'))
);
INSERT INTO retos_fondeo_nueva (sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct, terminada)
  SELECT sesion, usuario, capital, estilo, activos, saldo, saldo_dia, dia, respondidos, desde, hasta, ultima, motivo, pct, terminada FROM retos_fondeo;
DROP TABLE retos_fondeo;   -- se lleva su índice único
ALTER TABLE retos_fondeo_nueva RENAME TO retos_fondeo;
CREATE UNIQUE INDEX retos_fondeo_abierto ON retos_fondeo (usuario, modo) WHERE motivo IS NULL;
