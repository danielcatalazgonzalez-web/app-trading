-- Totales guardados en lugar de contar en cada petición (auditoría del 2026-11-04, §3.3): con el plan gratuito, el coste
-- de una vista no puede crecer con los jugadores, o una sola persona pidiéndola sin parar agota la cuota del día.

-- La caché de los rankings, en D1: la de caches.default no hace nada en *.workers.dev. Cada clasificación se rehace como
-- mucho cada 5 minutos y guarda las 100 primeras filas, el total y el orden de todos los visibles (para tu puesto).
CREATE TABLE clasificaciones (
  clave TEXT PRIMARY KEY,   -- «puntuacion/2026-T4/abierto»
  generada TEXT NOT NULL,
  datos TEXT NOT NULL
) WITHOUT ROWID;

-- El torneo semanal: cuánta gente juega y cuántos acabaron (se suman al contestar) y cuántos se clasificaron (al cerrar).
ALTER TABLE semanales ADD COLUMN participantes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE semanales ADD COLUMN terminados INTEGER NOT NULL DEFAULT 0;
ALTER TABLE semanales ADD COLUMN clasificados INTEGER;
UPDATE semanales SET
  participantes = (SELECT COUNT(*) FROM semanal_participantes p WHERE p.semana = semanales.semana AND p.contestados > 0),
  terminados = (SELECT COUNT(*) FROM semanal_participantes p WHERE p.semana = semanales.semana AND p.contestados >= 20),
  clasificados = CASE WHEN cerrado IS NULL THEN NULL
                      ELSE (SELECT COUNT(*) FROM semanal_participantes p WHERE p.semana = semanales.semana AND p.puesto IS NOT NULL) END;

-- El percentil del examen: cuántos exámenes completos hay con cada ventaja, redondeada a la centésima de R (se suma al
-- cerrar uno y se resta al borrar la cuenta), en vez de recorrerlos todos en cada cierre y cada revisión.
CREATE TABLE ventajas_examen (
  nivel INTEGER NOT NULL,
  tamano INTEGER NOT NULL,
  ventaja REAL NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (nivel, tamano, ventaja)
) WITHOUT ROWID;
INSERT INTO ventajas_examen (nivel, tamano, ventaja, n)
  SELECT nivel, tamano, ROUND(ventaja, 2), COUNT(*) FROM sesiones
  WHERE tipo = 'examen' AND completa = 1 AND ventaja IS NOT NULL GROUP BY nivel, tamano, ROUND(ventaja, 2);

-- El reto diario: cuántos contestaron cada setup y cuántos entraron (se suman al contestar).
ALTER TABLE retos_diarios_setups ADD COLUMN jugadores INTEGER NOT NULL DEFAULT 0;
ALTER TABLE retos_diarios_setups ADD COLUMN entraron INTEGER NOT NULL DEFAULT 0;
UPDATE retos_diarios_setups SET
  jugadores = (SELECT COUNT(*) FROM respuestas r JOIN sesiones s ON s.id = r.sesion
               WHERE s.tipo = 'diario' AND r.setup = retos_diarios_setups.setup),
  entraron = (SELECT COUNT(*) FROM respuestas r JOIN sesiones s ON s.id = r.sesion
              WHERE s.tipo = 'diario' AND r.setup = retos_diarios_setups.setup AND r.decision = 'entraria');
