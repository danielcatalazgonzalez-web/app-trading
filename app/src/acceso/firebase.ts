import { initializeApp } from "firebase/app";
import { getAuth, getIdToken, signInAnonymously } from "firebase/auth";
import type { Acceso } from "./acceso";
import { obtenerTokenTurnstile } from "./turnstile";

export function crearAccesoFirebase(): Acceso {
  const app = initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  });
  const auth = getAuth(app);

  async function iniciar() {
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
  }

  return {
    iniciar,
    async pase(forzar) {
      if (!auth.currentUser) await iniciar();
      return getIdToken(auth.currentUser!, forzar);
    },
    tokenTurnstile: (contenedor) => obtenerTokenTurnstile(contenedor, import.meta.env.VITE_TURNSTILE_CLAVE ?? ""),
  };
}
