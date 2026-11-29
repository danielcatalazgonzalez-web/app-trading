import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  usuario: { isAnonymous: true, email: null as string | null, displayName: null as string | null },
  linkWithPopup: vi.fn(), signInWithCredential: vi.fn(), sendSignInLinkToEmail: vi.fn(), getIdToken: vi.fn(async () => "pase-anonimo"),
  credentialFromError: vi.fn(() => ({ credencial: "google" })),
  deleteUser: vi.fn(), reauthenticateWithPopup: vi.fn(async () => ({})),
  reauthenticateWithCredential: vi.fn(async () => ({})), credentialWithLink: vi.fn(() => ({ credencial: "enlace" })),
  signInWithEmailLink: vi.fn(async () => ({ user: { uid: "cuenta" } })),
  getAdditionalUserInfo: vi.fn(() => ({ isNewUser: false })),
}));
vi.mock("firebase/app", () => ({ initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => {
  class GoogleAuthProvider { static credentialFromError = auth.credentialFromError; }
  return {
    getAuth: () => ({ currentUser: auth.usuario, authStateReady: async () => {} }),
    GoogleAuthProvider, EmailAuthProvider: { credentialWithLink: auth.credentialWithLink },
    getIdToken: auth.getIdToken, linkWithPopup: auth.linkWithPopup, signInWithCredential: auth.signInWithCredential,
    sendSignInLinkToEmail: auth.sendSignInLinkToEmail, signInAnonymously: vi.fn(), isSignInWithEmailLink: vi.fn(() => true),
    linkWithCredential: vi.fn(), signInWithEmailLink: auth.signInWithEmailLink, signOut: vi.fn(), deleteUser: auth.deleteUser,
    reauthenticateWithPopup: auth.reauthenticateWithPopup, reauthenticateWithCredential: auth.reauthenticateWithCredential,
    getAdditionalUserInfo: auth.getAdditionalUserInfo,
  };
});

import { ErrorCancelado, ErrorIdentificacion } from "./acceso";
import { crearAccesoFirebase } from "./firebase";

describe("acceso con Firebase (simulado)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("vincula Google a la cuenta anónima", async () => {
    auth.linkWithPopup.mockResolvedValueOnce({});
    expect(await crearAccesoFirebase().registrarConGoogle()).toEqual({ tipo: "vinculada" });
  });

  it("credential-already-in-use → entra en la cuenta existente y devuelve el pase del invitado", async () => {
    auth.linkWithPopup.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "auth/credential-already-in-use" }));
    const r = await crearAccesoFirebase().registrarConGoogle();
    expect(r).toEqual({ tipo: "existente", paseInvitado: "pase-anonimo" });
    expect(auth.getIdToken.mock.invocationCallOrder[0]).toBeLessThan(auth.signInWithCredential.mock.invocationCallOrder[0]);
  });

  it("ventana de Google cerrada → ErrorCancelado", async () => {
    auth.linkWithPopup.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "auth/popup-closed-by-user" }));
    await expect(crearAccesoFirebase().registrarConGoogle()).rejects.toBeInstanceOf(ErrorCancelado);
  });

  it("enlace por email: lo manda a /acceso/email y recuerda el email", async () => {
    expect(await crearAccesoFirebase().enviarEnlaceEmail("yo@prueba.local")).toBeNull();
    expect(auth.sendSignInLinkToEmail).toHaveBeenCalledWith(expect.anything(), "yo@prueba.local",
      { url: `${location.origin}/acceso/email`, handleCodeInApp: true });
    expect(localStorage.getItem("email-para-enlace")).toBe("yo@prueba.local");
  });
});

describe("borrar el acceso con Firebase (simulado)", () => {
  it("si Firebase pide un acceso reciente y la cuenta es de Google, vuelve a pedir Google y lo repite", async () => {
    auth.usuario.isAnonymous = false;
    Object.assign(auth.usuario, { providerData: [{ providerId: "google.com" }] });
    auth.deleteUser.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "auth/requires-recent-login" })).mockResolvedValueOnce(undefined);
    await crearAccesoFirebase().borrarAcceso();
    expect(auth.reauthenticateWithPopup).toHaveBeenCalled();
    expect(auth.deleteUser).toHaveBeenCalledTimes(2);
  });
});

describe("volver a identificarse antes de borrar (decisión del 2026-10-12, diseño del 3b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.assign(auth.usuario, { isAnonymous: false, email: "yo@prueba.local", providerData: [{ providerId: "google.com" }] });
  });

  it("dice con qué se registró la cuenta", () => {
    expect(crearAccesoFirebase().datos().proveedor).toBe("google");
    Object.assign(auth.usuario, { providerData: [{ providerId: "password" }] });
    expect(crearAccesoFirebase().datos().proveedor).toBe("email");
    Object.assign(auth.usuario, { isAnonymous: true, providerData: [] });
    expect(crearAccesoFirebase().datos().proveedor).toBeNull();
  });

  it("con Google, la ventana de Google otra vez, aunque Firebase no lo pida", async () => {
    expect(await crearAccesoFirebase().reidentificar()).toBe("listo");
    expect(auth.reauthenticateWithPopup).toHaveBeenCalledWith(auth.usuario, expect.anything());
    auth.reauthenticateWithPopup.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "auth/popup-closed-by-user" }));
    await expect(crearAccesoFirebase().reidentificar()).rejects.toBeInstanceOf(ErrorCancelado);
  });

  it("con email, un enlace nuevo a /acceso/email?borrar=1", async () => {
    Object.assign(auth.usuario, { providerData: [{ providerId: "password" }] });
    expect(await crearAccesoFirebase().reidentificar()).toBe("enlace_enviado");
    expect(auth.sendSignInLinkToEmail).toHaveBeenCalledWith(expect.anything(), "yo@prueba.local",
      { url: `${location.origin}/acceso/email?borrar=1`, handleCodeInApp: true });
    expect(auth.reauthenticateWithPopup).not.toHaveBeenCalled();
  });

  it("abrir el enlace vuelve a identificar la cuenta del dispositivo con ese enlace", async () => {
    Object.assign(auth.usuario, { providerData: [{ providerId: "password" }] });
    localStorage.setItem("email-para-enlace", "yo@prueba.local");
    await crearAccesoFirebase().completarReidentificacion("https://app/acceso/email?borrar=1&oobCode=c");
    expect(auth.credentialWithLink).toHaveBeenCalledWith("yo@prueba.local", "https://app/acceso/email?borrar=1&oobCode=c");
    expect(auth.reauthenticateWithCredential).toHaveBeenCalledWith(auth.usuario, { credencial: "enlace" });
    expect(localStorage.getItem("email-para-enlace")).toBeNull();
  });

  it("en un navegador sin esa cuenta (en iPhone, la app instalada guarda aparte de Safari) pide el email y entra con el enlace", async () => {
    Object.assign(auth.usuario, { isAnonymous: true, email: null, providerData: [] });
    const acceso = crearAccesoFirebase();
    await expect(acceso.completarReidentificacion("https://app/acceso/email?borrar=1&oobCode=c")).rejects.toThrow(/sin email/);
    await acceso.completarReidentificacion("https://app/acceso/email?borrar=1&oobCode=c", "yo@prueba.local");
    expect(auth.signInWithEmailLink).toHaveBeenCalledWith(expect.anything(), "yo@prueba.local", "https://app/acceso/email?borrar=1&oobCode=c");
    expect(auth.reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(await acceso.identificacionReciente()).toBe(true);
  });

  it("si con ese email no había cuenta (ya borrada), no deja una nueva: la borra y el enlace no vale", async () => {
    Object.assign(auth.usuario, { isAnonymous: true, email: null, providerData: [] });
    auth.getAdditionalUserInfo.mockReturnValueOnce({ isNewUser: true });
    const acceso = crearAccesoFirebase();
    await expect(acceso.completarReidentificacion("https://app/acceso/email?borrar=1&oobCode=c", "yo@prueba.local"))
      .rejects.toBeInstanceOf(ErrorIdentificacion);
    expect(auth.deleteUser).toHaveBeenCalledWith({ uid: "cuenta" });
    expect(await acceso.identificacionReciente()).toBe(false);
  });

  it("reciente: menos de 4,5 minutos desde que se volvió a identificar, medidos con el reloj del dispositivo y no con el de Google", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T10:00:00Z") });
    try {
      const acceso = crearAccesoFirebase();
      expect(await acceso.identificacionReciente()).toBe(false);   // haber entrado hace poco no basta: hay que confirmar
      await acceso.reidentificar();
      expect(await acceso.identificacionReciente()).toBe(true);
      vi.setSystemTime(new Date("2026-12-01T10:04:40Z"));
      expect(await acceso.identificacionReciente()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
