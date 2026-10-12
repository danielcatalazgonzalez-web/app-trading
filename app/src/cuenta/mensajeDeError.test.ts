import { describe, expect, it } from "vitest";
import { ErrorApi } from "../api/cliente";
import { T } from "../textos";
import { mensajeDeError } from "./Cuenta";

describe("mensaje de error al preparar la cuenta", () => {
  it("sin red en el cliente de la API: «No hay conexión con el servidor…»", () => {
    expect(mensajeDeError(new ErrorApi(0, "red", "sin red"))).toBe(T.cuenta.sinConexion);
  });

  it("sin red en el acceso (fetch que falla al cerrar sesión o al entrar como invitado): también «sin conexión»", () => {
    expect(mensajeDeError(new TypeError("Failed to fetch"))).toBe(T.cuenta.sinConexion);
  });

  it("sin red en Firebase (auth/network-request-failed): también «sin conexión»", () => {
    expect(mensajeDeError(Object.assign(new Error("Firebase: Error (auth/network-request-failed)."), { code: "auth/network-request-failed" })))
      .toBe(T.cuenta.sinConexion);
  });

  it("cualquier otro fallo: el mensaje general", () => {
    expect(mensajeDeError(new Error("otra cosa"))).toBe(T.cuenta.error);
  });
});
