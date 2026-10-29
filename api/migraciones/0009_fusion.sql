-- Auditoría del 2026-10-28, §3.2 (decisión del 2026-10-28, opción a; spec del hito 8, §18): lo que llega de un invitado
-- al fusionarlo en una cuenta que ya existía no cuenta para los rankings, solo para el historial y Progreso. Sus
-- respuestas llegan con «puntua» = 0, que desde ahora es «no puntúa»: ese setup ya se había puntuado antes o la
-- respuesta llegó en una fusión. Sus retos diarios llegan con «fusionado» = 1, que los deja fuera del total de su semana.
ALTER TABLE diarios_jugados ADD COLUMN fusionado INTEGER NOT NULL DEFAULT 0;
