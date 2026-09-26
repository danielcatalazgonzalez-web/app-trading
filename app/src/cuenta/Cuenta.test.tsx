import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { type Acceso, ErrorCancelado } from "../acceso/acceso";
import { type Cliente, ErrorApi } from "../api/cliente";
import { ProveedorCuenta, useCliente, useCuenta } from "./Cuenta";

const acceso = { iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local", datos: () => ({ anonimo: true, email: null, nombre: null }) } as unknown as Acceso;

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

describe("cuenta: registro, fusión y cancelación (hito 5)", () => {
  const accesoBase: Acceso = {
    iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local",
    datos: () => ({ anonimo: true, email: null, nombre: null }),
    registrarConGoogle: async () => ({ tipo: "vinculada" }), enviarEnlaceEmail: async () => null,
    completarEnlaceEmail: async () => ({ tipo: "vinculada" }), cerrarSesion: async () => {}, borrarAcceso: async () => {},
  };
  const invitado = { id: "u", anonimo: true, respondidos: 3, mayorEdad: false };
  const registrado = { id: "u", anonimo: false, respondidos: 7, mayorEdad: true };

  function renderizarCuenta({ acceso = {}, cliente = {} }: { acceso?: Partial<Acceso>; cliente?: Partial<Cliente> } = {}) {
    const completo = { ...accesoBase, ...acceso };
    const clienteCompleto = { yo: vi.fn().mockResolvedValueOnce(invitado).mockResolvedValue(registrado), confirmarEdad: async () => {},
                              fusionar: async () => ({ movidas: 0 }), ...cliente } as unknown as Cliente;
    return renderHook(() => useCuenta(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ProveedorCuenta obtenerAcceso={async () => completo} crearClienteCon={() => clienteCompleto}>{children}</ProveedorCuenta>
      ),
    });
  }

  it("si la cuenta ya existía, fusiona con el pase del invitado, confirma la edad y entra", async () => {
    const fusionar = vi.fn(async () => ({ movidas: 3 }));
    const confirmarEdad = vi.fn(async () => {});
    const { result } = renderizarCuenta({
      acceso: { registrarConGoogle: async () => ({ tipo: "existente", paseInvitado: "pase-inv" }) },
      cliente: { fusionar, confirmarEdad },
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current.estado).toMatchObject({ anonimo: true, respondidos: 3 });
    let fin = "";
    await act(async () => { fin = await result.current.registrar("google"); });
    expect(fin).toBe("entrada");
    expect(fusionar).toHaveBeenCalledWith("pase-inv");
    expect(confirmarEdad).toHaveBeenCalled();
    expect(result.current.estado).toMatchObject({ anonimo: false, respondidos: 7 });
  });

  it("registro nuevo: confirma la edad, renueva el pase y no fusiona", async () => {
    const fusionar = vi.fn(async () => ({ movidas: 0 }));
    const pase = vi.fn(async () => "pase");
    const { result } = renderizarCuenta({ acceso: { pase }, cliente: { fusionar } });
    await waitFor(() => expect(result.current).not.toBeNull());
    let fin = "";
    await act(async () => { fin = await result.current.registrar({ email: "yo@prueba.local" }); });
    expect(fin).toBe("enlace_enviado");   // Firebase manda un correo: aún no está registrado
    expect(fusionar).not.toHaveBeenCalled();
  });

  it("registro cancelado: sigue como invitado y no lanza", async () => {
    const confirmarEdad = vi.fn(async () => {});
    const { result } = renderizarCuenta({ acceso: { registrarConGoogle: async () => { throw new ErrorCancelado(); } }, cliente: { confirmarEdad } });
    await waitFor(() => expect(result.current).not.toBeNull());
    let fin = "";
    await act(async () => { fin = await result.current.registrar("google"); });
    expect(fin).toBe("cancelado");
    expect(result.current.estado.anonimo).toBe(true);
    expect(confirmarEdad).not.toHaveBeenCalled();
  });

  it("vinculada con Google: «creada», renueva el pase para que el servidor vea el registro", async () => {
    const pase = vi.fn(async () => "pase");
    const { result } = renderizarCuenta({ acceso: { pase } });
    await waitFor(() => expect(result.current).not.toBeNull());
    let fin = "";
    await act(async () => { fin = await result.current.registrar("google"); });
    expect(fin).toBe("creada");
    expect(pase).toHaveBeenCalledWith(true);
  });
});
