const formato = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** La fecha de una fila de historial (exámenes y retos, la misma en los dos): «15 oct 2026, 21:55». */
export const fechaHistorial = (iso: string) => formato.format(new Date(iso));
