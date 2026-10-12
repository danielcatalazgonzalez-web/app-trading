import { act, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Yo } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const invitado = (respondidos: number): Yo => ({ id: "u", anonimo: true, respondidos, mayorEdad: false }) as Yo;

describe("contador del invitado", () => {
  it("al volver del ejercicio (donde no se ve) enseña lo que dice el servidor, sin recargar la página", async () => {
    // el servidor lleva la cuenta: 1 respondido al entrar y 2 después de responder otro en el ejercicio
    const yo = vi.fn().mockResolvedValueOnce(invitado(1)).mockResolvedValue(invitado(2));
    const { router } = renderizar("/", { cliente: { yo }, acceso: { datos: () => ({ anonimo: true, email: null, nombre: null }) } });
    expect(await screen.findByRole("link", { name: "Te quedan 14 de 15 setups de prueba" })).toBeInTheDocument();
    await act(() => router.navigate("/sesion"));   // en el ejercicio no hay barra ni contador
    expect(screen.queryByRole("link", { name: /setups de prueba/ })).not.toBeInTheDocument();
    await act(() => router.navigate("/"));
    expect(await screen.findByRole("link", { name: "Te quedan 13 de 15 setups de prueba" })).toBeInTheDocument();
  });
});
