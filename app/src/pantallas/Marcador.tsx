import { T } from "../textos";

/** Pantalla provisional de una ruta del hito 5 que aún no está hecha (la sustituye su tarea). */
export function Marcador({ titulo }: { titulo: string }) {
  return (
    <section className="flex flex-col gap-3 py-10">
      <h1 className="font-titular text-4xl">{titulo}</h1>
      <p className="text-gris">{T.marcador}</p>
    </section>
  );
}
