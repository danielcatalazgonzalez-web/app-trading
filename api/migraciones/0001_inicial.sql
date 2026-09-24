CREATE TABLE setups (
  id TEXT PRIMARY KEY,
  activo TEXT NOT NULL,
  estilo TEXT NOT NULL,
  estrategia TEXT NOT NULL,
  direccion TEXT NOT NULL,
  tendencia TEXT NOT NULL,
  volatilidad TEXT NOT NULL,
  sesion TEXT NOT NULL,
  dificultad TEXT NOT NULL,
  indicadores TEXT NOT NULL,
  reserva INTEGER NOT NULL DEFAULT 0,
  azar INTEGER NOT NULL
);
CREATE INDEX setups_azar ON setups (reserva, azar);

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  anonimo INTEGER NOT NULL,
  creado TEXT NOT NULL
);

CREATE TABLE sesiones (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo = 'entrenamiento'),
  nivel INTEGER NOT NULL CHECK (nivel IN (1, 2)),
  filtros TEXT NOT NULL,
  creada TEXT NOT NULL
);
CREATE INDEX sesiones_usuario_fecha ON sesiones (usuario, creada);

CREATE TABLE sesion_setups (
  sesion TEXT NOT NULL REFERENCES sesiones(id),
  setup TEXT NOT NULL REFERENCES setups(id),
  orden INTEGER NOT NULL,
  PRIMARY KEY (sesion, setup)
) WITHOUT ROWID;   -- una fila escrita por setup en vez de dos (D1 cobra por fila escrita)

CREATE TABLE respuestas (
  id INTEGER PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios(id),
  sesion TEXT NOT NULL,
  setup TEXT NOT NULL,
  nivel INTEGER NOT NULL,
  decision TEXT NOT NULL,
  r_compra REAL NOT NULL,
  r_venta REAL NOT NULL,
  creada TEXT NOT NULL,
  UNIQUE (sesion, setup)
);
CREATE INDEX respuestas_usuario_fecha ON respuestas (usuario, creada);
CREATE INDEX respuestas_usuario_setup ON respuestas (usuario, setup);
