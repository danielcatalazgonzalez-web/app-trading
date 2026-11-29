import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { type Acceso, ErrorCancelado } from "../acceso/acceso";
import { type Cliente, ErrorApi } from "../api/cliente";
import { ProveedorCuenta, useCliente, useCuenta } from "./Cuenta";

const acceso = { iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local", datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) } as unknown as Acceso;

function Dentro() {
  const cliente = useCliente();
  return <p>Cuenta lista {typeof cliente.yo}</p>;
}

/** Una promesa que se resuelve desde fuera: el acceso o el «yo» que aún no han llegado. */
function pendiente<T>() {
  let resolver!: (valor: T) => void;
  const promesa = new Promise<T>((r) => { resolver = r; });
  return { promesa, resolver };
}

function Estado() {
  const { estado } = useCuenta();
  return <p>{`${estado.id || "-"} ${estado.anonimo ? "invitado" : "registrado"} ${estado.respondidos} ${estado.faltaEdad ? "falta-edad" : "con-edad"}`}</p>;
}

describe("cuenta: la app se pinta sin esperar al acceso (brief de calidad, LCP en el móvil)", () => {
  it("quien llega por primera vez ve la app al momento, como invitado que aún no ha confirmado la edad", async () => {
    const acc = pendiente<Acceso>();
    const yo = vi.fn(async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }));
    render(
      <ProveedorCuenta obtenerAcceso={() => acc.promesa} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Estado />
      </ProveedorCuenta>,
    );
    expect(screen.getByText("- invitado 0 falta-edad")).toBeInTheDocument();
    expect(screen.queryByText("Preparando tu cuenta…")).not.toBeInTheDocument();
    expect(yo).not.toHaveBeenCalled();
    await act(async () => acc.resolver(acceso));
    expect(await screen.findByText("u invitado 0 falta-edad")).toBeInTheDocument();
    // el «yo» queda guardado para pintar la próxima visita sin esperar
    expect(JSON.parse(localStorage.getItem("cuenta-yo")!)).toEqual({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false });
  });

  it("quien vuelve ve la app al momento con su último «yo» guardado, y se pone al día cuando llega el nuevo", async () => {
    localStorage.setItem("cuenta-preparada", "1");
    localStorage.setItem("cuenta-yo", JSON.stringify({ id: "c", anonimo: false, respondidos: 5, mayorEdad: true }));
    const acc = pendiente<Acceso>();
    const yo = vi.fn(async () => ({ id: "c", anonimo: false, respondidos: 6, mayorEdad: true }));
    render(
      <ProveedorCuenta obtenerAcceso={() => acc.promesa} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Estado />
      </ProveedorCuenta>,
    );
    expect(screen.getByText("c registrado 5 con-edad")).toBeInTheDocument();
    await act(async () => acc.resolver(acceso));
    expect(await screen.findByText("c registrado 6 con-edad")).toBeInTheDocument();
  });

  it("una cuenta preparada antes de guardar el «yo» (versión anterior) espera a tenerlo, como siempre", async () => {
    localStorage.setItem("cuenta-preparada", "1");
    const yo = vi.fn(async () => ({ id: "c", anonimo: false, respondidos: 2, mayorEdad: true }));
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Estado />
      </ProveedorCuenta>,
    );
    expect(screen.getByText("Preparando tu cuenta…")).toBeInTheDocument();
    expect(await screen.findByText("c registrado 2 con-edad")).toBeInTheDocument();
  });

  it("lo que la app pide a la API espera a que la cuenta esté dada de alta (una sola alta, nunca dos a la vez)", async () => {
    const primerYo = pendiente<{ id: string; anonimo: boolean; respondidos: number; mayorEdad: boolean }>();
    const yo = vi.fn().mockReturnValueOnce(primerYo.promesa).mockResolvedValue({ id: "u", anonimo: true, respondidos: 1, mayorEdad: false });
    const examenes = vi.fn(async () => []);
    function Pide() {
      const cliente = useCliente();
      return <button type="button" onClick={() => void cliente.examenes()}>pedir</button>;
    }
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo, examenes } as unknown as Cliente)}>
        <Pide />
      </ProveedorCuenta>,
    );
    await userEvent.click(screen.getByRole("button", { name: "pedir" }));
    await waitFor(() => expect(yo).toHaveBeenCalledTimes(1));
    expect(examenes).not.toHaveBeenCalled();
    await act(async () => primerYo.resolver({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }));
    await waitFor(() => expect(examenes).toHaveBeenCalledTimes(1));
  });

  it("registrarse o entrar con el alta del invitado nuevo a medias espera a que acabe (revisión final): nunca da de alta con el pase de otra cuenta", async () => {
    const primerYo = pendiente<{ id: string; anonimo: boolean; respondidos: number; mayorEdad: boolean }>();
    const yo = vi.fn().mockReturnValueOnce(primerYo.promesa).mockResolvedValue({ id: "c", anonimo: false, respondidos: 9, mayorEdad: true });
    const registrarConGoogle = vi.fn(async () => ({ tipo: "vinculada" as const }));
    const { result } = renderHook(() => useCuenta(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ProveedorCuenta obtenerAcceso={async () => ({ ...acceso, registrarConGoogle, cerrarSesion: async () => {}, borrarAcceso: async () => {},
          enviarEnlaceEmail: async () => null, completarEnlaceEmail: async () => ({ tipo: "vinculada" }) }) as Acceso}
          crearClienteCon={() => ({ yo, confirmarEdad: async () => {}, fusionar: async () => ({ movidas: 0 }) } as unknown as Cliente)}>{children}</ProveedorCuenta>
      ),
    });
    expect(result.current.preparada).toBe(false);   // la app ya se ve, pero aún no se puede registrar (PanelRegistro espera)
    let fin: Promise<string> | null = null;
    act(() => { fin = result.current.registrar("google"); });
    await waitFor(() => expect(yo).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(registrarConGoogle).not.toHaveBeenCalled();
    await act(async () => primerYo.resolver({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }));
    await act(async () => { await fin; });
    expect(registrarConGoogle).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.preparada).toBe(true));
  });

  it("un «yo» guardado sin la cuenta preparada (otra pestaña cerró sesión y lo volvió a escribir) no se usa", async () => {
    localStorage.setItem("cuenta-yo", JSON.stringify({ id: "c", anonimo: false, respondidos: 5, mayorEdad: true }));
    const acc = pendiente<Acceso>();
    render(
      <ProveedorCuenta obtenerAcceso={() => acc.promesa} crearClienteCon={() => ({ yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false }) } as unknown as Cliente)}>
        <Estado />
      </ProveedorCuenta>,
    );
    expect(screen.getByText("- invitado 0 falta-edad")).toBeInTheDocument();
  });

  it("si el primer acceso falla, cambia la app por el error con «Reintentar»", async () => {
    const yo = vi.fn()
      .mockRejectedValueOnce(new ErrorApi(503, "acceso_caido", "Caído"))
      .mockResolvedValue({ id: "u", anonimo: true, respondidos: 0, mayorEdad: false });
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Estado />
      </ProveedorCuenta>,
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/invitado/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("u invitado 0 falta-edad")).toBeInTheDocument();
  });
});

describe("cuenta", () => {
  it("prepara la cuenta (con alta si hace falta) y después da el cliente a la app", async () => {
    const yo = vi.fn(async () => ({ id: "u", anonimo: true }));
    render(
      <ProveedorCuenta obtenerAcceso={async () => acceso} crearClienteCon={() => ({ yo } as unknown as Cliente)}>
        <Dentro />
      </ProveedorCuenta>,
    );
    expect(await screen.findByText("Cuenta lista function")).toBeInTheDocument();
    await waitFor(() => expect(yo).toHaveBeenCalled());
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
    datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }),
    registrarConGoogle: async () => ({ tipo: "vinculada" }), enviarEnlaceEmail: async () => null,
    completarEnlaceEmail: async () => ({ tipo: "vinculada" }), cerrarSesion: async () => {}, borrarAcceso: async () => {},
    reidentificar: async () => "listo", completarReidentificacion: async () => {}, identificacionReciente: async () => true,
  };
  const invitado = { id: "u", anonimo: true, respondidos: 3, mayorEdad: true };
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
    await waitFor(() => expect(result.current.estado.id).toBe("u"));   // ya con el «yo» de la API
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
    await waitFor(() => expect(result.current.estado.id).toBe("u"));   // ya con el «yo» de la API
    let fin = "";
    await act(async () => { fin = await result.current.registrar({ email: "yo@prueba.local" }); });
    expect(fin).toBe("enlace_enviado");   // Firebase manda un correo: aún no está registrado
    expect(fusionar).not.toHaveBeenCalled();
  });

  it("registro cancelado: sigue como invitado y no lanza", async () => {
    const confirmarEdad = vi.fn(async () => {});
    const { result } = renderizarCuenta({ acceso: { registrarConGoogle: async () => { throw new ErrorCancelado(); } }, cliente: { confirmarEdad } });
    await waitFor(() => expect(result.current.estado.id).toBe("u"));   // ya con el «yo» de la API
    let fin = "";
    await act(async () => { fin = await result.current.registrar("google"); });
    expect(fin).toBe("cancelado");
    expect(result.current.estado.anonimo).toBe(true);
    expect(confirmarEdad).not.toHaveBeenCalled();
  });

  it("vinculada con Google: «creada», renueva el pase para que el servidor vea el registro", async () => {
    const pase = vi.fn(async () => "pase");
    const { result } = renderizarCuenta({ acceso: { pase } });
    await waitFor(() => expect(result.current.estado.id).toBe("u"));   // ya con el «yo» de la API
    let fin = "";
    await act(async () => { fin = await result.current.registrar("google"); });
    expect(fin).toBe("creada");
    expect(pase).toHaveBeenCalledWith(true);
  });
});

describe("cuenta: registro interrumpido a medias (revisión final)", () => {
  const accesoBase: Acceso = {
    iniciar: async () => {}, pase: async () => "pase", tokenTurnstile: async () => "local",
    datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }),
    registrarConGoogle: async () => ({ tipo: "existente", paseInvitado: "pase-inv" }), enviarEnlaceEmail: async () => null,
    completarEnlaceEmail: async () => ({ tipo: "vinculada" }), cerrarSesion: async () => {}, borrarAcceso: async () => {},
    reidentificar: async () => "listo", completarReidentificacion: async () => {}, identificacionReciente: async () => true,
  };
  const invitado = { id: "u", anonimo: true, respondidos: 3, mayorEdad: true };
  const registrado = { id: "c", anonimo: false, respondidos: 10, mayorEdad: true };

  function renderizarCuenta(cliente: Partial<Cliente>) {
    const completo = { yo: vi.fn().mockResolvedValueOnce(invitado).mockResolvedValue(registrado), confirmarEdad: async () => {},
                       fusionar: async () => ({ movidas: 0 }), ...cliente } as unknown as Cliente;
    return renderHook(() => useCuenta(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ProveedorCuenta obtenerAcceso={async () => accesoBase} crearClienteCon={() => completo}>{children}</ProveedorCuenta>
      ),
    });
  }

  it("si la fusión falla tras entrar en la cuenta, no se pierde: se guarda y se reintenta sola", async () => {
    const fusionar = vi.fn().mockRejectedValueOnce(new ErrorApi(0, "red", "No hay conexión")).mockResolvedValue({ movidas: 3 });
    const { result } = renderizarCuenta({ fusionar });
    await waitFor(() => expect(result.current.estado.id).toBe("u"));   // ya con el «yo» de la API
    await act(async () => { await expect(result.current.registrar("google")).rejects.toThrow(); });
    expect(result.current.estado.anonimo).toBe(false);          // ya está en su cuenta: la app lo refleja
    await waitFor(() => expect(fusionar).toHaveBeenCalledTimes(2));
    expect(fusionar).toHaveBeenLastCalledWith("pase-inv");
    await waitFor(() => expect(localStorage.getItem("fusion-pendiente")).toBeNull());
  });

  it("si confirmar la edad falla, el registro sigue y se confirma más tarde", async () => {
    const confirmarEdad = vi.fn().mockRejectedValueOnce(new ErrorApi(0, "red", "No hay conexión")).mockResolvedValue(undefined);
    const { result } = renderizarCuenta({ confirmarEdad, yo: vi.fn().mockResolvedValueOnce(invitado).mockResolvedValue({ ...registrado, mayorEdad: false }) });
    await waitFor(() => expect(result.current.estado.id).toBe("u"));   // ya con el «yo» de la API
    let fin = "";
    await act(async () => { fin = await result.current.registrar("google"); });
    expect(fin).toBe("entrada");
    await waitFor(() => expect(confirmarEdad).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(localStorage.getItem("edad-pendiente")).toBeNull());
  });
});
