-- Auditoría del 2026-10-28, §3.3: los invitados inactivos se borran en cada pasada de 15 minutos, un lote cada vez, y
-- no solo a las 3:00 UTC. Para que buscarlos no recorra toda la tabla de usuarios, este índice tiene solo los
-- invitados, por fecha de alta.
CREATE INDEX usuarios_invitados ON usuarios (creado) WHERE anonimo = 1;
