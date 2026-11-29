declare global {
  interface Window {
    turnstile?: {
      render(contenedor: HTMLElement, opciones: Record<string, unknown>): string;
      remove(id: string): void;
    };
  }
}

const URL_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let cargando: Promise<void> | null = null;

function cargarScript(): Promise<void> {
  cargando ??= new Promise<void>((listo, fallo) => {
    const script = document.createElement("script");
    script.src = URL_SCRIPT;
    script.async = true;
    script.onload = () => listo();
    script.onerror = () => {
      cargando = null;
      fallo(new Error("No se pudo cargar la verificación antirrobots"));
    };
    document.head.appendChild(script);
  });
  return cargando;
}

/** Pide a Turnstile un token para la acción «alta». Casi siempre es invisible; si hace falta, aparece la casilla. */
export async function obtenerTokenTurnstile(contenedor: HTMLElement, clave: string): Promise<string> {
  await cargarScript();
  return new Promise<string>((listo, fallo) => {
    const id = window.turnstile!.render(contenedor, {
      sitekey: clave,
      action: "alta",
      appearance: "interaction-only",
      language: "es",
      callback: (token: string) => {
        listo(token);
        window.turnstile!.remove(id);
      },
      // si falla, la casilla no se queda dibujada encima de la app (revisión final)
      "error-callback": () => {
        fallo(new Error("La verificación antirrobots ha fallado"));
        window.turnstile!.remove(id);
      },
      "timeout-callback": () => {
        fallo(new Error("La verificación antirrobots ha caducado"));
        window.turnstile!.remove(id);
      },
    });
  });
}
