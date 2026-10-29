-- Los rankings salen solo del examen (spec del 2026-10-29, §4.4): el % de aciertos del mes pasa a ser respuestas buenas
-- ÷ decisiones de examen, en nivel 2. «buenas» guarda las buenas; las columnas gan_* y perd_* del % equilibrado del
-- nivel 1 se quedan a 0, sin uso. Los totales que había son del nivel 1 y no hay datos de producción: se vacían.
ALTER TABLE aciertos_mes ADD COLUMN buenas INTEGER NOT NULL DEFAULT 0;
DELETE FROM aciertos_mes;
