import { initializeApp } from "firebase/app";
import {
  EmailAuthProvider, GoogleAuthProvider, type User, deleteUser, getAuth, getIdToken, getIdTokenResult, isSignInWithEmailLink,
  linkWithCredential, linkWithPopup, reauthenticateWithCredential, reauthenticateWithPopup, sendSignInLinkToEmail, signInAnonymously,
  signInWithCredential, signInWithEmailLink, signOut,
} from "firebase/auth";
import { type Acceso, ErrorAccesoReciente, ErrorCancelado, ErrorIdentificacion, type ResultadoRegistro } from "./acceso";
import { obtenerTokenTurnstile } from "./turnstile";

const CLAVE_EMAIL = "email-para-enlace";
const codigo = (e: unknown) => (e as { code?: string }).code ?? "";
const CANCELADO = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"];
const YA_EN_USO = ["auth/credential-already-in-use", "auth/email-already-in-use"];
/** Firebase deja borrar la cuenta hasta 5 minutos después de entrar; con medio minuto de margen. */
const RECIENTE_MS = 4.5 * 60_000;
const conGoogle = (u: User | null) => !!u?.providerData.some((p) => p.providerId === "google.com");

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

  /** Si esa cuenta ya existía: el pase del invitado primero (para fusionar) y después se entra en ella. */
  async function entrarEnExistente(anonimo: User, entrar: () => Promise<unknown>): Promise<ResultadoRegistro> {
    const paseInvitado = await getIdToken(anonimo);
    await entrar();
    return { tipo: "existente", paseInvitado };
  }

  return {
    iniciar,
    async pase(forzar) {
      if (!auth.currentUser) await iniciar();
      return getIdToken(auth.currentUser!, forzar);
    },
    tokenTurnstile: (contenedor) => obtenerTokenTurnstile(contenedor, import.meta.env.VITE_TURNSTILE_CLAVE ?? ""),
    datos() {
      const u = auth.currentUser;
      const proveedor = !u || u.isAnonymous ? null : conGoogle(u) ? "google" : "email";
      return { anonimo: !u || u.isAnonymous, email: u?.email ?? null, nombre: u?.displayName ?? null, proveedor };
    },
    async registrarConGoogle() {
      const anonimo = auth.currentUser!;
      try {
        await linkWithPopup(anonimo, new GoogleAuthProvider());
        return { tipo: "vinculada" };
      } catch (e) {
        if (CANCELADO.includes(codigo(e))) throw new ErrorCancelado();
        if (!YA_EN_USO.includes(codigo(e))) throw e;
        const credencial = GoogleAuthProvider.credentialFromError(e as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]);
        if (!credencial) throw e;
        return entrarEnExistente(anonimo, () => signInWithCredential(auth, credencial));
      }
    },
    async enviarEnlaceEmail(email) {
      await sendSignInLinkToEmail(auth, email, { url: `${location.origin}/acceso/email`, handleCodeInApp: true });
      localStorage.setItem(CLAVE_EMAIL, email);
      return null;
    },
    async completarEnlaceEmail(url, email) {
      const correo = email ?? localStorage.getItem(CLAVE_EMAIL);
      if (!isSignInWithEmailLink(auth, url) || !correo) throw new Error("Enlace no válido o sin email");
      const anonimo = auth.currentUser!;
      try {
        await linkWithCredential(anonimo, EmailAuthProvider.credentialWithLink(correo, url));
        return { tipo: "vinculada" };
      } catch (e) {
        if (!YA_EN_USO.includes(codigo(e))) throw e;
        return entrarEnExistente(anonimo, () => signInWithEmailLink(auth, correo, url));
      } finally {
        localStorage.removeItem(CLAVE_EMAIL);
      }
    },
    cerrarSesion: () => signOut(auth),
    async reidentificar() {
      const usuario = auth.currentUser;
      if (!usuario || usuario.isAnonymous) throw new ErrorIdentificacion();
      if (conGoogle(usuario)) {
        try {
          await reauthenticateWithPopup(usuario, new GoogleAuthProvider());
        } catch (e) {
          if (CANCELADO.includes(codigo(e))) throw new ErrorCancelado();
          throw e;
        }
        return "listo";
      }
      if (!usuario.email) throw new ErrorIdentificacion();
      await sendSignInLinkToEmail(auth, usuario.email, { url: `${location.origin}/acceso/email?borrar=1`, handleCodeInApp: true });
      localStorage.setItem(CLAVE_EMAIL, usuario.email);
      return "enlace_enviado";
    },
    async completarReidentificacion(url) {
      const usuario = auth.currentUser;
      // el email es el de la cuenta abierta en este dispositivo: en otro, o con otra cuenta, el enlace no vale
      const correo = usuario && !usuario.isAnonymous ? usuario.email : null;
      if (!usuario || !correo || !isSignInWithEmailLink(auth, url)) throw new ErrorIdentificacion();
      try {
        await reauthenticateWithCredential(usuario, EmailAuthProvider.credentialWithLink(correo, url));
      } finally {
        localStorage.removeItem(CLAVE_EMAIL);
      }
    },
    async identificacionReciente() {
      const usuario = auth.currentUser;
      if (!usuario) return false;
      const { authTime } = await getIdTokenResult(usuario);
      return Date.now() - Date.parse(authTime) < RECIENTE_MS;
    },
    async borrarAcceso() {
      const usuario = auth.currentUser;
      if (!usuario) return;
      try {
        await deleteUser(usuario);
      } catch (e) {
        if (codigo(e) !== "auth/requires-recent-login") throw e;
        // Firebase pide haber entrado hace poco: con Google se vuelve a pedir aquí mismo y se repite.
        if (!conGoogle(usuario)) throw new ErrorAccesoReciente();
        await reauthenticateWithPopup(usuario, new GoogleAuthProvider());
        await deleteUser(usuario);
      }
    },
  };
}
