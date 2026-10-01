const diaMes = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });
const diaMesAnio = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const fecha = (dia: string) => new Date(`${dia}T00:00:00Z`);

/** «a, b y c». */
export function enumerar(nombres: string[]): string {
  return nombres.length <= 1 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
}

/** El mes que se revela al terminar: «Del 14 de marzo al 12 de abril de 2023 · Oro y EUR/USD» (fechas "YYYY-MM-DD"). */
export function textoMes(desde: string, hasta: string, nombres: string[]): string {
  const mismoAnio = desde.slice(0, 4) === hasta.slice(0, 4);
  const inicio = (mismoAnio ? diaMes : diaMesAnio).format(fecha(desde));
  return `Del ${inicio} al ${diaMesAnio.format(fecha(hasta))} · ${enumerar(nombres)}`;
}
