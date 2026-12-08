import { Dialog } from "radix-ui";
import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAvisar } from "../componentes/Avisos";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { marcarBienvenidaVista } from "./bienvenida";
import { AvisoFalta, CasillaEdad } from "./CasillaEdad";
import { type FinRegistro, esSinConexion, useCuenta } from "./Cuenta";
import { ContextoRegistro, type ValorRegistro } from "./registro-contexto";

type Modo = "crear" | "entrar";

/** Da `useRegistro().abrir` a toda la app y dibuja el panel de registro. Va dentro del router (Marco). */
export function ProveedorRegistro({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<{ modo: Modo; motivo?: string } | null>(null);
  const abrir = useCallback((modo: Modo, motivo?: string) => setPanel({ modo, motivo }), []);
  const valor = useMemo<ValorRegistro>(() => ({ abrir }), [abrir]);
  return (
    <ContextoRegistro.Provider value={valor}>
      {children}
      {panel && <PanelRegistro modo={panel.modo} motivo={panel.motivo} onCerrar={() => setPanel(null)} />}
    </ContextoRegistro.Provider>
  );
}

/** Las dos vías del registro, cada una con su botón. */
type Via = "google" | "email";

/** Casilla de edad obligatoria y, después, Google o un enlace al email. Sin contraseñas. */
function PanelRegistro({ modo, motivo, onCerrar }: { modo: Modo; motivo?: string; onCerrar: () => void }) {
  const { registrar, preparada, prepararCuenta } = useCuenta();
  const avisar = useAvisar();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [mayor, setMayor] = useState(false);
  const [email, setEmail] = useState("");
  /** El botón cuyo registro está en marcha: los dos esperan, y el pulsado lo dice (`aria-busy`). */
  const [ocupado, setOcupado] = useState<Via | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<string | null>(null);
  // Los botones ya no se quedan grises sin la casilla (prueba en el navegador del 2026-12-07, punto 9): pulsados, dicen
  // qué falta justo debajo (un solo aviso, el del último) y llevan el foco a lo que falta.
  const [falta, setFalta] = useState<{ boton: Via; que: "edad" | "email" } | null>(null);
  const casilla = useRef<HTMLInputElement>(null);
  const campoEmail = useRef<HTMLInputElement>(null);
  const idAviso = useId();

  // Registrarse vincula Google o el email a la cuenta del dispositivo, y la ventana de Google tiene que abrirse en el mismo
  // toque (su botón espera a `preparada`, y lo dice): en un dispositivo nuevo, la cuenta se prepara mientras se marca la edad.
  useEffect(() => {
    prepararCuenta();
  }, [prepararCuenta]);
  // con la casilla marcada, Google espera a la cuenta diciendo «Preparando…» (sin ella, su toque pide la casilla)
  const preparando = mayor && !preparada;

  function pedir(boton: Via, que: "edad" | "email") {
    setFalta({ boton, que });
    (que === "edad" ? casilla : campoEmail).current?.focus();
  }

  function marcar(marcada: boolean) {
    setMayor(marcada);
    if (marcada) setFalta((f) => (f?.que === "edad" ? null : f));
  }

  function conGoogle() {
    if (!mayor) return pedir("google", "edad");
    void continuar("google");   // sin esperar nada antes: la ventana de Google sale de este mismo toque
  }

  async function continuar(como: "google" | { email: string }) {
    setOcupado(como === "google" ? "google" : "email");
    setError(null);
    setFalta(null);
    let fin: FinRegistro;
    try {
      fin = await registrar(como);
    } catch (e) {
      setError(esSinConexion(e) ? T.cuenta.sinConexion : T.registro.error);
      setOcupado(null);
      return;
    }
    setOcupado(null);
    if (fin === "cancelado") return;
    if (fin === "enlace_enviado") {
      setEnviado(typeof como === "string" ? "" : como.email);
      return;
    }
    marcarBienvenidaVista();
    avisar(fin === "entrada" ? T.registro.entrada : T.registro.creada, "exito");
    onCerrar();
    if (pathname === "/bienvenida") navegar("/", { replace: true });
  }

  // El email no espera a `preparada` (no abre ninguna ventana: `registrar` espera a la cuenta él solo). Primero la casilla,
  // después el email; el formulario no valida por su cuenta (`noValidate`): lo dice la app, no el globo del navegador.
  function conEmail(e: FormEvent) {
    e.preventDefault();
    if (!mayor) return pedir("email", "edad");
    if (!email.includes("@") || !campoEmail.current?.validity.valid) return pedir("email", "email");
    void continuar({ email: email.trim() });
  }

  const aviso = (boton: Via, className?: string) => falta?.boton === boton && (
    <AvisoFalta id={idAviso} className={className}>{falta.que === "edad" ? T.registro.faltaEdad : T.registro.faltaEmail}</AvisoFalta>
  );

  const titulo = modo === "crear" ? T.registro.tituloCrear : T.registro.tituloEntrar;
  return (
    <Dialog.Root open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
        <Dialog.Content aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-2xl border-t border-linea bg-papel p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-tinta md:inset-x-auto md:top-1/2 md:left-1/2 md:bottom-auto md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border">
          <div className="mb-4 flex items-start justify-between gap-3">
            <Dialog.Title className="font-titular text-3xl leading-none">{titulo}</Dialog.Title>
            <Dialog.Close className="text-sm font-bold text-gris hover:text-tinta">{T.registro.cerrar}</Dialog.Close>
          </div>
          {motivo && <p className="mb-3 text-sm text-tinta-2">{motivo}</p>}
          {enviado !== null ? (
            <p role="status" className="rounded-xl bg-hundido p-4 text-sm">{T.registro.enlaceEnviado(enviado)}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-gris">{T.registro.sinContrasena}</p>
              <CasillaEdad ref={casilla} marcada={mayor} onCambiar={marcar} resaltada={falta?.que === "edad"} idAviso={idAviso} />
              {/* un texto, no otra casilla (spec del hito 11, §8.4): la casilla de edad ya está; pulsar un enlace cierra el panel */}
              <p className="-mt-2 text-xs text-gris">
                {T.legal.registro.antes}
                <Link to="/legal/condiciones" onClick={onCerrar} className="underline underline-offset-2 hover:text-tinta">{T.legal.registro.condiciones}</Link>
                {T.legal.registro.medio}
                <Link to="/legal/privacidad" onClick={onCerrar} className="underline underline-offset-2 hover:text-tinta">{T.legal.registro.privacidad}</Link>
                {T.legal.registro.despues}
              </p>
              <Boton variante="principal" disabled={ocupado !== null || preparando} aria-busy={preparando || ocupado === "google"} onClick={conGoogle}>
                {preparando ? T.registro.preparando : T.registro.google}
              </Boton>
              {/* el hueco de la columna es de 16 px: el aviso va pegado al botón, como el del email */}
              {aviso("google", "-mt-2")}
              <form onSubmit={conEmail} noValidate className="flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-sm">
                  {T.registro.email}
                  <input ref={campoEmail} type="email" autoComplete="email" value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFalta((f) => (f?.que === "email" ? null : f));
                    }}
                    aria-invalid={falta?.que === "email" || undefined} aria-describedby={falta?.que === "email" ? idAviso : undefined}
                    className="rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-tinta" />
                </label>
                <Boton type="submit" variante="secundario" disabled={ocupado !== null} aria-busy={ocupado === "email"}>{T.registro.conEmail}</Boton>
                {aviso("email")}
              </form>
              {error && <p role="alert" className="rounded-xl bg-baja-suave p-3 text-sm text-baja">{error}</p>}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
