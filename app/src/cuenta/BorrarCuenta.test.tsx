import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorAccesoReciente, ErrorCancelado } from "../acceso/acceso";
import { renderizar } from "../test/renderizar";

afterEach(() => vi.unstubAllGlobals());

function vigilarSalida() {
  const asignar = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign: asignar });
  return asignar;
}

/** Abre el diálogo y confirma con Google (la cuenta de pruebas es de Google salvo que se diga otra cosa). */
async function abrirYConfirmar() {
  await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
  const dialogo = await screen.findByRole("dialog");
  const boton = within(dialogo).getByRole("button", { name: "Confirmar con Google" });
  await vi.waitFor(() => expect(boton).toBeEnabled());   // espera al acceso, como la ventana de Google
  await userEvent.click(boton);
  return dialogo;
}

async function escribirYBorrar(dialogo: HTMLElement) {
  await userEvent.type(await within(dialogo).findByLabelText("Escribe BORRAR para confirmar"), "BORRAR");
  await userEvent.click(within(dialogo).getByRole("button", { name: "Borrar para siempre" }));
}

describe("borrar la cuenta", () => {
  it("primero se vuelve a entrar con Google; después, solo con BORRAR exacto, se borra en el servidor, el acceso y el dispositivo", async () => {
    const asignar = vigilarSalida();
    const reidentificar = vi.fn(async () => "listo" as const);
    const identificacionReciente = vi.fn(async () => true);
    const borrarCuenta = vi.fn(async () => {});
    const borrarAcceso = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { reidentificar, identificacionReciente, borrarAcceso } });
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
    const dialogo = await screen.findByRole("dialog");
    // antes de volver a entrar no se puede escribir BORRAR
    expect(within(dialogo).queryByLabelText("Escribe BORRAR para confirmar")).not.toBeInTheDocument();
    expect(within(dialogo).getByText("Antes, confirma que eres tú.")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Confirmar con Google" }));
    expect(reidentificar).toHaveBeenCalledOnce();
    const campo = await within(dialogo).findByLabelText("Escribe BORRAR para confirmar");
    const boton = within(dialogo).getByRole("button", { name: "Borrar para siempre" });
    await userEvent.type(campo, "borrar");
    expect(boton).toBeDisabled();
    await userEvent.clear(campo);
    await userEvent.type(campo, "BORRAR");
    await userEvent.click(boton);
    await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
    const orden = [reidentificar, identificacionReciente, borrarCuenta, borrarAcceso].map((f) => f.mock.invocationCallOrder[0]);
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
    expect(localStorage.getItem("preferencias")).toBeNull();
    expect(localStorage.getItem("bienvenida-vista")).toBeNull();
  });

  it("si se cierra la ventana de Google, no pasa nada ni sale un error", async () => {
    const borrarCuenta = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { reidentificar: async () => { throw new ErrorCancelado(); } } });
    const dialogo = await abrirYConfirmar();
    expect(within(dialogo).getByRole("button", { name: "Confirmar con Google" })).toBeEnabled();
    expect(within(dialogo).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(dialogo).queryByLabelText("Escribe BORRAR para confirmar")).not.toBeInTheDocument();
    expect(borrarCuenta).not.toHaveBeenCalled();
  });

  it("con email, manda un enlace nuevo y espera a que se abra", async () => {
    const reidentificar = vi.fn(async () => "enlace_enviado" as const);
    renderizar("/perfil", {
      acceso: { datos: () => ({ anonimo: false, email: "yo@prueba.local", nombre: null, proveedor: "email" }), reidentificar },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Borrar mi cuenta" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).queryByRole("button", { name: "Confirmar con Google" })).not.toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Enviarme el enlace" }));
    expect(await within(dialogo).findByText(/Te hemos enviado un enlace a yo@prueba\.local/)).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText("Escribe BORRAR para confirmar")).not.toBeInTheDocument();
  });

  it("al abrir el enlace, vuelve a identificar la cuenta y abre Perfil con BORRAR", async () => {
    const asignar = vigilarSalida();
    const completarReidentificacion = vi.fn(async () => {});
    const borrarCuenta = vi.fn(async () => {});
    renderizar("/acceso/email?borrar=1&oobCode=c", {
      cliente: { borrarCuenta },
      acceso: { datos: () => ({ anonimo: false, email: "yo@prueba.local", nombre: null, proveedor: "email" }), completarReidentificacion },
    });
    const dialogo = await screen.findByRole("dialog");
    expect(completarReidentificacion).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { level: 1, name: "Perfil", hidden: true })).toBeInTheDocument();
    await escribirYBorrar(dialogo);
    await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
    expect(borrarCuenta).toHaveBeenCalled();
  });

  it("abierto en otro navegador del mismo dispositivo (la app instalada en iPhone y Safari), pide el email y sigue", async () => {
    const completarReidentificacion = vi.fn(async (_url: string, email?: string | null) => {
      if (!email) throw new Error("Enlace sin email");
    });
    renderizar("/acceso/email?borrar=1&oobCode=c", { acceso: { completarReidentificacion } });
    await userEvent.type(await screen.findByLabelText("Escribe el email con el que pediste el enlace"), "yo@prueba.local");
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    const dialogo = await screen.findByRole("dialog");
    expect(await within(dialogo).findByLabelText("Escribe BORRAR para confirmar")).toBeInTheDocument();
    expect(completarReidentificacion).toHaveBeenLastCalledWith(expect.any(String), "yo@prueba.local");
  });

  it("si la ventana de Google falla, lo dice sin hablar de borrar", async () => {
    renderizar("/perfil", { acceso: { reidentificar: async () => { throw new Error("auth/user-mismatch"); } } });
    const dialogo = await abrirYConfirmar();
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("No se pudo confirmar que eres tú");
  });

  it("si el servidor dice que la identificación ya no es reciente (su reloj), no se quita el acceso y pide confirmar otra vez", async () => {
    const { ErrorApi } = await import("../api/cliente");
    const borrarAcceso = vi.fn(async () => {});
    renderizar("/perfil", {
      cliente: { borrarCuenta: async () => { throw new ErrorApi(403, "identificacion_caducada", "x"); } }, acceso: { borrarAcceso },
    });
    const dialogo = await abrirYConfirmar();
    await escribirYBorrar(dialogo);
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Han pasado más de 5 minutos");
    expect(within(dialogo).getByRole("button", { name: "Confirmar con Google" })).toBeInTheDocument();
    expect(borrarAcceso).not.toHaveBeenCalled();
  });

  it("si el enlace no vale (otro dispositivo, caducado), lo dice y no borra nada", async () => {
    renderizar("/acceso/email?borrar=1&oobCode=c", {
      acceso: { completarReidentificacion: async () => { throw new Error("auth/invalid-action-code"); } },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Este enlace no vale para borrar la cuenta");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si han pasado más de 5 minutos, no borra nada y pide confirmar otra vez", async () => {
    const borrarCuenta = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { identificacionReciente: async () => false } });
    const dialogo = await abrirYConfirmar();
    await escribirYBorrar(dialogo);
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Han pasado más de 5 minutos");
    expect(within(dialogo).getByRole("button", { name: "Confirmar con Google" })).toBeInTheDocument();
    expect(borrarCuenta).not.toHaveBeenCalled();
  });

  it("el invitado no puede borrar (empezaría otra cuenta con 20 setups de prueba)", async () => {
    renderizar("/perfil", { cliente: { yo: async () => ({ id: "u", anonimo: true, respondidos: 0, mayorEdad: true }) } });
    expect(await screen.findByText("Te quedan 20 de 20 setups de prueba")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Borrar/ })).not.toBeInTheDocument();
  });

  it("si el servidor falla no se borra nada más y lo dice", async () => {
    const asignar = vigilarSalida();
    const borrarAcceso = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta: async () => { throw new Error("x"); } }, acceso: { borrarAcceso } });
    const dialogo = await abrirYConfirmar();
    await escribirYBorrar(dialogo);
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("No se pudo borrar la cuenta");
    expect(borrarAcceso).not.toHaveBeenCalled();
    expect(asignar).not.toHaveBeenCalled();
  });

  it("si Firebase aún pide volver a entrar tras borrar los datos, el dispositivo se limpia igual y lo dice (auditoría del 2026-11-04, §3.1.4)", async () => {
    const asignar = vigilarSalida();
    const borrarCuenta = vi.fn(async () => {});
    renderizar("/perfil", { cliente: { borrarCuenta }, acceso: { borrarAcceso: async () => { throw new ErrorAccesoReciente(); } } });
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    const dialogo = await abrirYConfirmar();
    await escribirYBorrar(dialogo);
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Tus datos ya están borrados, también los de este dispositivo");
    expect(borrarCuenta).toHaveBeenCalled();
    expect(localStorage.getItem("preferencias")).toBeNull();   // antes se quedaba la copia local
    expect(asignar).not.toHaveBeenCalled();
  });

  it("cerrar sesión también deja el dispositivo como nuevo", async () => {
    const asignar = vigilarSalida();
    renderizar("/perfil");
    localStorage.setItem("preferencias", JSON.stringify({ modo: "claro" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    await vi.waitFor(() => expect(asignar).toHaveBeenCalledWith("/bienvenida"));
    expect(localStorage.getItem("preferencias")).toBeNull();
  });
});
