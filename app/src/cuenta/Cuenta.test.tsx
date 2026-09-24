import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Acceso } from "../acceso/acceso";
import { type Cliente, ErrorApi } from "../api/cliente";
import { ProveedorCuenta, useCliente } from "./Cuenta";

const acceso: Acceso = { iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local" };

function Dentro() {
  const cliente = useCliente();
  return <p>Cuenta lista {typeof cliente.yo}</p>;
}

describe("cuenta", () => {
  it("prepara la cuenta (con alta si hace falta) y después muestra la app", async () => {
    const yo = vi.fn(async () => ({ id: "u", anonimo: true }));
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Dentro />
      </ProveedorCuenta>,
    );
    expect(screen.getByText("Preparando tu cuenta…")).toBeInTheDocument();
    expect(await screen.findByText("Cuenta lista function")).toBeInTheDocument();
    expect(yo).toHaveBeenCalled();
  });

  it("si no hay conexión lo dice y permite reintentar", async () => {
    const yo = vi.fn()
      .mockRejectedValueOnce(new ErrorApi(0, "red", "No hay conexión con el servidor"))
      .mockResolvedValue({ id: "u", anonimo: true });
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Dentro />
      </ProveedorCuenta>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("No hay conexión");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Cuenta lista function")).toBeInTheDocument();
  });

  it("una cuenta ya preparada otras veces abre sin conexión", async () => {
    localStorage.setItem("cuenta-preparada", "1");
    const yo = vi.fn().mockRejectedValue(new ErrorApi(0, "red", "No hay conexión con el servidor"));
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Dentro />
      </ProveedorCuenta>,
    );
    expect(await screen.findByText("Cuenta lista function")).toBeInTheDocument();
  });
});
