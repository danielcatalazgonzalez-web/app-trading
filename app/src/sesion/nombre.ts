import type { SesionGuardada } from "./tipos";

/** Las de entrenamiento a medias (la activa y las aparcadas), por su número: las que Inicio deja seguir. */
export function sesionesAMedias(activa: SesionGuardada | null, aparcadas: SesionGuardada[]): SesionGuardada[] {
  const abiertas = activa && activa.tipo !== "examen" && activa.indice < activa.ids.length ? [activa, ...aparcadas] : aparcadas;
  return [...abiertas].sort((a, b) => (a.numero ?? 0) - (b.numero ?? 0));
}

/** «Oro, EUR/USD · Nivel 1 · 3 / 20»: los activos elegidos (o todos), el nivel y por dónde va. */
export function detalleSesion(s: SesionGuardada, nombres: Record<string, string>): string {
  const ids = s.filtros.activos ?? [];
  const activos = ids.length === 0
    ? "Todos los activos"
    : ids.slice(0, 2).map((id) => nombres[id] ?? id).join(", ") + (ids.length > 2 ? ` +${ids.length - 2}` : "");
  return `${activos} · Nivel ${s.nivel} · ${Math.min(s.indice + 1, s.ids.length)} / ${s.ids.length}`;
}
