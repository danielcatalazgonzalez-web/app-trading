import { act, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Yo } from "../api/tipos";
import { renderizar } from "../test/renderizar";

const invitado = (respondidos: number): Yo => ({ id: "u", anonimo: true, respondidos, mayorEdad: true }) as Yo;

describe("contador del invitado", () => {
  it("al volver del ejercicio (donde no se ve) enseña lo que dice el servidor, sin recargar la página", async () => {
    // el servidor lleva la cuenta: 1 respondido al entrar y 2 después de responder otro en el reto diario
    let respondidos = 1;
    const yo = vi.fn(async () => invitado(respondidos));
    const { router } = renderizar("/", { cliente: { yo }, acceso: { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) } });
    expect(await screen.findByRole("link", { name: "Te quedan 19 de 20 setups de prueba" })).toBeInTheDocument();
    await act(() => router.navigate("/diario"));   // jugando no hay barra ni contador
    expect(screen.queryByRole("link", { name: /setups de prueba/ })).not.toBeInTheDocument();
    respondidos = 2;
    await act(() => router.navigate("/"));
    expect(await screen.findByRole("link", { name: "Te quedan 18 de 20 setups de prueba" })).toBeInTheDocument();
  });
});
