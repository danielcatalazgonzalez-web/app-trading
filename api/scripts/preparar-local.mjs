// wrangler exige que exista la carpeta de la app aunque aún no se haya compilado.
import { mkdirSync } from "node:fs";

mkdirSync(new URL("../../app/dist-local", import.meta.url), { recursive: true });
