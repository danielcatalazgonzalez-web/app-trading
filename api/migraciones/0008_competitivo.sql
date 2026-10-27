-- Hito 8, el competitivo (spec del hito 8, §17): de cada cuenta, los setups jugados (también «No entrar»), el saldo más
-- alto que ha tenido (empieza en el capital, 100.000 $), la peor caída desde él en % y los puntos que ordenan el
-- ranking: la rentabilidad menos la mitad de esa caída.
ALTER TABLE torneos_fondeo ADD COLUMN setups INTEGER NOT NULL DEFAULT 0;
ALTER TABLE torneos_fondeo ADD COLUMN maximo INTEGER NOT NULL DEFAULT 10000000;
ALTER TABLE torneos_fondeo ADD COLUMN caida REAL NOT NULL DEFAULT 0;
ALTER TABLE torneos_fondeo ADD COLUMN puntos REAL NOT NULL DEFAULT 0;
UPDATE torneos_fondeo SET maximo = MAX(maximo, saldo), puntos = ROUND((saldo - 10000000) * 100.0 / 10000000, 2),
  setups = COALESCE((SELECT f.respondidos FROM retos_fondeo f WHERE f.sesion = torneos_fondeo.sesion), 0);

DROP INDEX torneos_fondeo_ranking;
CREATE INDEX torneos_fondeo_ranking ON torneos_fondeo (temporada, estado, puntos DESC, alcanzado);
