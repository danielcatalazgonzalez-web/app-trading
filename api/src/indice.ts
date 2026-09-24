import { crearApp } from "./app";
import { clavesGoogle } from "./auth";
import { crearVerificadorTurnstile } from "./turnstile";

export default crearApp({ claves: clavesGoogle, verificarTurnstile: crearVerificadorTurnstile() });
