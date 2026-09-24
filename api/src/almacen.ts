import { ErrorHttp } from "./http";

/** Lee un JSON comprimido con gzip del almacén R2. */
export async function leerJsonGz<T>(bucket: R2Bucket, clave: string): Promise<T> {
  const objeto = await bucket.get(clave);
  if (!objeto) {
    console.error(`Falta ${clave} en el almacén`);
    throw new ErrorHttp(404, "no_encontrado", "No encontrado");
  }
  const texto = await new Response(objeto.body.pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(texto) as T;
}
