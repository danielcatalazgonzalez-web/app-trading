import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../api/cliente";
import type { FilaDuelo, VistaDuelo } from "../api/tipos";
import { setupDeEjemplo } from "../graficos/ejemplo";
import { destinoVolver } from "../navegacion";
import { renderizar } from "../test/renderizar";
import { compartirEnlace } from "./compartirEnlace";

const HORA = 3_600_000;
const SETUPS = Array.from({ length: 10 }, (_, i) => `duelo${String(i).padStart(7, "0")}`);
const vista = (o: Partial<VistaDuelo> = {}): VistaDuelo => ({
  codigo: "abcdefghijkmnpqr", retador: { apodo: "pepetrader", invitado: false }, rival: null, caduca: new Date(Date.now() + 31 * HORA + 60_000).toISOString(),
  estado: "abierto", rol: null, puedesAceptar: true, tuSesion: null, otroTerminado: false, resultado: null, ...o,
});
const invitado = { yo: async () => ({ id: "u", anonimo: true, respondidos: 20, mayorEdad: true }) };
const accesoInvitado = { datos: () => ({ anonimo: true, email: null, nombre: null, proveedor: null }) };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("la página del enlace", () => {
  it("«pepetrader te reta a 10 setups. ¿Le ganas?» y «Jugar»; un invitado la ve sin pasar por la bienvenida", async () => {
    const aceptarDuelo = vi.fn(async () => vista({ rol: "rival", puedesAceptar: false, tuSesion: { sesion: "s1", setups: SETUPS, respondidos: [] } }));
    // un invitado que ya entró sin cuenta (la edad ya confirmada): su cuenta se prepara al abrir, aunque no tenga «yo» guardado
    localStorage.setItem("bienvenida-vista", "1");
    const { router } = renderizar("/duelo/abcdefghijkmnpqr", { bienvenida: true, acceso: accesoInvitado, cliente: {
      ...invitado, duelo: async () => vista(), aceptarDuelo, antes: async () => setupDeEjemplo(),
    } });
    expect(await screen.findByRole("heading", { name: "pepetrader te reta a 10 setups. ¿Le ganas?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Jugar" }));
    expect(aceptarDuelo).toHaveBeenCalledWith("abcdefghijkmnpqr");
    expect(router.state.location.pathname).toBe("/duelo/abcdefghijkmnpqr/jugar");
  });

  it("jugar el duelo: «Duelo · Setup 4 de 10» sin resultados y, al acabar, la espera con lo que queda", async () => {
    const responder = vi.fn(async () => ({ ok: true as const }));
    let terminado = false;
    const duelo = vi.fn(async () => terminado
      ? vista({ rol: "rival", puedesAceptar: false, rival: { apodo: null, invitado: true }, tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } })
      : vista({ rol: "rival", puedesAceptar: false, rival: { apodo: null, invitado: true }, tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS.slice(0, 9) } }));
    renderizar("/duelo/abcdefghijkmnpqr/jugar", { cliente: { duelo, responder, antes: async () => setupDeEjemplo() } });
    expect(await screen.findByText("Duelo · Setup 10 de 10")).toBeInTheDocument();
    terminado = true;
    await userEvent.click(screen.getByRole("button", { name: /^Comprar/ }));
    expect(await screen.findByText("Esperando a pepetrader · quedan 31 h")).toBeInTheDocument();
    expect(responder).toHaveBeenCalledWith("s1", SETUPS[9], "compra");
  });

  it("el resultado: quién ganó, la tabla con los dos y el azar, la revisión y «Revancha»", async () => {
    const resultado = {
      tu: 11.7, otro: -10.3, azar: 0.47, ganador: "tu" as const, anulados: [],
      setups: SETUPS.map((setup) => ({ setup, tu: "compra", otro: "venta", rCompra: 1.17, rVenta: -1.03 })),
    };
    const revancha = vi.fn(async () => vista({ codigo: "zzzzzzzzzzzzzzzz", rol: "retador", puedesAceptar: false }));
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { router } = renderizar("/duelo/abcdefghijkmnpqr", { cliente: {
      duelo: async () => vista({ estado: "cerrado", rol: "retador", puedesAceptar: false, rival: { apodo: "ana_fx", invitado: false }, resultado,
        tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }), revancha,
    } });
    expect(await screen.findByRole("heading", { name: "Has ganado" })).toBeInTheDocument();
    const filas = within(screen.getByRole("list", { name: "Resultado del duelo" })).getAllByRole("listitem");
    expect(filas.map((f) => f.textContent?.replace(/\s+/g, " "))).toEqual(["1pepetrader+11,7 R", "El azar+0,5 R", "2ana_fx−10,3 R"]);
    expect(within(screen.getByRole("list", { name: "Los 10 setups" })).getAllByRole("listitem")[0]).toHaveTextContent(/Tú: Comprar.*ana_fx: Vender/);
    await userEvent.click(screen.getByRole("button", { name: "Revancha" }));
    expect(revancha).toHaveBeenCalledWith("abcdefghijkmnpqr");
    expect(router.state.location.pathname).toBe("/duelo/zzzzzzzzzzzzzzzz");
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/duelo\/zzzzzzzzzzzzzzzz$/));
  });

  it("la lista de los 10 setups da la R de cada decisión, la tuya y la del otro (auditoría del 2026-11-04, §6.6.2)", async () => {
    const resultado = {
      tu: 11.7, otro: -10.3, azar: 0.47, ganador: "tu" as const, anulados: [],
      setups: SETUPS.map((setup, i) => ({ setup, tu: i === 0 ? "no_operar" : "compra", otro: "venta", rCompra: 1.17, rVenta: -1.03 })),
    };
    renderizar("/duelo/abcdefghijkmnpqr", { cliente: {
      duelo: async () => vista({ estado: "cerrado", rol: "retador", puedesAceptar: false, rival: { apodo: "ana_fx", invitado: false }, resultado,
        tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }),
    } });
    const filas = within(await screen.findByRole("list", { name: "Los 10 setups" })).getAllByRole("listitem");
    expect(filas[1]).toHaveTextContent(/Tú: Comprar · \+1,17\sR.*ana_fx: Vender · −1,03\sR/);
    expect(filas[0]).toHaveTextContent(/Tú: No operar · 0,00\sR/);
  });

  it("con 10 setups no dice «le ganaste al azar»: es casi cara o cruz, y lo avisa (auditoría del 2026-11-04, §6.6.1)", async () => {
    const resultado = {
      tu: 1.5, otro: -0.2, azar: -1.6, ganador: "tu" as const, anulados: [],
      setups: SETUPS.map((setup) => ({ setup, tu: "compra", otro: "venta", rCompra: 1.17, rVenta: -1.03 })),
    };
    renderizar("/duelo/abcdefghijkmnpqr", { cliente: {
      duelo: async () => vista({ estado: "cerrado", rol: "retador", puedesAceptar: false, rival: { apodo: "ana_fx", invitado: false }, resultado,
        tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }),
    } });
    await screen.findByRole("heading", { name: "Has ganado" });
    expect(screen.queryByText(/le ganasteis al azar|le ganaste al azar/i)).toBeNull();
    expect(screen.getByText(/más que la media del azar.*puede ser suerte/)).toBeInTheDocument();
  });

  it("el invitado que espera al otro sabe que este enlace es su camino de vuelta y puede pedir el aviso (auditoría del 2026-11-04, §6.6.3)", async () => {
    renderizar("/duelo/abcdefghijkmnpqr", { acceso: accesoInvitado, cliente: { ...invitado, claveAvisos: async () => "clave",
      duelo: async () => vista({ rol: "rival", puedesAceptar: false, rival: { apodo: null, invitado: true },
        tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }) } });
    expect(await screen.findByText("Esperando a pepetrader · quedan 31 h")).toBeInTheDocument();
    expect(screen.getByText(/Guarda este enlace: aquí verás el resultado/)).toBeInTheDocument();
    // sale cuando sabe si los avisos ya están puestos (asíncrono)
    expect(await screen.findByRole("button", { name: "Avísame cuando termine" })).toBeInTheDocument();
  });

  describe("el enlace del duelo, siempre a la vista (prueba en el navegador del 2026-12-07, punto 13)", () => {
    const ENLACE = `${location.origin}/duelo/abcdefghijkmnpqr`;
    // el recuadro, por su papel y su nombre (revisión final de los arreglos 9 a 15); hay otra zona de estado (los avisos
    // de la app): se busca la suya
    const recuadro = () => screen.getByRole("group", { name: "Enlace del duelo" });
    const estadoDelEnlace = () => within(recuadro()).getByRole("status");
    const sinRival = () => vista({ rol: "retador", puedesAceptar: false, tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS.slice(0, 3) } });

    it("el retador sin rival ve el campo con el enlace y «Copiar»; con portapapeles, lo copia y lo dice sin que se vaya", async () => {
      const writeText = vi.fn(async () => {});
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
      const campo = await screen.findByRole("textbox", { name: "Enlace del duelo" });
      expect(within(recuadro()).getByRole("textbox", { name: "Enlace del duelo" })).toBe(campo);   // en su recuadro
      expect(recuadro()).toHaveClass("rounded-2xl", "border", "bg-papel", "p-5");   // aquí, una tarjeta propia
      expect(campo).toHaveValue(ENLACE);
      expect(campo).toHaveAttribute("readonly");
      expect(screen.queryByRole("button", { name: "Compartir" })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
      expect(writeText).toHaveBeenCalledWith(ENLACE);
      await waitFor(() => expect(estadoDelEnlace()).toHaveTextContent("Enlace copiado: pégalo donde quieras"));
    });

    it("vacío, el resultado de copiar no ocupa sitio ni suma el hueco bajo los botones, pero sigue en el árbol para anunciar el primero", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
      await screen.findByRole("textbox", { name: "Enlace del duelo" });
      const estado = estadoDelEnlace();   // por su papel: ni `hidden` ni fuera del DOM, o se perdería el primer anuncio
      expect(estado).toBeEmptyDOMElement();
      // el hueco de la columna (gap-3, 12 px) se anula mientras está vacío: 12 px de más bajo los botones (fotos 07a y 07b)
      expect(estado).toHaveClass("empty:-mt-3");
    });

    it("si no se puede copiar (el portapapeles falla y no hay método antiguo), selecciona el texto y deja el aviso de copiarlo a mano, que sigue ahí pasados 5 s", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error("no"); }) } });
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
      const campo = await screen.findByRole("textbox", { name: "Enlace del duelo" }) as HTMLInputElement;
      // relojes falsos desde antes del toque, para que cuente cualquier temporizador que arme; avanzan solos (userEvent y
      // waitFor siguen igual) y los 5 s se adelantan de golpe en vez de esperarlos
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
      await waitFor(() => expect(estadoDelEnlace()).toHaveTextContent("No se ha podido copiar: selecciona el enlace y cópialo a mano."));
      expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, ENLACE.length]);
      act(() => vi.advanceTimersByTime(5_200));
      expect(estadoDelEnlace()).toHaveTextContent("No se ha podido copiar");
    });

    it("en iOS, donde `select()` en un campo de solo lectura a veces no selecciona nada, el enlace queda seleccionado igual (al enfocarlo y al no poder copiar)", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
      const campo = await screen.findByRole("textbox", { name: "Enlace del duelo" }) as HTMLInputElement;
      const select = vi.spyOn(campo, "select").mockImplementation(() => {});   // como en iOS: no selecciona nada
      act(() => campo.focus());
      expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, ENLACE.length]);
      act(() => {
        campo.setSelectionRange(0, 0);
        campo.blur();
      });
      await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
      await waitFor(() => expect(estadoDelEnlace()).toHaveTextContent("No se ha podido copiar"));
      expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, ENLACE.length]);
      expect(select).toHaveBeenCalled();   // `select()` sigue: en los demás navegadores basta
    });

    it("sin portapapeles ni el método antiguo de copiar, también avisa de copiarlo a mano", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
      await screen.findByRole("textbox", { name: "Enlace del duelo" });
      expect(document.execCommand).toBeUndefined();   // jsdom no lo trae: el navegador que ya no lo tiene
      await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
      await waitFor(() => expect(estadoDelEnlace()).toHaveTextContent("No se ha podido copiar: selecciona el enlace y cópialo a mano."));
    });

    // Sin el portapapeles moderno (los navegadores dentro de otras apps del punto 13) o si falla, «Copiar» prueba el
    // método antiguo, `document.execCommand("copy")`, que copia lo seleccionado (revisión final de los arreglos 9 a 15).
    describe("el método antiguo de copiar", () => {
      /** jsdom no trae `document.execCommand`: cada prueba pone el suyo y se quita al acabar. */
      const ponerMetodoAntiguo = (execCommand: (orden: string) => boolean) =>
        Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true, writable: true });
      afterEach(() => {
        Reflect.deleteProperty(document, "execCommand");
      });

      it("si copia, cuenta como copiado, con el enlace entero seleccionado (sin portapapeles moderno o si este falla)", async () => {
        for (const clipboard of [undefined, { writeText: vi.fn(async () => { throw new Error("no"); }) }]) {
          let seleccionado = "";
          const execCommand = vi.fn((orden: string) => {
            const enFoco = document.activeElement as HTMLInputElement;
            seleccionado = enFoco.value.slice(enFoco.selectionStart ?? 0, enFoco.selectionEnd ?? 0);
            return orden === "copy";
          });
          ponerMetodoAntiguo(execCommand);
          vi.stubGlobal("matchMedia", () => ({ matches: false }));
          vi.stubGlobal("navigator", { ...navigator, clipboard });
          const { unmount } = renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
          await screen.findByRole("textbox", { name: "Enlace del duelo" });
          await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
          await waitFor(() => expect(estadoDelEnlace()).toHaveTextContent("Enlace copiado: pégalo donde quieras"));
          expect(execCommand).toHaveBeenCalledTimes(1);
          expect(execCommand).toHaveBeenCalledWith("copy");
          expect(seleccionado).toBe(ENLACE);   // lo que copia es lo seleccionado: el enlace entero
          unmount();
        }
      });

      it("si no copia (devuelve false o lanza un error), el aviso de copiarlo a mano, con el enlace seleccionado", async () => {
        for (const execCommand of [vi.fn(() => false), vi.fn((): boolean => { throw new Error("no"); })]) {
          ponerMetodoAntiguo(execCommand);
          vi.stubGlobal("matchMedia", () => ({ matches: false }));
          vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
          const { unmount } = renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
          const campo = await screen.findByRole("textbox", { name: "Enlace del duelo" }) as HTMLInputElement;
          await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
          await waitFor(() => expect(estadoDelEnlace()).toHaveTextContent("No se ha podido copiar: selecciona el enlace y cópialo a mano."));
          expect(execCommand).toHaveBeenCalledWith("copy");
          expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, ENLACE.length]);
          unmount();
        }
      });
    });

    it("el invitado que espera ve el mismo recuadro, sin tarjeta dentro de su tarjeta", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      renderizar("/duelo/abcdefghijkmnpqr", { acceso: accesoInvitado, cliente: { ...invitado, claveAvisos: async () => "clave",
        duelo: async () => vista({ rol: "rival", puedesAceptar: false, rival: { apodo: null, invitado: true },
          tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }) } });
      expect(await screen.findByRole("textbox", { name: "Enlace del duelo" })).toHaveValue(ENLACE);
      expect(within(recuadro()).getByRole("textbox", { name: "Enlace del duelo" })).toHaveValue(ENLACE);
      expect(within(recuadro()).getByRole("button", { name: "Copiar" })).toBeInTheDocument();
      // ya va dentro de la tarjeta de la espera: ni borde, ni fondo, ni relleno propios (ni doble borde ni doble p-5)
      expect(recuadro().className).not.toMatch(/(^|\s)(border|bg-|rounded|p-)/);
      expect(screen.getByText(/Guarda este enlace/)).toBeInTheDocument();
      expect(await screen.findByRole("button", { name: "Avísame cuando termine" })).toBeInTheDocument();
    });

    it("con rival o con el duelo cerrado, no sale", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      const ana = { apodo: "ana_fx", invitado: false };
      const { unmount } = renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => ({ ...sinRival(), rival: ana }) } });
      await screen.findByText(/Llevas 3 de 10/);
      expect(screen.queryByRole("textbox", { name: "Enlace del duelo" })).toBeNull();
      unmount();
      const resultado = { tu: 1, otro: null, azar: 0, ganador: null, anulados: [] as string[],
        setups: SETUPS.map((setup) => ({ setup, tu: "compra", otro: null, rCompra: 1, rVenta: -1 })) };
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => ({ ...sinRival(), estado: "sin_rival" as const, resultado }) } });
      await screen.findByRole("heading", { level: 1, name: "Sin rival: nadie lo aceptó a tiempo" });
      expect(screen.queryByRole("textbox", { name: "Enlace del duelo" })).toBeNull();
    });

    it("en táctil con compartir del sistema, «Compartir» lo abre con el enlace", async () => {
      const share = vi.fn(async () => {});
      vi.stubGlobal("matchMedia", () => ({ matches: true }));
      vi.stubGlobal("navigator", { ...navigator, share });
      renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => sinRival() } });
      await screen.findByRole("textbox", { name: "Enlace del duelo" });
      await userEvent.click(screen.getByRole("button", { name: "Compartir" }));
      expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: ENLACE }));
    });

    it("compartirEnlace sin portapapeles avisa de que el enlace está en el recuadro, sin el enlace", async () => {
      const avisar = vi.fn();
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
      await compartirEnlace("https://app/duelo/x", "Te reto", avisar);
      expect(avisar).toHaveBeenCalledWith("No se ha podido copiar el enlace: lo tienes en el recuadro del duelo.", "aviso");
    });
  });

  it("un setup que aún tienes en un examen, reto o duelo abierto no enseña su R ni enlaza a su repaso (auditoría del 2026-11-04)", async () => {
    const resultado = {
      tu: 0, otro: 0, azar: 0, ganador: "empate" as const, anulados: SETUPS,
      setups: SETUPS.map((setup) => ({ setup, tu: "compra", otro: "venta", rCompra: null, rVenta: null })),
    };
    renderizar("/duelo/abcdefghijkmnpqr", { cliente: {
      duelo: async () => vista({ estado: "cerrado", rol: "rival", puedesAceptar: false, rival: { apodo: "ana_fx", invitado: false }, resultado,
        tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }),
    } });
    const lista = await screen.findByRole("list", { name: "Los 10 setups" });
    expect(within(lista).queryAllByRole("link")).toEqual([]);
    expect(within(lista).getAllByRole("listitem")[0]).toHaveTextContent("verás su resultado al cerrar tu examen, reto o duelo abierto");
  });

  it("sin rival, el título dice quién no jugó: nadie lo aceptó, tu rival no jugó o no jugaste tú (revisión final)", async () => {
    const comun = { azar: 0.47, ganador: null, anulados: [] as string[] };
    const setups = (tu: string | null, otro: string | null) => SETUPS.map((setup) => ({ setup, tu, otro, rCompra: 1.17, rVenta: -1.03 }));
    const ana = { apodo: "ana_fx", invitado: false };
    const casos: [Partial<VistaDuelo>, string][] = [
      [{ rival: null, resultado: { ...comun, tu: 11.7, otro: null, setups: setups("compra", null) } }, "Sin rival: nadie lo aceptó a tiempo"],
      [{ rival: ana, resultado: { ...comun, tu: 11.7, otro: null, setups: setups("compra", null) } }, "Tu rival no jugó a tiempo"],
      [{ rival: ana, resultado: { ...comun, tu: 0, otro: 11.7, setups: setups(null, "compra") } }, "No jugaste a tiempo"],
    ];
    for (const [o, titulo] of casos) {
      const { unmount } = renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => vista({ estado: "sin_rival", rol: "retador", puedesAceptar: false, ...o }) } });
      expect(await screen.findByRole("heading", { level: 1, name: titulo })).toBeInTheDocument();
      // sin jugar, tu fila no sale con un 0 que no hiciste
      if (titulo === "No jugaste a tiempo") expect(within(screen.getByRole("list", { name: "Resultado del duelo" })).queryByText("pepetrader")).toBeNull();
      unmount();
    }
  });

  it("el invitado, al acabar, ve la invitación a registrarse", async () => {
    renderizar("/duelo/abcdefghijkmnpqr", { acceso: accesoInvitado, cliente: { ...invitado,
      duelo: async () => vista({ rol: "rival", puedesAceptar: false, rival: { apodo: null, invitado: true },
        tuSesion: { sesion: "s1", setups: SETUPS, respondidos: SETUPS } }) } });
    expect(await screen.findByText("Esperando a pepetrader · quedan 31 h")).toBeInTheDocument();
    expect(screen.getByText("Crea tu cuenta gratis para conservar tu rango y retar a tus amigos.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revancha" })).toBeNull();
  });

  it("un duelo que no existe o ya caducó sin nadie lo dice", async () => {
    const { ErrorApi } = await import("../api/cliente");
    renderizar("/duelo/abcdefghijkmnpqr", { cliente: { duelo: async () => { throw new ErrorApi(404, "no_encontrado", "No encontrado"); } } });
    expect(await screen.findByText("Este duelo no existe o ya caducó.")).toBeInTheDocument();
  });
});

describe("retar y la tarjeta de duelos", () => {
  const fila = (o: Partial<FilaDuelo> = {}): FilaDuelo => ({
    codigo: "abcdefghijkmnpqr", otro: { apodo: "ana_fx", invitado: false }, rol: "rival", estado: "abierto",
    caduca: new Date(Date.now() + 5 * HORA + 60_000).toISOString(), tuTerminado: false, otroTerminado: true, ganador: null, ...o,
  });

  it("compartirEnlace: en el móvil, el botón de compartir del sistema; en el ordenador, lo copia", async () => {
    const avisar = vi.fn();
    const share = vi.fn(async () => {});
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("navigator", { ...navigator, share });
    expect(await compartirEnlace("https://app/duelo/x", "Te reto", avisar)).toBe("compartido");
    expect(share).toHaveBeenCalledWith({ title: "¿Le ganas al azar?", text: "Te reto", url: "https://app/duelo/x" });
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("navigator", { ...navigator, share, clipboard: { writeText } });
    expect(await compartirEnlace("https://app/duelo/x", "Te reto", avisar)).toBe("copiado");
    expect(writeText).toHaveBeenCalledWith("https://app/duelo/x");
    expect(avisar).toHaveBeenCalledWith("Enlace copiado: pégalo donde quieras", "exito");
  });

  it("en Competir, los duelos pendientes, tu balance y «Retar a alguien», que crea el duelo y lleva a su página", async () => {
    const crearDuelo = vi.fn(async () => vista({ codigo: "nuevoduelonuevo2", rol: "retador", puedesAceptar: false,
      tuSesion: { sesion: "s2", setups: SETUPS, respondidos: [] } }));
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
    const { router } = renderizar("/competir", { cliente: {
      semanal: async () => { throw new Error("sin red"); }, rango: async () => { throw new Error("sin red"); }, miFila: async () => { throw new Error("sin red"); },
      misDuelos: async () => ({ duelos: [fila(), fila({ codigo: "otroduelootroduel", otro: null, rol: "retador", otroTerminado: false, tuTerminado: true })],
        balance: { ganados: 5, empatados: 1, perdidos: 2 } }), crearDuelo,
    } });
    const tarjeta = (await screen.findByRole("heading", { name: "Duelos" })).closest("section")!;
    expect(within(tarjeta).getByRole("link", { name: /Te toca: ana_fx/ })).toHaveAttribute("href", "/duelo/abcdefghijkmnpqr");
    expect(within(tarjeta).getByRole("link", { name: /Esperando rival/ })).toHaveAttribute("href", "/duelo/otroduelootroduel");
    expect(tarjeta).toHaveTextContent("5 ganados · 1 empatado · 2 perdidos");
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Retar a alguien" }));
    expect(crearDuelo).toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/duelo/nuevoduelonuevo2");
  });

  it("si se corta la conexión al crear el duelo, la lista se vuelve a pedir: si se guardó, sale y no se crea otro", async () => {
    const crearDuelo = vi.fn(async () => { throw new ErrorApi(0, "red", "No hay conexión con el servidor"); });
    const guardado = fila({ codigo: "otroduelootroduel", otro: null, rol: "retador", otroTerminado: false, tuTerminado: true });
    const misDuelos = vi.fn()
      .mockResolvedValueOnce({ duelos: [], balance: { ganados: 0, empatados: 0, perdidos: 0 } })
      .mockResolvedValue({ duelos: [guardado], balance: { ganados: 0, empatados: 0, perdidos: 0 } });
    renderizar("/competir", { cliente: {
      semanal: async () => { throw new Error("sin red"); }, rango: async () => { throw new Error("sin red"); }, miFila: async () => { throw new Error("sin red"); },
      misDuelos, crearDuelo,
    } });
    const tarjeta = (await screen.findByRole("heading", { name: "Duelos" })).closest("section")!;
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Retar a alguien" }));
    expect(await within(tarjeta).findByRole("link", { name: /Esperando rival/ })).toHaveAttribute("href", "/duelo/otroduelootroduel");
    expect(crearDuelo).toHaveBeenCalledTimes(1);
  });

  it("«Retar a alguien» dice por qué no se pudo: sin apodo, con 10 abiertos o sin setups (revisión final)", async () => {
    const crearDuelo = vi.fn(async () => { throw new ErrorApi(403, "sin_apodo", "Elige un apodo para retar a alguien"); });
    renderizar("/competir", { cliente: {
      semanal: async () => { throw new Error("sin red"); }, rango: async () => { throw new Error("sin red"); }, miFila: async () => { throw new Error("sin red"); },
      misDuelos: async () => ({ duelos: [], balance: { ganados: 0, empatados: 0, perdidos: 0 } }), crearDuelo,
    } });
    const tarjeta = (await screen.findByRole("heading", { name: "Duelos" })).closest("section")!;
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Retar a alguien" }));
    expect(await screen.findByText("Elige un apodo para retar a alguien")).toBeInTheDocument();
  });

  it("sin apodo, «Retar a alguien» deja «Elige un apodo para retar a alguien», que abre la ventanita aquí mismo; al guardarlo, el aviso se va y ya se puede retar (auditoría del 2026-11-04, §3.4.3; arreglo 7)", async () => {
    const crearDuelo = vi.fn(async () => { throw new ErrorApi(403, "sin_apodo", "Elige un apodo para retar a alguien"); });
    const cambiarApodo = vi.fn(async (apodo: string) => ({ apodo, proximoCambio: "2099-11-24T10:00:00.000Z" }));
    const { router } = renderizar("/competir", { cliente: {
      semanal: async () => { throw new Error("sin red"); }, rango: async () => { throw new Error("sin red"); }, miFila: async () => { throw new Error("sin red"); },
      misDuelos: async () => ({ duelos: [], balance: { ganados: 0, empatados: 0, perdidos: 0 } }), crearDuelo,
      privacidad: async () => ({ apodo: null, proximoCambio: null, oculto: false, publica: false }), apodoLibre: async () => ({ libre: true }), cambiarApodo,
    } });
    const tarjeta = (await screen.findByRole("heading", { name: "Duelos" })).closest("section")!;
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Retar a alguien" }));
    await userEvent.click(await within(tarjeta).findByRole("button", { name: "Elige un apodo para retar a alguien" }));
    const dialogo = await screen.findByRole("dialog", { name: "Elige un apodo para retar a alguien" });
    await userEvent.type(await within(dialogo).findByLabelText("Apodo"), "Lucia_FX");
    expect(await within(dialogo).findByText("Disponible")).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole("button", { name: "Guardar apodo" }));
    expect(cambiarApodo).toHaveBeenCalledWith("Lucia_FX");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(within(tarjeta).queryByText("Elige un apodo para retar a alguien")).toBeNull();
    expect(within(tarjeta).getByRole("button", { name: "Retar a alguien" })).toBeEnabled();
    expect(router.state.location.pathname).toBe("/competir");
  });

  it("en Inicio, la tarjeta de duelos solo sale con pendientes", async () => {
    const { unmount } = renderizar("/", { cliente: { misDuelos: async () => ({ duelos: [], balance: { ganados: 0, empatados: 0, perdidos: 0 } }) } });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: "Duelos" })).toBeNull();
    unmount();
    renderizar("/", { cliente: { misDuelos: async () => ({ duelos: [fila()], balance: { ganados: 0, empatados: 0, perdidos: 0 } }) } });
    expect(await screen.findByRole("heading", { name: "Duelos" })).toBeInTheDocument();
  });

  it("la flecha de volver: el duelo, atrás o a Competir; jugar y el repaso, al duelo", () => {
    expect(destinoVolver("/duelo/abcdefghijkmnpqr", false)).toBe("/competir");
    expect(destinoVolver("/duelo/abcdefghijkmnpqr", true)).toBe(-1);
    expect(destinoVolver("/duelo/abcdefghijkmnpqr/jugar", true)).toBe("/duelo/abcdefghijkmnpqr");
    expect(destinoVolver("/duelo/abcdefghijkmnpqr/duelo0000001", true)).toBe("/duelo/abcdefghijkmnpqr");
  });
});
