-- Revisión final del hito 11: los dos índices de «eventos» que empiezan por «usuario» eran parciales (WHERE tipo IN …),
-- y SQLite no usa un índice parcial si la consulta no implica su WHERE. Así, borrar o mover los eventos de un usuario
-- (borrado de cuentas, limpieza de invitados, fusión) recorría la tabla entera, y las cifras de un día miraban todos los
-- eventos de sus 7 días por cada nuevo. Este índice cubre todos los tipos: sigue siendo único (un evento de una vez ya
-- es único por usuario y tipo, así que también por usuario, tipo y día) y las consultas por usuario lo usan.
--
-- Recuerda (0014): los eventos «primer_ejercicio» y «reto_diario» los apuntan disparadores sobre «respuestas» y
-- «diarios_jugados»; una migración que rehaga esas tablas tiene que volver a crearlos. Y el cierre diario (metricas.ts)
-- da por hecho que todo evento nuevo lleva el día en que ocurre: no se escriben eventos con días pasados.
DROP INDEX eventos_por_dia;
CREATE UNIQUE INDEX eventos_por_dia ON eventos (usuario, tipo, dia);
