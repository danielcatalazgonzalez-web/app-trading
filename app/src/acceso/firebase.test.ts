import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  usuario: { isAnonymous: true, email: null as string | null, displayName: null as string | null },
  linkWithPopup: vi.fn(), signInWithCredential: vi.fn(), sendSignInLinkToEmail: vi.fn(), getIdToken: vi.fn(async () => "pase-anonimo"),
  credentialFromError: vi.fn(() => ({ credencial: "google" })),
  deleteUser: vi.fn(), reauthenticateWithPopup: vi.fn(async () => ({})),
}));
vi.mock("firebase/app", () => ({ initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => {
  class GoogleAuthProvider { static credentialFromError = auth.credentialFromError; }
  return {
    getAuth: () => ({ currentUser: auth.usuario, authStateReady: async () => {} }),
    GoogleAuthProvider, EmailAuthProvider: { credentialWithLink: vi.fn() },
    getIdToken: auth.getIdToken, linkWithPopup: auth.linkWithPopup, signInWithCredential: auth.signInWithCredential,
    sendSignInLinkToEmail: auth.sendSignInLinkToEmail, signInAnonymously: vi.fn(), isSignInWithEmailLink: vi.fn(() => true),
    linkWithCredential: vi.fn(), signInWithEmailLink: vi.fn(), signOut: vi.fn(), deleteUser: auth.deleteUser,
    reauthenticateWithPopup: auth.reauthenticateWithPopup,
  };
});

import { ErrorCancelado } from "./acceso";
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
