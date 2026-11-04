/**
 * Lista los huecos de los textos legales que siguen sin rellenar (spec del hito 11, §8.2) y sale con el código 1 si
 * queda alguno. En el 3b, la publicación lo ejecuta antes y se niega a publicar con huecos.
 *
 *     npm run huecos-legales -w @app/app
 */
import { HUECOS, huecosPendientes } from "../src/legal/huecos.ts";

const pendientes = huecosPendientes();
if (pendientes.length === 0) {
  console.log("Textos legales: no queda ningún hueco.");
} else {
  console.log(`Textos legales: quedan ${pendientes.length} huecos por rellenar en app/src/legal/huecos.ts:`);
  for (const clave of pendientes) console.log(`  ${clave}: ${HUECOS[clave]}`);
  process.exitCode = 1;
}
